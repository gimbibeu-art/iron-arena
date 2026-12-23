(() => {
    const socket = io();
    const $ = (id) => document.getElementById(id);
    const lobbyEl = $('lobby'), gameWrap = $('gameWrap'), lobbyMsg = $('lobbyMsg'), nameInput = $('nameInput'), codeInput = $('codeInput'), bannerEl = $('banner'), canvas = $('arena'), ctx = canvas.getContext('2d');
    let myId = null, state = null, renderPos = {}, shakeMag = 0, flashes = [], slashes = [], particles = [], popups = [], ghosts = [], bannerTimer = 0;
    let audioCtx = null;
    function unlockAudio() { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); }
    function tone(freq, endFreq, dur, type = 'triangle', vol = 0.14) { if (!audioCtx) return; const now = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, now); o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur); g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur); o.connect(g); g.connect(audioCtx.destination); o.start(now); o.stop(now + dur); }
    function sfx(name) { if (!audioCtx) return; if (name === 'swing') tone(260, 95, 0.11, 'sawtooth', 0.05); else if (name === 'heavy_swing') tone(170, 55, 0.24, 'sawtooth', 0.08); else if (name === 'hit') { tone(160, 48, 0.13, 'square', 0.14); tone(90, 35, 0.16, 'triangle', 0.18); } else if (name === 'heavy_hit') { tone(120, 30, 0.25, 'sawtooth', 0.22); tone(65, 22, 0.28, 'triangle', 0.26); } else if (name === 'parry') { tone(1480, 920, 0.22, 'triangle', 0.22); tone(2220, 1400, 0.3, 'sine', 0.18); tone(320, 90, 0.14, 'square', 0.1); } else if (name === 'dodge') tone(420, 150, 0.12, 'sine', 0.07); else if (name === 'ko') { tone(140, 28, 0.55, 'sawtooth', 0.24); tone(520, 110, 0.4, 'triangle', 0.16); } else if (name === 'fight') tone(520, 780, 0.2, 'triangle', 0.12); }
    function showBanner(text, dur = 1.1) { bannerTimer = dur; bannerEl.textContent = text; bannerEl.classList.remove('hidden'); }
    function spawnSparks(x, y, color, count = 14, speed = 260) { for (let i = 0; i < count; i++) { const a = Math.random() * Math.PI * 2, sp = speed * (0.35 + Math.random() * 0.85); particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.22 + Math.random() * 0.22, maxLife: 0.44, r: 2 + Math.random() * 3.5, color }); } }
    function addPopup(x, y, text, color, scale = 1) { popups.push({ x, y, text, color, scale, life: 0.72, maxLife: 0.72 }); }
    const getName = () => nameInput.value.trim() || '도전자';
    $('btnBot').onclick = () => { unlockAudio(); lobbyMsg.textContent = ''; socket.emit('join_bot', { name: getName() }); };
    $('btnQuick').onclick = () => { unlockAudio(); lobbyMsg.textContent = '상대를 찾는 중...'; socket.emit('quick_match', { name: getName() }); };
    $('btnCreate').onclick = () => { unlockAudio(); lobbyMsg.textContent = ''; socket.emit('create_room', { name: getName() }); };
    $('btnJoin').onclick = () => { unlockAudio(); const code = codeInput.value.trim().toUpperCase(); if (code.length < 4) { lobbyMsg.textContent = '4자리 방 코드를 입력해 주세요.'; return; } lobbyMsg.textContent = ''; socket.emit('join_room', { code, name: getName() }); };
    $('btnLeave').onclick = () => { socket.emit('leave_room'); state = null; myId = null; renderPos = {}; gameWrap.classList.add('hidden'); lobbyEl.classList.remove('hidden'); lobbyMsg.textContent = ''; };
    socket.on('error_msg', (m) => { lobbyMsg.textContent = m; });
    socket.on('queue_waiting', () => { lobbyMsg.textContent = '매칭 대기 중... 다른 플레이어를 기다리고 있어요.'; });
    socket.on('room_info', ({ notice }) => { if (notice) showBanner(notice, 2.0); });
    socket.on('joined', ({ code, myId: id }) => { myId = id; $('roomTag').textContent = code; lobbyEl.classList.add('hidden'); gameWrap.classList.remove('hidden'); resize(); });
    socket.on('state', (s) => { state = s; for (const f of s.fighters) { if (!renderPos[f.id]) renderPos[f.id] = { x: f.x, y: f.y, angle: f.angle }; } updateHud(s); });
    socket.on('fx', (ev) => {
          if (ev.type === 'round_start') showBanner(`ROUND ${ev.round}`, 1.25);
          else if (ev.type === 'fight') { showBanner('FIGHT!', 0.65); sfx('fight'); }
          else if (ev.type === 'swing') { slashes.push({ id: ev.id, x: ev.x, y: ev.y, angle: ev.angle, arc: ev.arc, range: ev.range, kind: ev.kind, elapsed: 0, windup: ev.windup, active: ev.active, total: ev.windup + ev.active + 0.12 }); sfx(ev.kind === 'heavy' ? 'heavy_swing' : 'swing'); }
          else if (ev.type === 'dodge') { ghosts.push({ x: ev.x, y: ev.y, angle: ev.angle, life: 0.28, maxLife: 0.28, color: '#93c5fd' }); spawnSparks(ev.x, ev.y, '#93c5fd', 7, 130); sfx('dodge'); }
          else if (ev.type === 'evade') { addPopup(ev.x, ev.y - 34, 'EVADE!', '#60a5fa', 1.05); }
          else if (ev.type === 'parry') { shakeMag = Math.max(shakeMag, 16); flashes.push({ x: ev.x, y: ev.y, r: 10, maxR: 130, color: '#fde047', life: 0.28, maxLife: 0.28 }); spawnSparks(ev.x, ev.y, '#fef08a', 26, 390); addPopup(ev.x, ev.y - 42, 'PARRY!', '#fde047', 1.45); sfx('parry'); }
          else if (ev.type === 'hit') { shakeMag = Math.max(shakeMag, 7); spawnSparks(ev.x, ev.y, '#fca5a5', 12, 230); addPopup(ev.x, ev.y - 34, `-${ev.damage}`, '#ffffff', 1.0); sfx('hit'); }
          else if (ev.type === 'heavy_hit') { shakeMag = Math.max(shakeMag, 14); flashes.push({ x: ev.x, y: ev.y, r: 8, maxR: 95, color: ev.riposte ? '#fde047' : '#f87171', life: 0.22, maxLife: 0.22 }); spawnSparks(ev.x, ev.y, ev.riposte ? '#fde047' : '#fb7185', 22, 340); addPopup(ev.x, ev.y - 38, ev.riposte ? `RIPOSTE! -${ev.damage}` : `-${ev.damage}`, ev.riposte ? '#fde047' : '#fda4af', ev.riposte ? 1.35 : 1.2); sfx('heavy_hit'); }
          else if (ev.type === 'ko') { shakeMag = Math.max(shakeMag, 22); flashes.push({ x: ev.x, y: ev.y, r: 12, maxR: 180, color: '#ef4444', life: 0.4, maxLife: 0.4 }); spawnSparks(ev.x, ev.y, '#fbbf24', 36, 420); showBanner('K.O.!', 1.5); sfx('ko'); }
        });
    function updateHud(s) {
          $('roundTag').textContent = `R${Math.max(1, s.round)}`;
          const f1 = s.fighters[0], f2 = s.fighters[1];
          const renderPips = (n) => Array.from({ length: 3 }, (_, i) => `<span class="pip ${i < n ? 'on' : ''}"></span>`).join('');
          if (f1) { $('p1Name').textContent = f1.name + (f1.id === myId ? ' (나)' : ''); $('p1Hp').style.width = `${Math.max(0, f1.hp)}%`; $('p1Stm').style.width = `${Math.max(0, f1.stamina)}%`; $('p1Wins').innerHTML = renderPips(f1.wins); }
          if (f2) { $('p2Name').textContent = f2.name + (f2.id === myId ? ' (나)' : ''); $('p2Hp').style.width = `${Math.max(0, f2.hp)}%`; $('p2Stm').style.width = `${Math.max(0, f2.stamina)}%`; $('p2Wins').innerHTML = renderPips(f2.wins); }
          else { $('p2Name').textContent = '대기 중...'; $('p2Hp').style.width = '0%'; $('p2Stm').style.width = '0%'; $('p2Wins').innerHTML = renderPips(0); }
          if (s.phase === 'waiting' && s.fighters.length === 1) showBanner(`방 코드: ${s.code}`, 0.4);
          else if (s.phase === 'match_over' && s.winnerName) showBanner(`${s.winnerName} 승리!`, 0.4);
    }
    const keys = {}; let joyVec = { x: 0, y: 0 }, mouseAim = null, lastInputSent = 0;
    function sendAction(type) { unlockAudio(); if (!state || state.phase !== 'fight') return; socket.emit('action', { type }); }
    window.addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault(); if (keys[k]) return; keys[k] = true; if (k === 'j' || k === 'z') sendAction('light'); else if (k === 'k' || k === 'x') sendAction('heavy'); else if (k === ' ' || k === 'shift') sendAction('dodge'); else if (k === 'l' || k === 'c' || k === 'e') sendAction('parry'); });
    window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
    canvas.addEventListener('mousemove', (e) => { if (!state || !myId) return; const me = renderPos[myId]; if (!me) return; const { scale, cx, cy } = viewMetrics(); mouseAim = Math.atan2((e.clientY - cy) / scale - me.y, (e.clientX - cx) / scale - me.x); });
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) sendAction('light'); else if (e.button === 2) sendAction('heavy'); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.querySelectorAll('.act-btn').forEach((btn) => { btn.addEventListener('pointerdown', (e) => { e.preventDefault(); sendAction(btn.dataset.act); }); });
    const joyBase = $('joyBase'), joyKnob = $('joyKnob'); let joyId = null;
    function updateJoy(cx0, cy0) { const rect = joyBase.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, maxR = 40; let dx = cx0 - cx, dy = cy0 - cy, d = Math.hypot(dx, dy); if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; } joyKnob.style.transform = `translate(${dx}px, ${dy}px)`; joyVec.x = dx / maxR; joyVec.y = dy / maxR; }
    joyBase.addEventListener('pointerdown', (e) => { e.preventDefault(); unlockAudio(); joyId = e.pointerId; joyBase.setPointerCapture(joyId); updateJoy(e.clientX, e.clientY); });
    joyBase.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) updateJoy(e.clientX, e.clientY); });
    const resetJoy = (e) => { if (e.pointerId !== joyId) return; joyId = null; joyVec.x = 0; joyVec.y = 0; joyKnob.style.transform = 'translate(0px, 0px)'; };
    joyBase.addEventListener('pointerup', resetJoy); joyBase.addEventListener('pointercancel', resetJoy);
    function pumpInput(now) {
          if (!state || !myId || now - lastInputSent < 33) return; lastInputSent = now;
          let mx = joyVec.x, my = joyVec.y;
          if (keys['w'] || keys['arrowup']) my -= 1; if (keys['s'] || keys['arrowdown']) my += 1; if (keys['a'] || keys['arrowleft']) mx -= 1; if (keys['d'] || keys['arrowright']) mx += 1;
          const len = Math.hypot(mx, my); if (len > 1) { mx /= len; my /= len; }
          let aim = mouseAim;
          if (aim === null && state.fighters.length >= 2) { const me = state.fighters.find((f) => f.id === myId), en = state.fighters.find((f) => f.id !== myId); if (me && en && len < 0.15) aim = Math.atan2(en.y - me.y, en.x - me.x); }
          socket.emit('input', { mx, my, aim });
    }
    function resize() { const dpr = Math.min(window.devicePixelRatio || 1, 2); canvas.width = Math.floor(window.innerWidth * dpr); canvas.height = Math.floor(window.innerHeight * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    window.addEventListener('resize', resize); resize();
    function viewMetrics() { const w = window.innerWidth, h = window.innerHeight, scale = Math.max(0.42, Math.min(w, h - 100) / 860); return { w, h, scale, cx: w / 2, cy: h / 2 - 12 }; }
    let lastT = performance.now();
    function loop(now) {
          const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; pumpInput(now);
          if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0 && state && state.phase === 'fight') bannerEl.classList.add('hidden'); }
          shakeMag *= Math.pow(0.002, dt);
          const { w, h, scale, cx, cy } = viewMetrics(); ctx.clearRect(0, 0, w, h);
          const bg = ctx.createRadialGradient(cx, cy, 30, cx, cy, Math.max(w, h) * 0.72); bg.addColorStop(0, '#272420'); bg.addColorStop(1, '#0c0d11'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
          ctx.save(); ctx.translate(cx + (Math.random() - 0.5) * shakeMag, cy + (Math.random() - 0.5) * shakeMag); ctx.scale(scale, scale);
          const R = state ? state.arenaRadius : 380, floor = ctx.createRadialGradient(0, -40, 20, 0, 0, R);
          floor.addColorStop(0, '#3c362e'); floor.addColorStop(0.75, '#26231e'); floor.addColorStop(1, '#1a1815');
          ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fillStyle = floor; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#575045'; ctx.stroke();
          ctx.beginPath(); ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,235,195,0.12)'; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-R + 24, 0); ctx.lineTo(R - 24, 0); ctx.moveTo(0, -R + 24); ctx.lineTo(0, R - 24); ctx.strokeStyle = 'rgba(255,235,195,0.06)'; ctx.stroke();
          for (let i = ghosts.length - 1; i >= 0; i--) { const g = ghosts[i]; g.life -= dt; if (g.life <= 0) { ghosts.splice(i, 1); continue; } ctx.globalAlpha = (g.life / g.maxLife) * 0.45; ctx.beginPath(); ctx.arc(g.x, g.y, 20, 0, Math.PI * 2); ctx.fillStyle = g.color; ctx.fill(); }
          ctx.globalAlpha = 1;
          for (let i = slashes.length - 1; i >= 0; i--) {
                  const sl = slashes[i]; sl.elapsed += dt; if (sl.elapsed >= sl.total) { slashes.splice(i, 1); continue; }
                  const o = renderPos[sl.id]; ctx.save(); ctx.translate(o ? o.x : sl.x, o ? o.y : sl.y);
                  if (sl.elapsed < sl.windup) { const p = sl.elapsed / sl.windup; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, sl.range, sl.angle - sl.arc / 2, sl.angle + sl.arc / 2); ctx.closePath(); ctx.fillStyle = sl.kind === 'heavy' ? `rgba(239,68,68,${0.14 + p * 0.24})` : `rgba(255,255,255,${0.08 + p * 0.14})`; ctx.fill(); ctx.lineWidth = sl.kind === 'heavy' ? 3 : 1.5; ctx.strokeStyle = sl.kind === 'heavy' ? `rgba(252,165,165,${0.4 + p * 0.5})` : 'rgba(255,255,255,0.35)'; ctx.stroke(); }
                  else { const aP = Math.min(1, (sl.elapsed - sl.windup) / (sl.active + 0.12)); ctx.globalAlpha = 1 - aP; ctx.beginPath(); ctx.arc(0, 0, sl.range * (0.9 + aP * 0.14), sl.angle - sl.arc / 2, sl.angle + sl.arc / 2); ctx.lineWidth = (sl.kind === 'heavy' ? 22 : 13) * (1 - aP * 0.5); ctx.strokeStyle = sl.kind === 'heavy' ? '#fb7185' : '#e0f2fe'; ctx.lineCap = 'round'; ctx.stroke(); }
                  ctx.restore();
          }
          if (state) {
                  for (const f of state.fighters) {
                            const rp = renderPos[f.id] || (renderPos[f.id] = { x: f.x, y: f.y, angle: f.angle });
                            rp.x += (f.x - rp.x) * Math.min(1, dt * 22); rp.y += (f.y - rp.y) * Math.min(1, dt * 22);
                            let da = f.angle - rp.angle; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; rp.angle += da * Math.min(1, dt * 24);
                            ctx.save(); ctx.translate(rp.x, rp.y); ctx.beginPath(); ctx.ellipse(0, 14, 21, 9, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fill();
                            if (f.parryActive) { ctx.beginPath(); ctx.arc(0, 0, 31, f.angle - 1.15, f.angle + 1.15); ctx.lineWidth = 6; ctx.strokeStyle = '#fde047'; ctx.lineCap = 'round'; ctx.stroke(); }
                            if (f.riposteReady) { ctx.beginPath(); ctx.arc(0, 0, 29, 0, Math.PI * 2); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(253,224,71,0.85)'; ctx.stroke(); }
                            if (f.state === 'stun') { ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#fb923c'; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]); }
                            ctx.globalAlpha = f.iframe ? 0.45 : f.state === 'dead' ? 0.35 : 1; ctx.rotate(rp.angle);
                            ctx.fillStyle = f.riposteReady ? '#fde047' : '#e2e8f0'; ctx.fillRect(14, 10, 30, 5); ctx.fillStyle = '#94a3b8'; ctx.fillRect(11, 6, 4, 13);
                            ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fillStyle = f.state === 'stun' ? '#fdba74' : f.color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#0f172a'; ctx.stroke(); ctx.fillStyle = '#0f172a'; ctx.fillRect(8, -9, 7, 18);
                            ctx.restore(); ctx.globalAlpha = 1;
                  }
          }
          for (let i = flashes.length - 1; i >= 0; i--) { const fl = flashes[i]; fl.life -= dt; if (fl.life <= 0) { flashes.splice(i, 1); continue; } const p = 1 - fl.life / fl.maxLife; ctx.beginPath(); ctx.arc(fl.x, fl.y, fl.r + (fl.maxR - fl.r) * p, 0, Math.PI * 2); ctx.lineWidth = 8 * (1 - p); ctx.strokeStyle = fl.color; ctx.globalAlpha = 1 - p; ctx.stroke(); }
          ctx.globalAlpha = 1;
          for (let i = particles.length - 1; i >= 0; i--) { const pt = particles[i]; pt.life -= dt; if (pt.life <= 0) { particles.splice(i, 1); continue; } pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vx *= 0.9; pt.vy *= 0.9; ctx.globalAlpha = pt.life / pt.maxLife; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fillStyle = pt.color; ctx.fill(); }
          ctx.globalAlpha = 1;
          for (let i = popups.length - 1; i >= 0; i--) { const po = popups[i]; po.life -= dt; if (po.life <= 0) { popups.splice(i, 1); continue; } po.y -= 42 * dt; ctx.globalAlpha = Math.min(1, (po.life / po.maxLife) * 1.4); ctx.font = `900 ${Math.round(20 * po.scale)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.strokeText(po.text, po.x, po.y); ctx.fillStyle = po.color; ctx.fillText(po.text, po.x, po.y); }
          ctx.globalAlpha = 1; ctx.restore(); requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  })();
