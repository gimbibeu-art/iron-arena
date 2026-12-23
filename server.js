const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 10000 });
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => { res.json({ ok: true, rooms: rooms.size, queue: quickQueue.length }); });
const TICK_RATE = 60, DT = 1 / TICK_RATE, BROADCAST_EVERY = 2, ARENA_RADIUS = 380, PLAYER_RADIUS = 22;
const MAX_HP = 100, MAX_STAMINA = 100, STAMINA_REGEN = 30, STAMINA_DELAY = 0.55, MOVE_SPEED = 245;
const ATTACK_DATA = {
    light1: { kind: 'light', combo: 1, stamina: 14, windup: 0.08, active: 0.11, recovery: 0.18, comboWindow: 0.38, range: 78, arc: 1.85, damage: 11, knockback: 220, lunge: 280, stun: 0.18, hitstop: 0.04 },
    light2: { kind: 'light', combo: 2, stamina: 14, windup: 0.07, active: 0.11, recovery: 0.19, comboWindow: 0.38, range: 82, arc: 2.0, damage: 13, knockback: 260, lunge: 310, stun: 0.22, hitstop: 0.045 },
    light3: { kind: 'light', combo: 3, stamina: 18, windup: 0.12, active: 0.13, recovery: 0.28, comboWindow: 0, range: 92, arc: 2.25, damage: 18, knockback: 420, lunge: 390, stun: 0.32, hitstop: 0.065 },
    heavy:  { kind: 'heavy', combo: 0, stamina: 28, windup: 0.32, active: 0.15, recovery: 0.36, comboWindow: 0, range: 108, arc: 2.55, damage: 29, knockback: 540, lunge: 440, stun: 0.48, hitstop: 0.085 },
  };
const DODGE_CFG = { stamina: 24, duration: 0.29, iframes: 0.24, speed: 590, cooldown: 0.12 };
const PARRY_CFG = { stamina: 16, active: 0.22, duration: 0.44, stunInflicted: 1.15, staminaReward: 38, hitstop: 0.12 };
const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const normAngle = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const rooms = new Map(), socketToRoom = new Map(), quickQueue = [];
function makeRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return rooms.has(code) ? makeRoomCode() : code;
}
function createFighter(id, name, spawnX, spawnAngle, color, isBot = false) {
    return { id, name: String(name || '도전자').slice(0, 12), color, isBot, x: spawnX, y: 0, vx: 0, vy: 0, angle: spawnAngle, hp: MAX_HP, stamina: MAX_STAMINA, staminaDelay: 0, wins: 0, state: 'idle', stateTimer: 0, stateElapsed: 0, attackKey: null, attackHit: false, comboStep: 0, comboTimer: 0, dodgeCooldown: 0, iframeTimer: 0, parryActive: false, parryRiposteBonus: false, input: { mx: 0, my: 0, aim: null }, queuedAction: null, botCooldown: 0.6, botStrafeDir: 1, botStrafeTimer: 1.2 };
}
function resetRound(room) {
    room.phase = 'countdown'; room.phaseTimer = 1.6; room.hitstop = 0; room.round += 1;
    room.fighters.forEach((f, idx) => {
          f.x = idx === 0 ? -155 : 155; f.y = 0; f.vx = 0; f.vy = 0; f.angle = idx === 0 ? 0 : Math.PI;
          f.hp = MAX_HP; f.stamina = MAX_STAMINA; f.staminaDelay = 0; f.state = 'idle'; f.stateTimer = 0; f.stateElapsed = 0;
          f.attackKey = null; f.attackHit = false; f.comboStep = 0; f.comboTimer = 0; f.dodgeCooldown = 0; f.iframeTimer = 0;
          f.parryActive = false; f.parryRiposteBonus = false; f.queuedAction = null; f.botCooldown = 0.7;
        });
    io.to(room.code).emit('fx', { type: 'round_start', round: room.round });
}
function createRoom(code, mode = 'pvp') {
    const room = { code, mode, fighters: [], phase: 'waiting', phaseTimer: 0, round: 0, hitstop: 0, tickCount: 0, winnerName: null };
    rooms.set(code, room); return room;
}
function spendStamina(f, amount) { f.stamina = Math.max(0, f.stamina - amount); f.staminaDelay = STAMINA_DELAY; }
function resolveHit(room, attacker, defender, atk) {
    if (defender.iframeTimer > 0) { io.to(room.code).emit('fx', { type: 'evade', id: defender.id, x: defender.x, y: defender.y }); return; }
    if (defender.state === 'parry' && defender.parryActive) {
          attacker.attackHit = true; attacker.state = 'stun'; attacker.stateElapsed = 0; attacker.stateTimer = PARRY_CFG.stunInflicted; attacker.attackKey = null;
          const pa = Math.atan2(attacker.y - defender.y, attacker.x - defender.x); attacker.vx = Math.cos(pa) * 320; attacker.vy = Math.sin(pa) * 320;
          defender.stamina = Math.min(MAX_STAMINA, defender.stamina + PARRY_CFG.staminaReward); defender.staminaDelay = 0; defender.state = 'idle'; defender.parryActive = false; defender.parryRiposteBonus = true;
          room.hitstop = PARRY_CFG.hitstop;
          io.to(room.code).emit('fx', { type: 'parry', defenderId: defender.id, attackerId: attacker.id, x: (attacker.x + defender.x) / 2, y: (attacker.y + defender.y) / 2 }); return;
    }
    attacker.attackHit = true; let dmg = atk.damage, riposte = false;
    if (defender.state === 'stun' && attacker.parryRiposteBonus) { dmg = Math.round(dmg * 1.45); riposte = true; attacker.parryRiposteBonus = false; }
    else if (attacker.parryRiposteBonus) attacker.parryRiposteBonus = false;
    defender.hp = Math.max(0, defender.hp - dmg);
    const pa = Math.atan2(defender.y - attacker.y, defender.x - attacker.x); defender.vx = Math.cos(pa) * atk.knockback; defender.vy = Math.sin(pa) * atk.knockback;
    room.hitstop = riposte ? 0.1 : atk.hitstop;
    if (defender.hp <= 0) {
          defender.state = 'dead'; attacker.wins += 1; room.hitstop = 0.16;
          io.to(room.code).emit('fx', { type: 'ko', winnerId: attacker.id, loserId: defender.id, x: defender.x, y: defender.y, damage: dmg, riposte });
          room.winnerName = attacker.name; room.phase = attacker.wins >= 3 ? 'match_over' : 'round_over'; room.phaseTimer = attacker.wins >= 3 ? 4.0 : 2.4;
        } else {
          defender.state = 'stun'; defender.stateElapsed = 0; defender.stateTimer = atk.stun; defender.attackKey = null; defender.parryActive = false;
          io.to(room.code).emit('fx', { type: atk.kind === 'heavy' || riposte ? 'heavy_hit' : 'hit', targetId: defender.id, attackerId: attacker.id, x: defender.x, y: defender.y, angle: pa, damage: dmg, riposte });
    }
}
function stepFighter(room, f) {
    f.stateElapsed += DT;
    if (f.iframeTimer > 0) f.iframeTimer = Math.max(0, f.iframeTimer - DT);
    if (f.dodgeCooldown > 0 && f.state !== 'dodge') f.dodgeCooldown = Math.max(0, f.dodgeCooldown - DT);
    if (f.comboTimer > 0 && f.state === 'idle') { f.comboTimer = Math.max(0, f.comboTimer - DT); if (f.comboTimer === 0) f.comboStep = 0; }
    if (f.staminaDelay > 0) f.staminaDelay = Math.max(0, f.staminaDelay - DT);
    else if (f.state === 'idle') f.stamina = Math.min(MAX_STAMINA, f.stamina + STAMINA_REGEN * DT);
    else if (f.state === 'stun') f.stamina = Math.min(MAX_STAMINA, f.stamina + STAMINA_REGEN * 0.35 * DT);
    if (f.state === 'attack') {
          const atk = ATTACK_DATA[f.attackKey];
          if (atk && f.stateElapsed >= atk.windup && f.stateElapsed <= atk.windup + atk.active && !f.attackHit) {
                  if (atk.kind === 'heavy' && Math.hypot(f.vx, f.vy) < 120) { f.vx = Math.cos(f.angle) * atk.lunge; f.vy = Math.sin(f.angle) * atk.lunge; }
                  const target = room.fighters.find((o) => o.id !== f.id && o.state !== 'dead');
                  if (target) { const dx = target.x - f.x, dy = target.y - f.y, dist = Math.hypot(dx, dy); if (dist <= atk.range + PLAYER_RADIUS && Math.abs(normAngle(Math.atan2(dy, dx) - f.angle)) <= atk.arc / 2 + 0.25) resolveHit(room, f, target, atk); }
          }
          f.stateTimer -= DT; f.vx *= 0.84; f.vy *= 0.84;
          if (f.stateTimer <= 0) { f.state = 'idle'; f.attackKey = null; if (f.queuedAction) { const q = f.queuedAction; f.queuedAction = null; triggerAction(room, f, q); } }
        } else if (f.state === 'dodge') { f.stateTimer -= DT; f.vx *= 0.94; f.vy *= 0.94; if (f.stateTimer <= 0) { f.state = 'idle'; if (f.queuedAction) { const q = f.queuedAction; f.queuedAction = null; triggerAction(room, f, q); } } }
    else if (f.state === 'parry') { f.stateTimer -= DT; f.parryActive = f.stateElapsed <= PARRY_CFG.active; f.vx *= 0.82; f.vy *= 0.82; if (f.stateTimer <= 0) { f.parryActive = false; f.state = 'idle'; if (f.queuedAction) { const q = f.queuedAction; f.queuedAction = null; triggerAction(room, f, q); } } }
    else if (f.state === 'stun') { f.stateTimer -= DT; f.vx *= 0.86; f.vy *= 0.86; if (f.stateTimer <= 0) f.state = 'idle'; }
    else if (f.state === 'idle') { let mx = f.input.mx, my = f.input.my; const len = Math.hypot(mx, my); if (len > 1) { mx /= len; my /= len; } f.vx += (mx * MOVE_SPEED - f.vx) * 0.32; f.vy += (my * MOVE_SPEED - f.vy) * 0.32; if (f.input.aim !== null && Number.isFinite(f.input.aim)) f.angle = f.input.aim; else if (len > 0.15) f.angle = Math.atan2(my, mx); }
    else { f.vx *= 0.88; f.vy *= 0.88; }
    f.x += f.vx * DT; f.y += f.vy * DT; const d = Math.hypot(f.x, f.y), maxR = ARENA_RADIUS - PLAYER_RADIUS;
    if (d > maxR) { f.x = (f.x / d) * maxR; f.y = (f.y / d) * maxR; f.vx *= 0.3; f.vy *= 0.3; }
}
function triggerAction(room, f, action) {
    if (room.phase !== 'fight' || f.state === 'dead' || f.state === 'stun') return;
    if (f.state === 'attack') { const atk = ATTACK_DATA[f.attackKey]; if (action === 'light' && atk && atk.kind === 'light' && f.stateElapsed >= atk.windup + atk.active * 0.5) f.queuedAction = 'light'; else if (f.stateElapsed >= (atk ? atk.windup + atk.active : 0.2)) f.queuedAction = action; return; }
    if (f.state === 'dodge' || f.state === 'parry') { if (f.stateTimer < 0.12) f.queuedAction = action; return; }
    if (action === 'light') { let nextKey = 'light1'; if (f.comboTimer > 0 && f.comboStep === 1) nextKey = 'light2'; else if (f.comboTimer > 0 && f.comboStep === 2) nextKey = 'light3'; const atk = ATTACK_DATA[nextKey]; if (f.stamina < 8) return; spendStamina(f, atk.stamina); f.state = 'attack'; f.attackKey = nextKey; f.attackHit = false; f.comboStep = atk.combo; f.comboTimer = atk.comboWindow; f.stateElapsed = 0; f.stateTimer = atk.windup + atk.active + atk.recovery; if (f.input.aim !== null && Number.isFinite(f.input.aim)) f.angle = f.input.aim; f.vx = Math.cos(f.angle) * atk.lunge; f.vy = Math.sin(f.angle) * atk.lunge; io.to(room.code).emit('fx', { type: 'swing', kind: atk.kind, combo: atk.combo, id: f.id, x: f.x, y: f.y, angle: f.angle, arc: atk.arc, range: atk.range, windup: atk.windup, active: atk.active }); }
    else if (action === 'heavy') { const atk = ATTACK_DATA.heavy; if (f.stamina < 12) return; spendStamina(f, atk.stamina); f.state = 'attack'; f.attackKey = 'heavy'; f.attackHit = false; f.comboStep = 0; f.comboTimer = 0; f.stateElapsed = 0; f.stateTimer = atk.windup + atk.active + atk.recovery; if (f.input.aim !== null && Number.isFinite(f.input.aim)) f.angle = f.input.aim; f.vx = Math.cos(f.angle) * 60; f.vy = Math.sin(f.angle) * 60; io.to(room.code).emit('fx', { type: 'swing', kind: 'heavy', combo: 0, id: f.id, x: f.x, y: f.y, angle: f.angle, arc: atk.arc, range: atk.range, windup: atk.windup, active: atk.active }); }
    else if (action === 'dodge') { if (f.dodgeCooldown > 0 || f.stamina < DODGE_CFG.stamina) return; spendStamina(f, DODGE_CFG.stamina); const hasMove = Math.hypot(f.input.mx, f.input.my) > 0.15; const dirAngle = hasMove ? Math.atan2(f.input.my, f.input.mx) : f.angle; f.angle = dirAngle; f.state = 'dodge'; f.stateElapsed = 0; f.stateTimer = DODGE_CFG.duration; f.iframeTimer = DODGE_CFG.iframes; f.dodgeCooldown = DODGE_CFG.cooldown; f.vx = Math.cos(dirAngle) * DODGE_CFG.speed; f.vy = Math.sin(dirAngle) * DODGE_CFG.speed; io.to(room.code).emit('fx', { type: 'dodge', id: f.id, x: f.x, y: f.y, angle: dirAngle }); }
    else if (action === 'parry') { if (f.stamina < PARRY_CFG.stamina) return; spendStamina(f, PARRY_CFG.stamina); f.state = 'parry'; f.stateElapsed = 0; f.stateTimer = PARRY_CFG.duration; f.parryActive = true; if (f.input.aim !== null && Number.isFinite(f.input.aim)) f.angle = f.input.aim; f.vx *= 0.25; f.vy *= 0.25; io.to(room.code).emit('fx', { type: 'parry_stance', id: f.id, x: f.x, y: f.y, angle: f.angle }); }
}
function updateBot(room, bot, enemy) {
    if (room.phase !== 'fight' || bot.state === 'dead' || !enemy) { bot.input.mx = 0; bot.input.my = 0; return; }
    const dx = enemy.x - bot.x, dy = enemy.y - bot.y, dist = Math.hypot(dx, dy), toEnemy = Math.atan2(dy, dx);
    bot.input.aim = toEnemy; bot.botStrafeTimer -= DT;
    if (bot.botStrafeTimer <= 0) { bot.botStrafeDir = Math.random() < 0.5 ? -1 : 1; bot.botStrafeTimer = 0.8 + Math.random() * 1.1; }
    bot.botCooldown -= DT;
    if (enemy.state === 'attack' && dist < 120 && bot.state === 'idle' && bot.botCooldown <= 0.15) {
          const r = Math.random();
          if (r < 0.025 && bot.stamina >= PARRY_CFG.stamina) { triggerAction(room, bot, 'parry'); bot.botCooldown = 0.7; return; }
          if (r < 0.05 && bot.stamina >= DODGE_CFG.stamina) { bot.input.mx = -Math.cos(toEnemy) + Math.cos(toEnemy + Math.PI / 2) * bot.botStrafeDir; bot.input.my = -Math.sin(toEnemy) + Math.sin(toEnemy + Math.PI / 2) * bot.botStrafeDir; triggerAction(room, bot, 'dodge'); bot.botCooldown = 0.65; return; }
    }
    if (dist > 82) { bot.input.mx = Math.cos(toEnemy) * 0.85 + Math.cos(toEnemy + Math.PI / 2) * 0.35 * bot.botStrafeDir; bot.input.my = Math.sin(toEnemy) * 0.85 + Math.sin(toEnemy + Math.PI / 2) * 0.35 * bot.botStrafeDir; }
    else if (dist < 50) { bot.input.mx = -Math.cos(toEnemy) * 0.6 + Math.cos(toEnemy + Math.PI / 2) * 0.5 * bot.botStrafeDir; bot.input.my = -Math.sin(toEnemy) * 0.6 + Math.sin(toEnemy + Math.PI / 2) * 0.5 * bot.botStrafeDir; }
    else { bot.input.mx = Math.cos(toEnemy + Math.PI / 2) * 0.65 * bot.botStrafeDir; bot.input.my = Math.sin(toEnemy + Math.PI / 2) * 0.65 * bot.botStrafeDir; }
    if (bot.state === 'idle' && bot.botCooldown <= 0 && dist < 105 && bot.stamina >= 20) {
          if (enemy.state === 'stun') { triggerAction(room, bot, 'heavy'); bot.botCooldown = 0.9; }
          else if (Math.random() < 0.32 && bot.stamina >= 32) { triggerAction(room, bot, 'heavy'); bot.botCooldown = 0.95 + Math.random() * 0.55; }
          else { triggerAction(room, bot, 'light'); bot.botCooldown = 0.34 + Math.random() * 0.45; }
    }
}
function resolveFighterOverlap(room) {
    if (room.fighters.length < 2) return;
    const a = room.fighters[0], b = room.fighters[1], dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy), minDist = PLAYER_RADIUS * 2;
    if (dist > 0.001 && dist < minDist) { const push = (minDist - dist) / 2, nx = dx / dist, ny = dy / dist; a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push; }
}
function serializeRoom(room) {
    return { code: room.code, mode: room.mode, phase: room.phase, phaseTimer: Number(room.phaseTimer.toFixed(2)), round: room.round, winnerName: room.winnerName, arenaRadius: ARENA_RADIUS, fighters: room.fighters.map((f) => ({ id: f.id, name: f.name, color: f.color, isBot: f.isBot, x: Number(f.x.toFixed(1)), y: Number(f.y.toFixed(1)), angle: Number(f.angle.toFixed(3)), hp: f.hp, stamina: Math.round(f.stamina), wins: f.wins, state: f.state, stateTimer: Number(f.stateTimer.toFixed(2)), attackKey: f.attackKey, iframe: f.iframeTimer > 0, parryActive: f.parryActive, riposteReady: f.parryRiposteBonus })) };
}
setInterval(() => {
    for (const room of rooms.values()) {
          if (room.fighters.length === 0) continue;
          if (room.hitstop > 0) { room.hitstop = Math.max(0, room.hitstop - DT); room.tickCount++; if (room.tickCount % BROADCAST_EVERY === 0) io.to(room.code).emit('state', serializeRoom(room)); continue; }
          if (room.phase === 'countdown') { room.phaseTimer -= DT; if (room.phaseTimer <= 0) { room.phase = 'fight'; io.to(room.code).emit('fx', { type: 'fight' }); } }
          else if (room.phase === 'round_over') { room.phaseTimer -= DT; if (room.phaseTimer <= 0) resetRound(room); }
          else if (room.phase === 'match_over') { room.phaseTimer -= DT; if (room.phaseTimer <= 0) { room.fighters.forEach((f) => (f.wins = 0)); room.round = 0; room.winnerName = null; resetRound(room); } }
          for (const f of room.fighters) { if (f.isBot) updateBot(room, f, room.fighters.find((o) => o.id !== f.id)); stepFighter(room, f); }
          resolveFighterOverlap(room); room.tickCount++;
          if (room.tickCount % BROADCAST_EVERY === 0) io.to(room.code).emit('state', serializeRoom(room));
    }
  }, 1000 / TICK_RATE);
function leaveCurrentRoom(socket) {
    const qi = quickQueue.indexOf(socket); if (qi >= 0) quickQueue.splice(qi, 1);
    const code = socketToRoom.get(socket.id); if (!code) return;
    socketToRoom.delete(socket.id); socket.leave(code);
    const room = rooms.get(code); if (!room) return;
    room.fighters = room.fighters.filter((f) => f.id !== socket.id);
    if (!room.fighters.some((f) => !f.isBot)) rooms.delete(code);
    else { room.phase = 'waiting'; room.round = 0; room.winnerName = null; room.fighters.forEach((f) => (f.wins = 0)); io.to(code).emit('room_info', { code, notice: '상대가 퇴장했습니다. 대기 중...' }); io.to(code).emit('state', serializeRoom(room)); }
}
io.on('connection', (socket) => {
    socket.on('join_bot', ({ name } = {}) => { leaveCurrentRoom(socket); const code = makeRoomCode(), room = createRoom(code, 'bot'); room.fighters.push(createFighter(socket.id, name || '도전자', -155, 0, '#5eead4', false), createFighter('BOT_' + code, '훈련병 AI', 155, Math.PI, '#fb7185', true)); socket.join(code); socketToRoom.set(socket.id, code); socket.emit('joined', { code, myId: socket.id, mode: 'bot' }); resetRound(room); });
  socket.on('create_room', ({ name } = {}) => { leaveCurrentRoom(socket); const code = makeRoomCode(), room = createRoom(code, 'pvp'); room.fighters.push(createFighter(socket.id, name || '도전자 1', -155, 0, '#5eead4', false)); socket.join(code); socketToRoom.set(socket.id, code); socket.emit('joined', { code, myId: socket.id, mode: 'pvp' }); io.to(code).emit('state', serializeRoom(room)); });
  socket.on('join_room', ({ code, name } = {}) => { const clean = String(code || '').trim().toUpperCase(), room = rooms.get(clean); if (!room) return socket.emit('error_msg', '존재하지 않는 방 코드입니다.'); if (room.mode === 'bot' || room.fighters.length >= 2) return socket.emit('error_msg', '입장할 수 없는 방입니다.'); leaveCurrentRoom(socket); room.fighters.push(createFighter(socket.id, name || '도전자 2', 155, Math.PI, '#fbbf24', false)); socket.join(clean); socketToRoom.set(socket.id, clean); socket.emit('joined', { code: clean, myId: socket.id, mode: 'pvp' }); resetRound(room); });
  socket.on('quick_match', ({ name } = {}) => { leaveCurrentRoom(socket); socket.data.name = String(name || '도전자').slice(0, 12); if (quickQueue.length > 0) { const peer = quickQueue.shift(); if (peer.connected && peer.id !== socket.id) { const code = makeRoomCode(), room = createRoom(code, 'pvp'); room.fighters.push(createFighter(peer.id, peer.data.name || '도전자 1', -155, 0, '#5eead4', false), createFighter(socket.id, socket.data.name || '도전자 2', 155, Math.PI, '#fbbf24', false)); peer.join(code); socket.join(code); socketToRoom.set(peer.id, code); socketToRoom.set(socket.id, code); peer.emit('joined', { code, myId: peer.id, mode: 'pvp' }); socket.emit('joined', { code, myId: socket.id, mode: 'pvp' }); resetRound(room); return; } } quickQueue.push(socket); socket.emit('queue_waiting'); });
  socket.on('input', (p = {}) => { const code = socketToRoom.get(socket.id); if (!code) return; const room = rooms.get(code); if (!room) return; const f = room.fighters.find((x) => x.id === socket.id); if (!f) return; f.input.mx = clamp(Number(p.mx) || 0, -1, 1); f.input.my = clamp(Number(p.my) || 0, -1, 1); f.input.aim = Number.isFinite(p.aim) ? Number(p.aim) : null; });
  socket.on('action', (p = {}) => { const code = socketToRoom.get(socket.id); if (!code) return; const room = rooms.get(code); if (!room) return; const f = room.fighters.find((x) => x.id === socket.id); if (!f) return; if (['light', 'heavy', 'dodge', 'parry'].includes(p.type)) triggerAction(room, f, p.type); });
  socket.on('leave_room', () => leaveCurrentRoom(socket));
  socket.on('disconnect', () => leaveCurrentRoom(socket));
});
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Iron Arena listening on http://localhost:${PORT}`));
