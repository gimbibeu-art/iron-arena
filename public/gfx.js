// 그래픽 향상 (추가 전용): 타격 이펙트, 캐릭터·장비 장식, 경기장, 보스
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
  const glow = (color, size, opacity = 0.8) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: ADD, depthWrite: false }));
    s.scale.set(size, size, 1);
    return s;
  };
  const basic = (color, opacity = 1, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity >= 1, ...extra });
  const std = (color, metalness = 0.6, roughness = 0.4, emissive = 0) => new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive });
  const put = (parent, geom, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); parent.add(m); return m; };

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

  // ---------- 그림자 없는 역광(림 라이트): 어두운 실루엣을 바닥에서 분리 ----------
  const rimLight = new THREE.DirectionalLight(0xffb37a, 1.15);
  rimLight.position.set(-10, 14, -16); rimLight.castShadow = false;
  scene.add(rimLight);

  // ---------- 경기장 ----------
  const floorTex = canvasTex(1024, (g, n) => {
    const h = n / 2;
    for (let i = 0; i < (MOB ? 2500 : 5000); i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * h * 0.98;
      g.fillStyle = Math.random() < 0.5 ? "rgba(90,60,30,.20)" : "rgba(255,240,205,.20)";
      g.fillRect(h + Math.cos(a) * r, h + Math.sin(a) * r, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
    const ring = (r, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(h, h, r, 0, 6.283); g.stroke(); };
    ring(h * 0.96, 16, "rgba(110,35,25,.75)"); ring(h * 0.92, 4, "rgba(240,190,80,.8)");
    ring(h * 0.34, 8, "rgba(110,35,25,.55)"); ring(h * 0.28, 3, "rgba(240,190,80,.6)");
    g.save(); g.translate(h, h);
    for (let i = 0; i < 16; i++) {
      g.rotate(6.283 / 16);
      g.fillStyle = i % 2 ? "rgba(110,35,25,.35)" : "rgba(240,190,80,.35)";
      g.beginPath(); g.moveTo(0, -h * 0.27); g.lineTo(h * 0.025, -h * 0.1); g.lineTo(-h * 0.025, -h * 0.1); g.fill();
    }
    g.restore();
  });
  // 바닥 중복 정리: game.js 원본 바닥 실린더에 고해상도 텍스처를 입히고 덧대기 원판은 만들지 않는다
  if (IA.floorMesh && IA.floorMesh.material) {
    IA.floorMesh.material.map = floorTex;
    IA.floorMesh.material.needsUpdate = true;
  }

  scene.background = canvasTex(256, (g, n) => {
    const gr = g.createLinearGradient(0, 0, 0, n);
    gr.addColorStop(0, "#1a1030"); gr.addColorStop(0.55, "#5a2a2a"); gr.addColorStop(1, "#282019");
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
  });

  const flames = [], banners = [];
  const pole = std(0x2a1d14, 0.2, 0.8), trim = std(0xf0b84a, 0.9, 0.3);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 6.283 + 0.31, x = Math.cos(a) * (R + 1.5), z = Math.sin(a) * (R + 1.5);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -a - Math.PI / 2; scene.add(g);
    // 카메라 앞쪽(+z) 깃발은 낮게 둔다: 시야를 가리지 않게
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

  const dustN = MOB ? 50 : 160, dustPos = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * R * 2; dustPos[i * 3 + 1] = Math.random() * 7; dustPos[i * 3 + 2] = (Math.random() - 0.5) * R * 2;
  }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: glowTex, color: 0xffd9a0, size: 0.22, transparent: true, opacity: 0.55, blending: ADD, depthWrite: false })));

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
    const aura = glow(team, 3.2, 0.16); aura.position.y = 1.3; m.root.add(aura);
    m.gfx = { bladeGlow };
  }
  IA.gfxDecorate = decorate; // 상점 3D 미리보기에서도 같은 장식을 쓴다

  // ---------- 보스 ----------
  function decorateBoss(m) {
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
    m.gfx.boss = { core, coreGlow, rune, rune2 };
  }

  // ---------- 타격 이펙트 ----------
  const live = [];
  const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.34);
  function spawn(obj, life, update) { scene.add(obj); live.push({ obj, life, t: 0, update }); }
  function sparks(x, z, color, n, power) {
    n = MOB ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(sparkGeo, basic(color, 0.99, { blending: ADD }));
      m.position.set(x, 1.5, z);
      const a = Math.random() * 6.283, sp = power * (0.4 + Math.random() * 0.8), v = new THREE.Vector3(Math.cos(a) * sp, 2 + Math.random() * power * 0.7, Math.sin(a) * sp);
      spawn(m, 0.3 + Math.random() * 0.25, (o, k, dt) => {
        v.y -= 22 * dt; o.position.addScaledVector(v, dt);
        o.lookAt(o.position.x + v.x, o.position.y + v.y, o.position.z + v.z); o.material.opacity = 1 - k;
      });
    }
  }
  function flash(x, z, color, size) {
    size *= 0.6;
    const s = glow(color, size, 0.6); s.position.set(x, 1.5, z);
    spawn(s, 0.2, (o, k) => { o.material.opacity = 0.6 * (1 - k); o.scale.setScalar(size * (0.6 + k)); });
  }
  function shock(x, z, color, max) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 36), basic(color, 0.99, { blending: ADD }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.09, z);
    spawn(m, 0.38, (o, k) => { o.scale.setScalar(0.3 + k * max); o.material.opacity = 1 - k; });
  }
  const at = (e) => {
    if (typeof e.x === "number") return [e.x * S, e.y * S];
    const m = meshes[e.id] || meshes[e.defId] || meshes[e.targetId];
    return m ? [m.x, m.z] : null;
  };
  socket.on("fx", (e) => {
    const p = at(e);
    if (!p) return;
    const [x, z] = p;
    if (e.type === "hit") { flash(x, z, 0xfff1b8, 2.4); sparks(x, z, 0xffd166, 12, 7); }
    else if (e.type === "heavy_hit") { flash(x, z, 0xff8a5b, 3.8); sparks(x, z, 0xff6b3d, 24, 10); shock(x, z, 0xff6b3d, 3.6); }
    else if (e.type === "parry") { flash(x, z, 0x9fe8ff, 4.2); sparks(x, z, 0xbdf3ff, 26, 11); shock(x, z, 0x67e8f9, 4.2); }
    else if (e.type === "evade") flash(x, z, 0x60a5fa, 2);
    else if (e.type === "ko") { flash(x, z, 0xffffff, 6); sparks(x, z, 0xffe08a, 40, 13); shock(x, z, 0xffd166, 7); }
  });

  let last = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000), t = now * 0.001;
    last = now;
    for (const id in meshes) {
      const m = meshes[id];
      if (!m.gfx) { decorate(m); if (id.startsWith("BOSS_")) decorateBoss(m); }
      const hot = m.swingT > 0;
      for (const s of m.gfx.bladeGlow) { s.material.opacity = hot ? 0.85 : 0.3; s.scale.setScalar(hot ? 0.95 : 0.55); }
      const b = m.gfx.boss;
      if (b) {
        const pulse = 0.5 + Math.sin(t * 4) * 0.5;
        b.core.rotation.y = t * 2; b.coreGlow.material.opacity = 0.5 + pulse * 0.45;
        b.rune.material.opacity = 0.3 + pulse * 0.4; b.rune2.rotation.z = t * 0.9;
      }
    }
    for (let i = live.length - 1; i >= 0; i--) {
      const f = live[i]; f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) {
        scene.remove(f.obj); f.obj.material.dispose();
        if (f.obj.geometry && f.obj.geometry !== sparkGeo && !f.obj.isSprite) f.obj.geometry.dispose();
        live.splice(i, 1);
      } else f.update(f.obj, k, dt);
    }
    for (let i = 0; i < flames.length; i++) flames[i].scale.setScalar(1.6 + Math.sin(t * 11 + i * 2) * 0.22);
    for (let i = 0; i < banners.length; i++) banners[i].rotation.x = Math.sin(t * 1.6 + i) * 0.09;
    const d = dustGeo.attributes.position;
    for (let i = 0; i < dustN; i++) { let y = d.getY(i) + dt * 0.25; if (y > 7) y = 0; d.setY(i, y); }
    d.needsUpdate = true;
  }
  requestAnimationFrame(tick);
})();
