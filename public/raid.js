// 보스 레이드 화면: 보스 크기, 공격 예고 장판, 안내 문구
(() => {
  const IA = window.IA, { socket, scene, meshes, S } = IA, $ = (id) => document.getElementById(id);
  $("btnRaid").onclick = () => { IA.unlockAudio(); $("lobbyMsg").textContent = ""; socket.emit("join_raid", IA.player()); };
  const tips = { slam: "내려찍기! 패링", sweep: "휩쓸기! 회피", charge: "돌진! 옆으로" };
  let teles = [];
  const drop = (t) => { scene.remove(t.base, t.fill); };
  const clear = () => { teles.forEach(drop); teles = []; };
  $("btnLeave").addEventListener("click", clear);
  socket.on("joined", clear);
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
    const make = (opacity, y) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.rotation.z = -e.angle; m.position.set(e.x * S, y, e.y * S); scene.add(m); return m; };
    return { base: make(0.18, 0.05), fill: make(0.45, 0.07), start: performance.now(), ms: e.time * 1000, line: e.pattern === "charge" };
  }
  socket.on("fx", (e) => {
    if (e.type === "boss_tele") { teles.push(shape(e)); IA.showBanner(tips[e.pattern], e.time); }
    else if (e.type === "boss_msg") IA.showBanner(e.text, 1.4);
    else if (e.type === "ko") clear();
  });
  function tick(now) {
    requestAnimationFrame(tick);
    teles = teles.filter((t) => { const p = Math.max(0.01, (now - t.start) / t.ms); if (p >= 1.15) { drop(t); return false; } const k = Math.min(1, p); t.fill.scale.set(k, t.line ? 1 : k, 1); return true; });
  }
  requestAnimationFrame(tick);
})();
