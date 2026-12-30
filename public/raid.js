// 보스 레이드 화면: 보스 크기, 공격 예고 장판, 안내 문구, 보스 드롭 획득
// + 레이드 전용: XP 획득 → 레벨업(SP +3), 레벨·XP·총합 스탯 HUD, 서버에 Lv/SP 전달
(() => {
  const IA = window.IA;
  if (!IA || !IA.socket || !IA.scene) return;
  const { socket, scene, meshes, S } = IA, $ = (id) => document.getElementById(id);
  const btn = $("btnRaid");
  if (btn) btn.onclick = () => {
    IA.unlockAudio();
    $("lobbyMsg").textContent = "";
    const p = IA.player(), rp = IA.raidProfile();
    p.lv = rp.lv; p.sp = rp.spent;   // 레이드에서만 서버가 반영 (PvP는 외형만)
    socket.emit("join_raid", p);
  };
  const tips = { slam: "내려찍기! 패링", sweep: "휩쓸기! 회피", charge: "돌진! 옆으로" };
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
    if (raidMode) IA.showBanner("Lv." + IA.raidProfile().lv + " 도전!", 1.2);
  });
  // ---- XP: 레이드에서 준 피해/패링/처치만큼 경험치 (PvP·훈련병 방에서는 미적용) ----
  const myId = () => IA.getMyId();
  socket.on("state", (s) => {
    for (const f of s.fighters) if (f.id.startsWith("BOSS_") && meshes[f.id]) meshes[f.id].root.scale.setScalar(1.9);
    if (s.phase !== "fight") clear();
  });
  function shape(e) {
    let g;
    if (e.pattern === "charge") { g = new THREE.PlaneGeometry(e.range * S, e.width * S); g.translate(e.range * S / 2, 0, 0); }
    else if (e.arc > 6) g = new THREE.CircleGeometry(e.range * S, 48);
    else g = new THREE.CircleGeometry(e.range * S, 32, -e.arc / 2, e.arc);
    const color = e.pattern === "slam" ? 0xfde047 : e.pattern === "sweep" ? 0x60a5fa : 0xef4444;
    const make = (opacity, y) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -e.angle;
      m.position.set(e.x * S, y, e.y * S);
      scene.add(m);
      return m;
    };
    return { geom: g, base: make(0.18, 0.05), fill: make(0.45, 0.07), start: performance.now(), ms: e.time * 1000, line: e.pattern === "charge" };
  }
  socket.on("fx", (e) => {
    if (e.type === "boss_tele") { teles.push(shape(e)); IA.showBanner(tips[e.pattern], e.time); }
    else if (e.type === "boss_msg") IA.showBanner(e.text, 1.4);
    else if (e.type === "boss_drop" && e.winnerId === myId()) {
      const isNew = IA.grantDrop ? IA.grantDrop(e.hero, e.cat, e.itemId, e.name) : false;
      IA.showBanner(isNew ? `🎁 희귀 드롭! ${e.name}` : `💎 중복 드롭! ${e.name} (+120G)`, 3.2);
    }
    else if (e.type === "ko") {
      if (raidMode && e.winnerId === myId()) IA.addRaidXP(80);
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
