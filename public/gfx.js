// 그래픽 향상 (추가 전용): 타격 이펙트, 캐릭터·장비 장식, 경기장, 보스
// PR #5: 스타일별 슬래시 트레일 · 패링 충격 링/섬광(풀링) · 안개 깊이감 · 횃불 발광/불씨 ·
//        금속 대비 튜닝 · 보스 페이즈 2 색 전환(안개·발광·불씨·배경) — 전부 경량(후처리·그림자 없음)
(() => {
  const IA = window.IA;
  if (!IA || !IA.socket || !IA.scene || !window.THREE) return;
  const { socket, scene, meshes, S } = IA;
  const MOB = window.matchMedia("(pointer: coarse)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const R = 380 * S, ADD = THREE.AdditiveBlending;

  const canvasTex = (size, draw) => {
    const c = document.createElement("canvas"); c.width = c.height = size;
    draw(c.getContext("2d"), size);
    return new THREE.CanvasTexture(c);
  };
  const glowTex = canvasTex(64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const starTex = canvasTex(128, (g, n) => {
    const c = n / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.16, "rgba(255,255,255,.9)"); gr.addColorStop(.5, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(c, c); g.rotate(i * Math.PI / 4);
      const lg = g.createLinearGradient(-c, 0, c, 0);
      lg.addColorStop(0, "rgba(255,255,255,0)"); lg.addColorStop(.5, "rgba(255,255,255,.95)"); lg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = lg; const w = i % 2 ? 2.5 : 5; g.fillRect(-c, -w, c * 2, w * 2); g.restore();
    }
  });
  const glow = (color, size, opacity = 0.8) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: ADD, depthWrite: false }));
    s.scale.set(size, size, 1);
    return s;
  };
  const basic = (color, opacity = 1, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity >= 1, ...extra });
  const std = (color, metalness = 0.6, roughness = 0.4, emissive = 0) => new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive });
  const put = (parent, geom, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- 가짜 환경 반사맵(PMREM): 검·방패·갑옷 metalness가 실제로 번쩍임 ----------
  if (IA.renderer && THREE.PMREMGenerator) {
    try {
      const pmrem = new THREE.PMREMGenerator(IA.renderer);
      pmrem.compileEquirectangularShader();
      const envSrc = canvasTex(64, (g, n) => {
        const gr = g.createLinearGradient(0, 0, 0, n);
        gr.addColorStop(0, "#3b2438"); gr.addColorStop(0.4, "#7a3d20"); gr.addColorStop(0.58, "#e2894a");
        gr.addColorStop(0.64, "#f7c97e"); gr.addColorStop(0.72, "#8c5a33"); gr.addColorStop(1, "#241a12");
        g.fillStyle = gr; g.fillRect(0, 0, n, n);
        const s = g.createRadialGradient(n * 0.72, n * 0.3, 1, n * 0.72, n * 0.3, 15);
        s.addColorStop(0, "rgba(255,244,214,1)"); s.addColorStop(1, "rgba(255,244,214,0)");
        g.fillStyle = s; g.fillRect(0, 0, n, n);
      });
      envSrc.mapping = THREE.EquirectangularReflectionMapping;
      const envRT = pmrem.fromEquirectangular(envSrc);
      scene.environment = envRT.texture;
      envSrc.dispose(); pmrem.dispose();
    } catch (e) { /* PMREM 미지원 환경에서는 조명만으로 진행 */ }
  }

  // ---------- 그림자 없는 역광(림 라이트): 어두운 실루엣을 바닥에서 분리 + 페이즈2 색 전환 ----------
  const RIM_BASE = { color: new THREE.Color(0xffbf8a), intensity: 1.5 };
  const rimLight = new THREE.DirectionalLight(0xffbf8a, RIM_BASE.intensity);
  rimLight.position.set(-10, 14, -16); rimLight.castShadow = false;
  scene.add(rimLight);
  // PR #5 조명 밸런스: 환경광·주광을 살짝 낮추고 림라이트를 키워 실루엣·발광(횃불·트레일·패링)이 도드라지게
  try { scene.traverse((o) => { if (o.isHemisphereLight) o.intensity = 1.02; else if (o.isDirectionalLight && o !== rimLight) o.intensity = 1.6; }); } catch (e) {}

  // ---------- 안개(깊이감): 기본 FogExp2를 따뜻한 회갈색으로 튜닝, 페이즈2에서 잿빛/적홍으로 전환 ----------
  const FOG_BASE = new THREE.Color(0x2e1f1a), FOG_BASE_D = 0.014;
  if (scene.fog) { scene.fog.color.copy(FOG_BASE); scene.fog.density = FOG_BASE_D; }

  // ---------- 경기장 바닥: 석판 줄눈·문양 대비를 살린 텍스처 ----------
  const floorTex = canvasTex(1024, (g, n) => {
    const h = n / 2;
    const grd = g.createRadialGradient(h, h, h * 0.08, h, h, h);
    grd.addColorStop(0, "#5c4a3a"); grd.addColorStop(.55, "#3c2f25"); grd.addColorStop(1, "#1a1410");
    g.fillStyle = grd; g.fillRect(0, 0, n, n);
    // 석판 줄눈 (동심원 + 방사)
    g.strokeStyle = "rgba(6,4,3,.68)"; g.lineWidth = 7;
    for (const r of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 0.96]) { g.beginPath(); g.arc(h, h, h * r, 0, 6.283); g.stroke(); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; g.beginPath(); g.moveTo(h + Math.cos(a) * h * .14, h + Math.sin(a) * h * .14); g.lineTo(h + Math.cos(a) * h * .96, h + Math.sin(a) * h * .96); g.stroke(); }
    // 줄눈 윗면 하이라이트
    g.strokeStyle = "rgba(255,214,150,.17)"; g.lineWidth = 2.5;
    for (const r of [0.145, 0.285, 0.425, 0.565, 0.705, 0.845]) { g.beginPath(); g.arc(h, h + 6, h * r, 0, 6.283); g.stroke(); }
    // 투기장 문양
    const ring = (r, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(h, h, h * r, 0, 6.283); g.stroke(); };
    ring(.96, 22, "rgba(165,48,32,.86)"); ring(.915, 6, "rgba(250,205,95,.95)");
    ring(.36, 11, "rgba(165,48,32,.72)"); ring(.3, 4, "rgba(250,205,95,.8)");
    g.save(); g.translate(h, h);
    for (let i = 0; i < 16; i++) {
      g.rotate(6.283 / 16);
      g.fillStyle = i % 2 ? "rgba(140,40,28,.46)" : "rgba(246,198,88,.5)";
      g.beginPath(); g.moveTo(0, -h * .29); g.lineTo(h * .03, -h * .1); g.lineTo(-h * .03, -h * .1); g.fill();
    }
    g.restore();
    // 모래 알갱이(기존보다 적고 옅게 → 문양이 또렷)
    for (let i = 0; i < (MOB ? 700 : 1800); i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * h * .95;
      g.fillStyle = Math.random() < .5 ? "rgba(20,14,10,.22)" : "rgba(255,226,180,.12)";
      g.fillRect(h + Math.cos(a) * r, h + Math.sin(a) * r, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
  });
  if (IA.floorMesh && IA.floorMesh.material) {
    try { if (THREE.SRGBColorSpace) floorTex.colorSpace = THREE.SRGBColorSpace; } catch (e) {}
    IA.floorMesh.material.map = floorTex;
    IA.floorMesh.material.needsUpdate = true;
  }

  // ---------- 배경(기본 + 페이즈2 2종) ----------
  const makeBg = (stops) => {
    const t = canvasTex(256, (g, n) => {
      const gr = g.createLinearGradient(0, 0, 0, n);
      stops.forEach(([o, c]) => gr.addColorStop(o, c));
      g.fillStyle = gr; g.fillRect(0, 0, n, n);
    });
    try { if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; } catch (e) {}
    return t;
  };
  const BG_BASE = makeBg([[0, "#14102a"], [.42, "#3d1e3a"], [.66, "#7a3528"], [1, "#2a1c16"]]);
  const BG_P2 = {
    golem: makeBg([[0, "#14060e"], [.45, "#5c1018"], [.7, "#8a2a12"], [1, "#2e0f0c"]]),
    warden: makeBg([[0, "#160c1e"], [.45, "#6a2416"], [.7, "#9a421a"], [1, "#2c1610"]])
  };
  scene.background = BG_BASE;

  // 페이즈2 팔레트 (Color 객체로 고정 — 매 프레임 lerp에 그대로 사용)
  const P2 = {
    golem: { fog: new THREE.Color(0x4a1210), rim: new THREE.Color(0xff6a3a), rimI: 1.78, glow: new THREE.Color(0xff5a22), ember: new THREE.Color(0xff4a22), flame: new THREE.Color(0xff4a1c), hot: new THREE.Color(0xff3b1f), floor: [1, 0.64, 0.54], fogD: 0.019 },
    warden: { fog: new THREE.Color(0x4a1e12), rim: new THREE.Color(0xff8a4a), rimI: 1.82, glow: new THREE.Color(0xff7a2a), ember: new THREE.Color(0xff7a3a), flame: new THREE.Color(0xff7a24), hot: new THREE.Color(0xff5a1c), floor: [1, 0.72, 0.58], fogD: 0.019 }
  };
  const FLOOR_BASE = [0.94, 0.88, 0.82];
  if (IA.floorMesh && IA.floorMesh.material) { try { IA.floorMesh.material.color.setRGB(FLOOR_BASE[0], FLOOR_BASE[1], FLOOR_BASE[2]); } catch (e) {} }
  const ATMO = { phase: 0, target: 0, kind: "golem", bgP2: false };
  const setAtmoDom = () => { try { const gw = document.getElementById("gameWrap"); if (gw) gw.setAttribute("data-atmo", ATMO.target > 0 ? ATMO.kind : ""); } catch (e) {} };

  const flames = [], banners = [], braziers = [];
  const pole = std(0x2a1d14, 0.2, 0.8), trim = std(0xf0b84a, 0.9, 0.3);
  // ----- 외곽 기둥 8개 + 횃불 발광(깃발 기둥) -----
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283 + 0.31, x = Math.cos(a) * (R + 1.5), z = Math.sin(a) * (R + 1.5);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -a - Math.PI / 2; scene.add(g);
    const H = z > R * 0.4 ? 2.2 : 5.4;
    put(g, new THREE.CylinderGeometry(0.09, 0.12, H, 6), pole, 0, H / 2, 0);
    put(g, new THREE.BoxGeometry(1.6, 0.12, 0.12), trim, 0, H, 0);
    if (H > 3) {
      const flag = put(g, new THREE.PlaneGeometry(1.35, 2.3, 1, 1), basic(i % 2 ? 0x9f1d1d : 0x1e3a8a), 0, H - 1.22, 0.02);
      put(flag, new THREE.CircleGeometry(0.34, 4), basic(0xf0b84a), 0, 0.15, 0.02);
      banners.push(flag);
    }
    const f = glow(0xff9a2e, 1.7, 0.85); f.position.set(0, H + 0.45, 0); g.add(f); flames.push(f);
  }
  // ----- 외곽 대기둥 10개 + 기둥 꼭대기 화로(emissive 발광 + 글로우) -----
  const pillarMat = std(0x3a3029, 0.15, 0.85), bowlMat = new THREE.MeshStandardMaterial({ color: 0x1c120b, metalness: 0.5, roughness: 0.55, emissive: 0xff5a1e, emissiveIntensity: 0.9 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283 + 0.62, rad = R + 15.5, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    put(scene, new THREE.CylinderGeometry(1.15, 1.45, 15.5, 7), pillarMat, x, 7.75, z);
    put(scene, new THREE.BoxGeometry(3.2, 0.7, 3.2), pillarMat, x, 15.8, z);
    const bowl = put(scene, new THREE.CylinderGeometry(1.05, 0.6, 0.8, 8), bowlMat, x, 16.5, z);
    const gl = glow(0xff7a2a, 3.4, 0.72); gl.position.set(x, 17.2, z); scene.add(gl); braziers.push(gl);
  }
  // ----- 투기장 안쪽 화로 8개(game.js 횃불 위치)에 발광 글로우 추가 -----
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * 6.283 + 0.39, bx = Math.cos(a) * (R + 1.1), bz = Math.sin(a) * (R + 1.1);
    const gl = glow(0xffa040, 2.3, 0.7); gl.position.set(bx, 3.95, bz); scene.add(gl); braziers.push(gl);
  }

  // ---------- 부유 먼지 + 불씨(풀: 하나의 Points 버퍼를 매 프레임 갱신) ----------
  const dustN = MOB ? 50 : 160, dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * R * 2; dustPos[i * 3 + 1] = Math.random() * 7; dustPos[i * 3 + 2] = (Math.random() - 0.5) * R * 2;
  }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ map: glowTex, color: 0xffd9a0, size: 0.22, transparent: true, opacity: 0.55, blending: ADD, depthWrite: false });
  scene.add(new THREE.Points(dustGeo, dustMat));

  const emberN = MOB ? 34 : 96, emberPos = new Float32Array(emberN * 3), emberSeed = new Float32Array(emberN * 3);
  for (let i = 0; i < emberN; i++) {
    emberSeed[i * 3] = Math.random() * 6.283; emberSeed[i * 3 + 1] = 0.35 + Math.random() * 0.85; emberSeed[i * 3 + 2] = Math.random();
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * R * 0.98;
    emberPos[i * 3] = Math.cos(a) * r; emberPos[i * 3 + 1] = Math.random() * 6.2; emberPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const emberGeo = new THREE.BufferGeometry(); emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({ map: glowTex, color: 0xff8a3c, size: MOB ? 0.2 : 0.17, transparent: true, opacity: 0.9, blending: ADD, depthWrite: false });
  const embers = new THREE.Points(emberGeo, emberMat); embers.frustumCulled = false; scene.add(embers);

  // ---------- 캐릭터·장비 ----------
  function decorate(m) {
    const bladeGlow = [];
    // 무기: 손에 든 부분에서 가장 긴 조각(날)을 찾아 빛을 두른다
    let blade = null, len = 0;
    m.swordPivot.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      const v = new THREE.Vector3(); o.geometry.boundingBox.getSize(v);
      const l = Math.max(v.x, v.y, v.z);
      if (l > len) { len = l; blade = o; }
    });
    // PR #5 재질 튜닝: 갑옷 금속감(metalness↑ roughness↓), 날 emissive 강조 → 금속 하이라이트가 또렷
    try {
      if (m.steel && m.steel.isMeshStandardMaterial) {
        m.steel.metalness = Math.min(1, (m.steel.metalness || 0.5) + 0.08);
        m.steel.roughness = Math.max(0.08, (m.steel.roughness || 0.45) - 0.07);
      }
      if (blade && blade.material && blade.material.emissive) {
        blade.material.emissiveIntensity = 1.55;
        if (blade.material.roughness != null) blade.material.roughness = 0.1;
        if (blade.material.metalness != null) blade.material.metalness = 1.0;
      }
    } catch (e) {}
    if (blade) {
      const em = blade.material.emissive, base = blade.material.color;
      const col = em && em.getHex() > 0x222222 ? base.clone().lerp(em, 0.4) : base;
      const c = new THREE.Vector3(); blade.geometry.boundingBox.getCenter(c);
      const size = new THREE.Vector3(); blade.geometry.boundingBox.getSize(size);
      const axis = size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
      for (let i = 0; i < 4; i++) {
        const s = glow(col, 0.55, 0.32);
        s.position.copy(c); s.position[axis] += (i / 3 - 0.5) * len * 0.85;
        blade.add(s); bladeGlow.push(s);
      }
    }
    const metal = std(0xd8dee9, 0.9, 0.25), gold = std(0xf2c14e, 0.95, 0.25);
    const team = m.ring.material.color.clone();
    put(m.body, new THREE.OctahedronGeometry(0.15), basic(team), 0, 1.66, 0.42);
    put(m.body, new THREE.TorusGeometry(0.22, 0.035, 6, 16), gold, 0, 1.66, 0.4);
    for (const sx of [-1, 1]) {
      const p = put(m.body, new THREE.SphereGeometry(0.26, 10, 6, 0, 6.283, 0, Math.PI / 2), metal, sx * 0.64, 1.96, 0);
      p.rotation.z = -sx * 0.35;
      put(p, new THREE.TorusGeometry(0.26, 0.035, 6, 16), gold).rotation.x = Math.PI / 2;
    }
    for (const leg of [m.legL, m.legR]) put(leg, new THREE.OctahedronGeometry(0.15), metal, 0, -0.42, 0.18);
    const aura = glow(team, 3.2, 0.18); aura.position.y = 1.3; m.root.add(aura);
    m.gfx = { bladeGlow, aura };
  }
  IA.gfxDecorate = decorate; // 상점 3D 미리보기에서도 같은 장식을 쓴다

  // ---------- 보스 장식: 강철 거수(golem) / 잿빛 파수꾼 · 철갑 거병(warden) ----------
  function decorateBoss(m) {
    const kind = m.bossKind || "golem";
    if (kind === "warden") {
      const iron = std(0x2b3038, 0.9, 0.32), ash = std(0x8a97a9, 0.92, 0.28), emberM = basic(0xff8a3c), emberHot = basic(0xffc07a);
      // 투구 크레스트(잿빛 날 + 잿불 끝)
      const crest = put(m.body, new THREE.BoxGeometry(0.14, 1.1, 0.5), ash, 0, 3.12, -0.06); crest.rotation.x = -0.14;
      const crestTip = put(m.body, new THREE.ConeGeometry(0.17, 0.72, 6), emberM, 0, 3.56, -0.24); crestTip.rotation.x = -0.38;
      // 양어깨 철갑 가시 + 잿불 눈
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const s = put(m.body, new THREE.ConeGeometry(0.12, 0.66 - k * 0.14, 6), iron, sx * (0.9 + k * 0.15), 2.44 - k * 0.07, -0.06 + k * 0.12);
          s.rotation.z = -sx * (0.5 + k * 0.35);
        }
        const eye = glow(0xff9a4a, 0.52, 1); eye.position.set(sx * 0.15, 2.39, 0.47); m.body.add(eye);
      }
      // 등 뒤 잿빛 창살
      for (let k = 0; k < 3; k++) { const p = put(m.body, new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), iron, (k - 1) * 0.36, 2.55, -0.55); p.rotation.x = 0.22; }
      // 가슴 잿불 코어
      const core = put(m.body, new THREE.OctahedronGeometry(0.26), emberM, 0, 1.62, 0.5);
      const coreGlow = glow(0xff8a3c, 1.9, 0.78); coreGlow.position.set(0, 1.62, 0.66); m.body.add(coreGlow);
      put(m.body, new THREE.ConeGeometry(0.12, 0.5, 6), emberHot, 0.3, 1.98, 0.42).rotation.z = -0.4;
      // 바닥 룬 링 (잿불 주황 + 잿빛 청록)
      const rune = put(m.root, new THREE.RingGeometry(1.5, 1.66, 40, 1), basic(0xff8a3c, 0.62, { blending: ADD }), 0, 0.045, 0); rune.rotation.x = -Math.PI / 2;
      const rune2 = put(m.root, new THREE.RingGeometry(1.72, 1.82, 6, 1), basic(0x9ad7ff, 0.55, { blending: ADD }), 0, 0.05, 0); rune2.rotation.x = -Math.PI / 2;
      m.gfx.boss = { core, coreGlow, rune, rune2, kind, baseCore: new THREE.Color(0xff8a3c), baseRune: new THREE.Color(0xff8a3c), baseRune2: new THREE.Color(0x9ad7ff) };
      return;
    }
    const horn = std(0x1c1410, 0.5, 0.45), iron = std(0x2b2f36, 0.9, 0.35);
    const lava = basic(0xff5a1f);
    for (const sx of [-1, 1]) {
      const h1 = put(m.body, new THREE.ConeGeometry(0.17, 0.95, 8), horn, sx * 0.55, 2.78, 0); h1.rotation.z = -sx * 0.75;
      const h2 = put(m.body, new THREE.ConeGeometry(0.09, 0.6, 8), horn, sx * 0.92, 3.12, 0); h2.rotation.z = -sx * 0.15;
      for (let k = 0; k < 3; k++) {
        const s = put(m.body, new THREE.ConeGeometry(0.1, 0.55 - k * 0.08, 6), iron, sx * (0.72 + k * 0.13), 2.32 - k * 0.08, -0.12 + k * 0.1);
        s.rotation.z = -sx * (0.35 + k * 0.3);
      }
      const eye = glow(0xff3b1f, 0.42, 1); eye.position.set(sx * 0.15, 2.4, 0.47); m.body.add(eye);
    }
    for (let k = 0; k < 4; k++) put(m.body, new THREE.ConeGeometry(0.12, 0.6, 6), iron, 0, 2.05 - k * 0.3, -0.52).rotation.x = -1.9;
    const core = put(m.body, new THREE.OctahedronGeometry(0.24), lava, 0, 1.5, 0.48);
    const coreGlow = glow(0xff6a2a, 1.6, 0.75); coreGlow.position.set(0, 1.5, 0.62); m.body.add(coreGlow);
    const rune = put(m.root, new THREE.RingGeometry(1.5, 1.66, 40, 1), basic(0xff5a1f, 0.6, { blending: ADD }), 0, 0.045, 0); rune.rotation.x = -Math.PI / 2;
    const rune2 = put(m.root, new THREE.RingGeometry(1.72, 1.8, 6, 1), basic(0xffa13d, 0.6, { blending: ADD }), 0, 0.05, 0); rune2.rotation.x = -Math.PI / 2;
    m.gfx.boss = { core, coreGlow, rune, rune2, kind: "golem", baseCore: new THREE.Color(0xff5a1f), baseRune: new THREE.Color(0xff5a1f), baseRune2: new THREE.Color(0xffa13d) };
  }

  // ================= 풀링 이펙트 시스템 (생성/삭제 없는 재사용) =================
  const FXCOL = new Map();
  const basicAdd = (color) => { // 색상별 공유 소재(불투명)
    let m = FXCOL.get(color);
    if (!m) { m = new THREE.MeshBasicMaterial({ color, blending: ADD, depthWrite: false, transparent: true, opacity: 1, side: THREE.DoubleSide }); FXCOL.set(color, m); }
    return m;
  };

  // --- 파티클(스파크) 풀 ---
  const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.34);
  const sparkFree = [], sparks = [];
  const SPARK_MAX = MOB ? 70 : 160;
  function sparksAt(x, z, color, n, power, y0) {
    n = Math.min(MOB ? Math.ceil(n / 2) : n, SPARK_MAX);
    const mat = basicAdd(color); const y = y0 != null ? y0 : 1.5;
    for (let i = 0; i < n; i++) {
      let o = sparkFree.pop();
      if (!o) { if (sparks.length >= SPARK_MAX) break; o = { m: new THREE.Mesh(sparkGeo, mat), vx: 0, vy: 0, vz: 0, life: 0, max: 1 }; scene.add(o.m); }
      o.m.material = mat;
      o.m.visible = true; o.m.position.set(x, y, z);
      const a = Math.random() * 6.283, sp = power * (0.4 + Math.random() * 0.8);
      o.vx = Math.cos(a) * sp; o.vy = 2 + Math.random() * power * 0.7; o.vz = Math.sin(a) * sp;
      o.max = o.life = 0.3 + Math.random() * 0.25;
      o.m.scale.setScalar(1);
      sparks.push(o);
    }
  }
  // --- 충격 링 풀 (단위 링: 바깥반지름 1, 스케일로 확장) ---
  const ringGeo = new THREE.RingGeometry(0.8, 1.0, 36);
  const ringGeoThin = new THREE.RingGeometry(0.9, 1.0, 40);
  const ringPool = [];
  const RING_MAX = MOB ? 10 : 18;
  function ringAt(x, z, color, maxR, dur, opts) {
    opts = opts || {};
    let o = ringPool.find((r) => !r.a);
    if (!o) { if (ringPool.length >= RING_MAX) return; o = { m: new THREE.Mesh(opts.thin ? ringGeoThin : ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: ADD, depthWrite: false, side: THREE.DoubleSide })), a: false, t: 0, d: 1, delay: 0, r0: 0.3, r1: 4, op: 1, kind: "flat" }; scene.add(o.m); ringPool.push(o); }
    o.m.geometry = opts.thin ? ringGeoThin : ringGeo;
    o.m.material.color.setHex(color);
    o.a = true; o.t = 0; o.dur = dur; o.delay = opts.delay || 0; o.r0 = opts.r0 != null ? opts.r0 : 0.3; o.r1 = maxR; o.op = opts.op != null ? opts.op : 1;
    o.m.position.set(x, opts.y != null ? opts.y : 0.09, z);
    if (opts.tilt != null) o.m.rotation.set(opts.tilt, 0, 0); else o.m.rotation.set(-Math.PI / 2, 0, 0);
    o.m.visible = false;
  }
  // --- 글로우 플래시 / 별섬광 스프라이트 풀 ---
  const flashPool = [];
  function spriteAt(x, z, color, s0, s1, dur, y, star, delay) {
    let o = flashPool.find((r) => !r.a);
    if (!o) { if (flashPool.length >= 14) return; o = { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 1, blending: ADD, depthWrite: false })), a: false, t: 0, d: 1, delay: 0, s0: 1, s1: 2, op: 1, star: false }; scene.add(o.s); flashPool.push(o); }
    o.s.material.map = star ? starTex : glowTex;
    o.s.material.color.setHex(color); o.s.material.needsUpdate = true;
    o.s.visible = false; o.a = true; o.t = 0; o.delay = delay || 0; o.d = dur; o.s0 = s0; o.s1 = s1; o.op = 1; o.star = !!star;
    o.s.position.set(x, y != null ? y : 1.45, z);
  }
  // --- 무기 궤적(슬래시 트레일) 풀: 스타일별 지오메트리 캐시 ---
  const trailGeoCache = new Map();
  const TRAIL_STYLE = {
    knight: { inner: 0.56, color: 0xffc24a, colorH: 0xff9426, durL: 0.28, durH: 0.38 },
    ninja: { inner: 0.82, color: 0x7fe9ff, colorH: 0xb8f5ff, durL: 0.22, durH: 0.3 },
    guardian: { inner: 0.44, color: 0xffa94d, colorH: 0xff7a2e, durL: 0.32, durH: 0.44 }
  };
  function trailGeom(style, heavy, arc) {
    const st = TRAIL_STYLE[style] || TRAIL_STYLE.knight;
    const key = style + "|" + (heavy ? "H" : "L") + "|" + arc.toFixed(2);
    let g = trailGeoCache.get(key);
    if (!g) {
      const inner = Math.max(0.2, st.inner - (heavy ? 0.09 : 0));
      g = new THREE.RingGeometry(inner, 1.0, 24, 1, -arc / 2, arc);
      trailGeoCache.set(key, g);
    }
    return g;
  }
  const trailPool = [];
  const TRAIL_MAX = MOB ? 5 : 9;
  function trailAt(x, z, angle, range, arc, kind, style, combo, lane) {
    const heavy = kind === "heavy", st = TRAIL_STYLE[style] || TRAIL_STYLE.knight;
    let o = trailPool.find((r) => !r.a);
    if (!o) {
      if (trailPool.length >= TRAIL_MAX) return;
      o = { m: new THREE.Mesh(trailGeom(style, heavy, arc), new THREE.MeshBasicMaterial({ color: st.color, transparent: true, opacity: 0, blending: ADD, depthWrite: false, side: THREE.DoubleSide })), a: false, t: 0, d: 1, delay: 0, sweep: 0.3, sc: 1, ang: 0, peak: 0.9 };
      o.m.visible = false; scene.add(o.m); trailPool.push(o);
    }
    o.m.geometry = trailGeom(style, heavy, arc);
    o.m.material.color.setHex(heavy ? st.colorH : st.color);
    o.a = true; o.t = 0; o.delay = lane || 0;
    o.d = heavy ? st.durH : st.durL;
    o.sweep = Math.max(0.1, arc * 0.2) * (style === "ninja" ? 1.5 : 1);
    o.sc = range * S * (heavy ? 1.04 : 1.0) * (style === "guardian" ? 1.02 : 1.0);
    o.ang = angle + (style === "ninja" ? (lane ? 0.2 : -0.2) : 0); // 쌍도는 두 자루가 엇갈려 나간다
    o.peak = heavy ? 0.72 : 0.6;
    o.m.position.set(x, 1.32, z);
    o.m.visible = false;
  }
  function clearFx() {
    for (const o of sparks) { o.life = 0; o.m.visible = false; }
    for (const o of ringPool) { o.a = false; o.m.visible = false; }
    for (const o of flashPool) { o.a = false; o.s.visible = false; }
    for (const o of trailPool) { o.a = false; o.m.visible = false; }
  }

  const at = (e) => {
    if (typeof e.x === "number") return [e.x * S, e.y * S];
    const m = meshes[e.id] || meshes[e.defId] || meshes[e.targetId];
    return m ? [m.x, m.z] : null;
  };
  const styleOf = (id) => {
    const m = meshes[id];
    if (m && m.gearSig) { const h = m.gearSig.split("|")[0]; if (h === "ninja" || h === "guardian" || h === "knight") return h; }
    return "knight";
  };

  socket.on("fx", (e) => {
    if (e.type === "round_start" || e.type === "fight") { clearFx(); if (e.type === "round_start") { ATMO.target = 0; ATMO.kind = ATMO.kind || "golem"; setAtmoDom(); } return; }
    const p = at(e);
    if (!p) return;
    const [x, z] = p;
    if (e.type === "swing") {
      // 무기 궤적: 스타일별 리본(대검=굵은 초승달 · 쌍도=얇은 이중 아크 · 방패도끼=광폭)
      const style = styleOf(e.id);
      const arc = Math.min(3.1, (e.arc || 1.9) + 0.16);
      const range = (e.range || 78);
      trailAt(x, z, e.angle || 0, range, arc, e.kind, style, e.combo || 0, 0);
      if (style === "ninja") trailAt(x, z, e.angle || 0, range * 0.94, arc, e.kind, style, e.combo || 0, 0.05);
      if (e.kind === "heavy") { spriteAt(x + Math.cos(e.angle || 0) * range * S * 0.55, z + Math.sin(e.angle || 0) * range * S * 0.55, style === "ninja" ? 0x9ff3ff : 0xffd9a0, 1.2, 2.4, 0.22, 1.3); }
    }
    else if (e.type === "hit") { spriteAt(x, z, 0xfff1b8, 1.6, 2.8, 0.2); sparksAt(x, z, 0xffd166, 12, 7); ringAt(x, z, 0xffe2a0, 2.4, 0.22, { thin: true }); }
    else if (e.type === "heavy_hit") { spriteAt(x, z, 0xff9a6b, 2.6, 4.4, 0.24); sparksAt(x, z, 0xff6b3d, 24, 10); ringAt(x, z, 0xff7a4a, 4.2, 0.34); ringAt(x, z, 0xffd7a0, 2.8, 0.24, { thin: true, delay: 0.03 }); }
    // ---------- 완벽 패링: 선명한 확장 충격 링 + 금속 섬광 플래시(별) ----------
    else if (e.type === "parry") {
      ringAt(x, z, 0xaef2ff, 6.4, 0.46, { thin: true, op: 1 });
      ringAt(x, z, 0xffe9a8, 4.8, 0.55, { delay: 0.04 });
      ringAt(x, z, 0x8fe6ff, 3.4, 0.36, { delay: 0.08, thin: true });
      ringAt(x, z, 0xd9fbff, 3.4, 0.4, { y: 1.42, tilt: -0.95 });
      ringAt(x, z, 0xffffff, 2.2, 0.3, { y: 0.12, thin: true, delay: 0.02 });
      spriteAt(x, z, 0xffffff, 0.9, 2.4, 0.16, 1.45);
      spriteAt(x, z, 0xd9fbff, 2.8, 7.2, 0.34, 1.45, true);
      spriteAt(x, z, 0xffe9a8, 1.6, 4.2, 0.38, 1.45, true, 0.04);
      sparksAt(x, z, 0xbdf3ff, 30, 11.5, 1.4);
      sparksAt(x, z, 0xffe9a8, 14, 8.5, 1.5);
      if (IA.addShake) IA.addShake(0.42);
    }
    else if (e.type === "evade") { spriteAt(x, z, 0x60a5fa, 1.2, 2.0, 0.2); }
    else if (e.type === "ko") { spriteAt(x, z, 0xffffff, 3.0, 6.5, 0.3); sparksAt(x, z, 0xffe08a, 40, 13); ringAt(x, z, 0xffd166, 8.5, 0.6); ringAt(x, z, 0xffffff, 5.2, 0.4, { thin: true, delay: 0.04 }); }
    // ---------- 보스 페이즈 2 전환: 잿빛/적홍 색 전환 + 충격파 ----------
    else if (e.type === "boss_phase") {
      ATMO.kind = e.bossKind || "golem"; ATMO.target = 1; setAtmoDom();
      ringAt(x, z, e.bossKind === "warden" ? 0xff9a4a : 0xff5a2a, 9.5, 0.75);
      ringAt(x, z, 0xffe1b0, 6.2, 0.55, { thin: true, delay: 0.06 });
      spriteAt(x, z, e.bossKind === "warden" ? 0xffb07a : 0xff7a4a, 3.5, 9, 0.55, 1.6, true);
      sparksAt(x, z, 0xff8a4a, 34, 12, 1.4);
      for (const id in meshes) if (id.startsWith("BOSS_") && meshes[id].gfx && meshes[id].gfx.boss) meshes[id].gfx.boss.phase = 2;
      if (IA.addShake) IA.addShake(0.55);
    }
  });
  socket.on("joined", () => { ATMO.target = 0; ATMO.phase = 0; setAtmoDom(); scene.fog.color.copy(FOG_BASE); scene.fog.density = FOG_BASE_D; rimLight.color.copy(RIM_BASE.color); rimLight.intensity = RIM_BASE.intensity; emberMat.color.setHex(0xff8a3c); scene.background = BG_BASE; ATMO.bgP2 = false; if (IA.floorMesh && IA.floorMesh.material) IA.floorMesh.material.color.setRGB(FLOOR_BASE[0], FLOOR_BASE[1], FLOOR_BASE[2]); });

  let last = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000), t = now * 0.001;
    last = now;

    // ---- 페이즈 2 대기 전환(안개·림라이트·불씨·배경) ----
    if (Math.abs(ATMO.phase - ATMO.target) > 0.001) {
      ATMO.phase += (ATMO.target - ATMO.phase) * Math.min(1, dt * 2.2);
      if (Math.abs(ATMO.phase - ATMO.target) < 0.004) ATMO.phase = ATMO.target;
      const k = Math.min(1, Math.max(0, ATMO.phase)), pal = P2[ATMO.kind] || P2.golem, palG = P2.golem;
      const ca = [new THREE.Color(0x2e1f1a), new THREE.Color(0xffbf8a), new THREE.Color(0xff8a3c), new THREE.Color(0xff9a2e), new THREE.Color(0xffa040)];
      const cb = [pal.fog, pal.rim, pal.ember, pal.flame, pal.glow];
      scene.fog.color.copy(ca[0]).lerp(cb[0], k);
      scene.fog.density = lerp(FOG_BASE_D, pal.fogD, k);
      rimLight.color.copy(ca[1]).lerp(cb[1], k);
      rimLight.intensity = lerp(RIM_BASE.intensity, pal.rimI, k);
      emberMat.color.copy(ca[2]).lerp(cb[2], k);
      for (let i = 0; i < flames.length; i++) flames[i].material.color.copy(ca[3]).lerp(cb[3], k);
      for (let i = 0; i < braziers.length; i++) braziers[i].material.color.copy(ca[4]).lerp(cb[4], k);
      if (IA.floorMesh && IA.floorMesh.material) {
        const fc = IA.floorMesh.material.color;
        fc.setRGB(lerp(FLOOR_BASE[0], pal.floor[0] * FLOOR_BASE[0], k), lerp(FLOOR_BASE[1], pal.floor[1] * FLOOR_BASE[1], k), lerp(FLOOR_BASE[2], pal.floor[2] * FLOOR_BASE[2], k));
      }
      if (k >= 0.5 && !ATMO.bgP2) { scene.background = BG_P2[ATMO.kind] || BG_P2.golem; ATMO.bgP2 = true; }
      else if (k < 0.45 && ATMO.bgP2) { scene.background = BG_BASE; ATMO.bgP2 = false; }
      // 보스 발광 색도 함께 데운다
      const hotC = (P2[ATMO.kind] || palG).hot;
      for (const id in meshes) {
        const b = meshes[id].gfx && meshes[id].gfx.boss;
        if (!b) continue;
        if (b.core && b.baseCore) b.core.material.color.copy(b.baseCore).lerp(hotC, k);
        if (b.rune && b.baseRune) b.rune.material.color.copy(b.baseRune).lerp(hotC, k);
      }
    }
    const phaseK = ATMO.phase;

    // ---- 캐릭터/보스 장식 + 발광 애니메이션 ----
    for (const id in meshes) {
      const m = meshes[id];
      if (!m.gfx) { decorate(m); if (id.startsWith("BOSS_")) decorateBoss(m); }
      const hot = m.swingT > 0;
      for (const s of m.gfx.bladeGlow) { s.material.opacity = hot ? 0.88 : 0.3; s.scale.setScalar(hot ? 0.95 : 0.55); }
      const b = m.gfx.boss;
      if (b) {
        const sp = 4 + phaseK * 5;
        const pulse = 0.5 + Math.sin(t * sp) * 0.5;
        b.core.rotation.y = t * (2 + phaseK * 3); b.coreGlow.material.opacity = 0.45 + pulse * 0.45 + phaseK * 0.1;
        b.rune.material.opacity = 0.28 + pulse * 0.4 + phaseK * 0.2; b.rune2.rotation.z = t * (0.9 + phaseK * 1.6);
        b.coreGlow.scale.setScalar((b.kind === "warden" ? 1.9 : 1.6) * (1 + pulse * 0.12 + phaseK * 0.18));
      }
    }

    // ---- 파티클: 스파크 ----
    for (let i = sparks.length - 1; i >= 0; i--) {
      const o = sparks[i]; o.life -= dt;
      if (o.life <= 0) { o.m.visible = false; sparks.splice(i, 1); sparkFree.push(o); continue; }
      o.vy -= 22 * dt; o.m.position.x += o.vx * dt; o.m.position.y = Math.max(0.1, o.m.position.y + o.vy * dt); o.m.position.z += o.vz * dt;
      o.m.lookAt(o.m.position.x + o.vx, o.m.position.y + o.vy, o.m.position.z + o.vz);
      o.m.material.opacity = Math.max(0.05, o.life / o.max);
    }
    // ---- 충격 링 ----
    for (let i = 0; i < ringPool.length; i++) {
      const o = ringPool[i]; if (!o.a) continue;
      if (o.delay > 0) { o.delay -= dt; if (o.delay > 0) continue; o.m.visible = true; }
      o.t += dt; const k = o.t / o.dur;
      if (k >= 1) { o.a = false; o.m.visible = false; continue; }
      o.m.visible = true;
      const s = o.r0 + (o.r1 - o.r0) * (1 - Math.pow(1 - k, 2.2));
      o.m.scale.set(s, s, 1); o.m.material.opacity = o.op * Math.pow(1 - k, 1.5);
    }
    // ---- 섬광/별 ----
    for (let i = 0; i < flashPool.length; i++) {
      const o = flashPool[i]; if (!o.a) continue;
      if (o.delay > 0) { o.delay -= dt; if (o.delay > 0) continue; o.s.visible = true; }
      o.t += dt; const k = o.t / o.d;
      if (k >= 1) { o.a = false; o.s.visible = false; continue; }
      o.s.visible = true;
      if (o.star) { const rot = o.t * 3.2; o.s.material.rotation = rot; o.s.scale.setScalar(o.s0 + (o.s1 - o.s0) * Math.sqrt(k) * (1 - k * 0.3)); o.s.material.opacity = Math.pow(1 - k, 1.4); }
      else { o.s.scale.setScalar(o.s0 + (o.s1 - o.s0) * k); o.s.material.opacity = 0.85 * Math.pow(1 - k, 1.5); }
    }
    // ---- 무기 궤적(슬래시 트레일) ----
    for (let i = 0; i < trailPool.length; i++) {
      const o = trailPool[i]; if (!o.a) continue;
      if (o.delay > 0) { o.delay -= dt; if (o.delay > 0) continue; o.m.visible = true; }
      o.t += dt; const k = o.t / o.d;
      if (k >= 1) { o.a = false; o.m.visible = false; continue; }
      o.m.visible = true;
      const sweep = (k * 1.25 - 1) * o.sweep; // 지나가며 한 번 훑고
      o.m.rotation.set(-Math.PI / 2, 0, -o.ang + sweep);
      const sc = o.sc * (0.97 + k * 0.07);
      o.m.scale.set(sc, sc, 1);
      o.m.material.opacity = o.peak * (k < 0.22 ? k / 0.22 : Math.pow(1 - (k - 0.22) / 0.78, 1.5));
    }

    // ---- 횃불·화로 발광 점멸 + 깃발 ----
    const fl = 1 + Math.sin(t * 11) * 0.14;
    for (let i = 0; i < flames.length; i++) { flames[i].scale.setScalar((1.6 + Math.sin(t * 11 + i * 2) * 0.22) * (1 + phaseK * 0.15)); flames[i].material.opacity = 0.72 + Math.sin(t * 13 + i * 1.7) * 0.12; }
    for (let i = 0; i < braziers.length; i++) {
      const s = 1 + Math.sin(t * (7 + (i % 4)) + i * 1.9) * 0.1 + Math.sin(t * 17 + i) * 0.04;
      braziers[i].scale.setScalar((i < 10 ? 3.4 : 2.3) * s * (1 + phaseK * 0.2));
      braziers[i].material.opacity = (i < 10 ? 0.66 : 0.62) + Math.sin(t * 9 + i * 1.3) * 0.1 + phaseK * 0.12;
    }
    for (let i = 0; i < banners.length; i++) banners[i].rotation.x = Math.sin(t * 1.6 + i) * 0.09;

    // ---- 먼지 & 불씨 ----
    const d = dustGeo.attributes.position;
    for (let i = 0; i < dustN; i++) { let y = d.getY(i) + dt * 0.25; if (y > 7) y = 0; d.setY(i, y); }
    d.needsUpdate = true;
    const ep = emberGeo.attributes.position;
    const rise = 1 + phaseK * 0.9;
    for (let i = 0; i < emberN; i++) {
      const ph = emberSeed[i * 3], sp = emberSeed[i * 3 + 1], rnd = emberSeed[i * 3 + 2];
      let y = ep.getY(i) + dt * (0.55 + sp * 0.8) * rise;
      if (y > 6.6) { y = 0.25; const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * R * 0.98; ep.setX(i, Math.cos(a) * r); ep.setZ(i, Math.sin(a) * r); }
      ep.setX(i, ep.getX(i) + Math.sin(t * (1.1 + rnd) + ph) * dt * 0.5 * rise);
      ep.setZ(i, ep.getZ(i) + Math.cos(t * (0.9 + rnd) + ph * 1.3) * dt * 0.5 * rise);
      ep.setY(i, y);
    }
    ep.needsUpdate = true;
    emberMat.size = (MOB ? 0.2 : 0.17) * (1 + Math.sin(t * 5) * 0.08 + phaseK * 0.25);
    dustMat.opacity = 0.5 + Math.sin(t * 0.7) * 0.06;
  }
  requestAnimationFrame(tick);

  IA.trailsOn = true; // game.js의 단순 링 슬래시 대신 스타일별 트레일을 사용
  IA.gfxInfo = () => ({ phase: ATMO.phase, target: ATMO.target, kind: ATMO.kind, fog: scene.fog.color.getHex(), fogD: scene.fog.density, rim: rimLight.color.getHex(), rimI: rimLight.intensity, bgP2: ATMO.bgP2, trails: trailPool.filter((o) => o.a).length, trailPool: trailPool.length, ringPool: ringPool.length, sparkPool: sparks.length, emberN, ember: emberMat.color.getHex() });
})();
