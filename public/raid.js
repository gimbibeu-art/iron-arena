// 보스 레이드 화면: 보스 크기, 공격 예고 장판, 안내 문구, 보스 드롭 획득
// + 레이드 전용: XP 획득 → 레벨업(SP +3), 레벨·XP·총합 스탯 HUD, 서버에 Lv/SP 전달
// PR #5: 보스 2종(강철 거수 / 잿빛 파수꾼 · 철갑 거병) · 패턴 예고음 · 페이즈 2 연출/포효 · 드롭 사운드
(() => {
  const IA = window.IA;
  if (!IA || !IA.socket || !IA.scene) return;
  const { socket, scene, meshes, S } = IA, $ = (id) => document.getElementById(id);
  const sfx = (n, o) => { try { if (window.IAAudio) window.IAAudio.play(n, o); } catch (_) {} };
  const haptic = (k) => { try { if (window.IAAudio) window.IAAudio.vibrate(k); } catch (_) {} };
  const btn = $("btnRaid");
  if (btn) btn.onclick = () => {
    IA.unlockAudio();
    $("lobbyMsg").textContent = "";
    const p = IA.player(), rp = IA.raidProfile();
    p.lv = rp.lv; p.sp = rp.spent;   // 레이드에서만 서버가 반영 (PvP는 외형만)
    socket.emit("join_raid", p);
  };
  const tips = { slam: "내려찍기! 패링/회피", sweep: "휩쓸기! 회피", charge: "돌진! 옆으로", thrust: "창 찌르기! 패링/옆으로", cleave: "광역 베기! 회피", quake: "지면 강타! 멀리" };
  const teleSound = { slam: "boss_slam", sweep: "boss_sweep", charge: "boss_charge", thrust: "boss_thrust", cleave: "boss_sweep", quake: "boss_quake" };
  const BOSS_SCALE = { golem: 1.9, warden: 2.0 };
  let teles = [];
  let raidMode = false;
  const drop = (t) => {
    scene.remove(t.base, t.fill);
    if (t.geom) t.geom.dispose();
    if (t.base && t.base.material) t.base.material.dispose();
    if (t.fill && t.fill.material) t.fill.material.dispose();
  };
  const clear = () => { teles.forEach(drop); teles = []; };
  const leaveBtn = $("btnLeave");
  if (leaveBtn) leaveBtn.addEventListener("click", () => { raidMode = false; if (IA.refreshRaidHudFor) IA.refreshRaidHudFor(); clear(); });
  socket.on("joined", (j) => {
    clear();
    raidMode = !!(j && j.mode === "raid");
    if (IA.refreshRaidHudFor) IA.refreshRaidHudFor();
    if (raidMode) {
      const nm = j.bossId === "warden" ? "잿빛 파수꾼" : "강철 거수";
      IA.showBanner(nm + " · Lv." + IA.raidProfile().lv + " 도전!", 1.4);
    }
  });
  // ---- XP: 레이드에서 준 피해/패링/처치만큼 경험치 (PvP·훈련병 방에서는 미적용) ----
  const myId = () => IA.getMyId();
  socket.on("state", (s) => {
    for (const f of s.fighters) {
      if (!f.id.startsWith("BOSS_") || !meshes[f.id]) continue;
      const m = meshes[f.id];
      if (f.bossKind) m.bossKind = f.bossKind;
      m.root.scale.setScalar(BOSS_SCALE[m.bossKind || "golem"] || 1.9);
    }
    if (s.phase !== "fight") clear();
  });
  function shape(e) {
    let g;
    const lane = e.pattern === "charge" || e.lane || (e.width > 0 && e.arc === 0);
    if (lane) { g = new THREE.PlaneGeometry(e.range * S, e.width * S); g.translate(e.range * S / 2, 0, 0); }
    else if (e.arc > 6) g = new THREE.CircleGeometry(e.range * S, 48);
    else g = new THREE.CircleGeometry(e.range * S, 32, -e.arc / 2, e.arc);
    const color = e.pattern === "slam" ? 0xfde047 : e.pattern === "sweep" ? 0x60a5fa : e.pattern === "thrust" ? 0xff8a3c : e.pattern === "cleave" ? 0xf472b6 : e.pattern === "quake" ? 0xfbbf24 : 0xef4444;
    const make = (opacity, y) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -e.angle;
      m.position.set(e.x * S, y, e.y * S);
      scene.add(m);
      return m;
    };
    return { geom: g, base: make(0.18, 0.05), fill: make(0.45, 0.07), start: performance.now(), ms: e.time * 1000, line: lane };
  }
  socket.on("fx", (e) => {
    if (e.type === "boss_tele") {
      teles.push(shape(e));
      IA.showBanner(tips[e.pattern] || "보스 공격!", e.time);
      sfx(teleSound[e.pattern] || "boss_slam");
      if (e.lane || e.pattern === "charge") haptic("light");
    }
    else if (e.type === "boss_phase") { sfx("boss_phase"); haptic("phase"); }
    else if (e.type === "boss_msg") { IA.showBanner(e.text, 1.4); if (/그로기/.test(e.text)) sfx("boss_groggy"); }
    else if (e.type === "boss_drop" && e.winnerId === myId()) {
      const isNew = IA.grantDrop ? IA.grantDrop(e.hero, e.cat, e.itemId, e.name) : false;
      IA.showBanner(isNew ? `🎁 희귀 드롭! ${e.name}` : `💎 중복 드롭! ${e.name} (+120G)`, 3.2);
      sfx("drop");
    }
    else if (e.type === "ko") {
      if (raidMode && e.winnerId === myId()) { IA.addRaidXP(80); sfx("boss_down"); }
      clear();
    }
    else if (raidMode && e.attackerId === myId() && (e.type === "hit" || e.type === "heavy_hit")) IA.addRaidXP((e.damage || 0) * 0.6);
    else if (raidMode && e.type === "parry" && e.defenderId === myId()) IA.addRaidXP(6);
  });
  function tick(now) {
    requestAnimationFrame(tick);
    teles = teles.filter((t) => {
      const p = Math.max(0.01, (now - t.start) / t.ms);
      if (p >= 1.15) { drop(t); return false; }
      const k = Math.min(1, p);
      t.fill.scale.set(k, t.line ? 1 : k, 1);
      return true;
    });
  }
  requestAnimationFrame(tick);
})();
