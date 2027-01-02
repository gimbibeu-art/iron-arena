// PR #5: Web Audio API 사운드 엔진 — 외부 파일 0 · 0ms 로딩 · 저작권 100% 클린(100% 합성)
// 마스터 버스: 개별 사운드 → DynamicsCompressor(펀치감·클리핑 방지) → masterGain(음소거) → destination
(() => {
  try {
    const LS_MUTE = "iron_arena_muted";
    const VERSION = 1;
    let ctx = null, comp = null, master = null, noiseBuf = null;
    let muted = false;
    try { muted = localStorage.getItem(LS_MUTE) === "1"; } catch (_) {}
    const supported = () => typeof window !== "undefined" && !!(window.AudioContext || window.webkitAudioContext);

    function ensure() {
      if (ctx) return ctx;
      if (!supported()) return null;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
        comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 9; comp.attack.value = 0.003; comp.release.value = 0.16;
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.86;
        comp.connect(master); master.connect(ctx.destination);
        // 1.2초 화이트 노이즈 버퍼 1개를 만들어 휘두름·적중·발소리·포효에 재사용 (매번 생성 X)
        const n = Math.floor(ctx.sampleRate * 1.2);
        noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { ctx = null; }
      return ctx;
    }
    function unlock() {
      const c = ensure();
      if (!c) return;
      try { if (c.state === "suspended") { const p = c.resume(); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
    }
    const ready = () => !!(ctx && !muted && ctx.state !== "closed");
    const t0 = () => ctx.currentTime;

    // ---- 기본 합성 헬퍼 ----
    function tone(t, type, f1, f2, dur, vol, opt) {
      if (!ready()) return;
      opt = opt || {};
      try {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(Math.max(10, f1), t);
        if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(10, f2), t + dur);
        if (opt.detune) o.detune.value = opt.detune;
        const attack = opt.attack != null ? opt.attack : 0.004;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
        let node = o;
        if (opt.lp) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(opt.lp, t); if (opt.lp2) f.frequency.exponentialRampToValueAtTime(Math.max(40, opt.lp2), t + dur); f.Q.value = opt.q || 0.8; o.connect(f); node = f; }
        node.connect(g); g.connect(comp);
        o.start(t); o.stop(t + attack + dur + 0.03);
      } catch (e) {}
    }
    function noise(t, dur, vol, ftype, f1, f2, q, attack) {
      if (!ready()) return;
      try {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
        const f = ctx.createBiquadFilter(); f.type = ftype || "bandpass";
        f.frequency.setValueAtTime(Math.max(30, f1), t);
        if (f2 && f2 !== f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
        f.Q.value = q != null ? q : 1;
        const g = ctx.createGain();
        const a = attack != null ? attack : 0.004;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + a);
        g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
        s.connect(f); f.connect(g); g.connect(comp);
        s.start(t, Math.random() * 0.8); s.stop(t + a + dur + 0.03);
      } catch (e) {}
    }
    function partials(t, base, ratios, dur, vol, type) {
      for (let i = 0; i < ratios.length; i++) {
        const r = ratios[i], d = dur * (1 - i * 0.09), v = vol * Math.pow(0.72, i);
        tone(t, type || "sine", base * r, base * r * 0.992, d, v, { attack: 0.002 });
        tone(t, type || "sine", base * r + 4 + i, base * r * 0.992 + 4, d * 0.9, v * 0.42, { attack: 0.002 });
      }
    }
    function crowd(t, dur, vol) {
      if (!ready()) return;
      try {
        const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
        const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.7;
        f.frequency.setValueAtTime(560, t); f.frequency.linearRampToValueAtTime(980, t + dur * 0.45);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.18);
        g.gain.setValueAtTime(vol * 0.9, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f); f.connect(g); g.connect(comp);
        s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.05);
      } catch (e) {}
    }

    // ---- 무기 스타일별 음색 ----
    const styleOf = (o) => (o && (o.style === "ninja" || o.style === "guardian" || o.style === "knight")) ? o.style : "knight";

    const SFX = {
      // 약공격 스윙: 대검=묵직하게 낮게 · 쌍도=짧고 날카롭게 두 번 · 방패도끼=넓고 둔탁하게
      swing(o) {
        const t = t0(), s = styleOf(o);
        if (s === "ninja") { noise(t, 0.085, 0.13, "bandpass", 1900, 4200, 1.4, 0.008); noise(t + 0.045, 0.075, 0.09, "bandpass", 2600, 5200, 1.6, 0.006); tone(t, "sine", 980, 1500, 0.07, 0.05); }
        else if (s === "guardian") { noise(t, 0.21, 0.2, "bandpass", 300, 820, 0.8, 0.02); tone(t, "sine", 120, 62, 0.16, 0.09); }
        else { noise(t, 0.18, 0.19, "bandpass", 380, 1100, 0.8, 0.02); tone(t, "sine", 170, 82, 0.13, 0.08); }
      },
      swing_heavy(o) {
        const t = t0(), s = styleOf(o);
        noise(t, 0.3, 0.28, "bandpass", s === "ninja" ? 1400 : 900, 140, 0.7, 0.025);
        tone(t, "sine", 95, 38, 0.28, 0.26);
        tone(t, "triangle", s === "guardian" ? 70 : 110, 45, 0.22, 0.12);
      },
      // 적중: 스타일별 톤 + 공통 타격감
      hit(o) {
        const t = t0(), s = styleOf(o);
        noise(t, 0.065, 0.3, "bandpass", 1500, 700, 1.1, 0.002);
        tone(t, "sine", 165, 55, 0.11, 0.3);
        if (s === "ninja") { tone(t, "square", 1250, 900, 0.085, 0.09); tone(t, "triangle", 2100, 1500, 0.12, 0.06); }
        else if (s === "guardian") { tone(t, "sawtooth", 110, 58, 0.17, 0.2, { lp: 700, lp2: 200 }); noise(t, 0.09, 0.26, "lowpass", 700, 300, 0.8, 0.002); }
        else { tone(t, "triangle", 250, 175, 0.16, 0.16); tone(t, "sawtooth", 370, 290, 0.14, 0.09, { lp: 1400 }); tone(t, "sine", 980, 720, 0.2, 0.055); }
      },
      hit_heavy(o) {
        const t = t0(), s = styleOf(o);
        noise(t, 0.17, 0.4, "lowpass", 1200, 300, 0.8, 0.003);
        tone(t, "sine", 78, 30, 0.3, 0.44);
        tone(t, "triangle", 200, 70, 0.2, 0.24);
        if (s === "ninja") { tone(t, "square", 1500, 820, 0.13, 0.12); tone(t, "triangle", 2400, 1400, 0.18, 0.07); }
        else if (s === "guardian") { tone(t, "sawtooth", 92, 40, 0.28, 0.3, { lp: 600, lp2: 160 }); noise(t, 0.14, 0.3, "bandpass", 420, 200, 1.2, 0.003); }
        else { tone(t, "sawtooth", 220, 120, 0.22, 0.16, { lp: 1200, lp2: 300 }); partials(t, 520, [1, 1.57, 2.4], 0.34, 0.07, "triangle"); }
      },
      // 완벽 패링: 금속 공명 — 비조화 배음이 길게 울리고, 짧은 재타격이 겹친다
      parry() {
        const t = t0();
        noise(t, 0.035, 0.5, "highpass", 2800, 5000, 0.7, 0.001);
        noise(t, 0.09, 0.22, "bandpass", 4600, 3600, 2.2, 0.002);
        tone(t, "triangle", 330, 305, 0.12, 0.2);
        tone(t, "square", 190, 170, 0.06, 0.1);
        partials(t, 655, [1, 1.51, 2.31, 2.89, 3.66, 4.72], 0.95, 0.17, "sine");
        partials(t + 0.045, 1010, [1, 1.48, 2.2, 3.05], 0.6, 0.075, "sine");
        tone(t, "sine", 82, 48, 0.2, 0.24);
      },
      // 일반 가드(방어 자세 들어 올리기): 둔탁한 방패/금속 소리
      guard() {
        const t = t0();
        noise(t, 0.075, 0.2, "bandpass", 560, 420, 2, 0.003);
        tone(t, "triangle", 195, 150, 0.11, 0.16);
        tone(t, "sine", 540, 470, 0.1, 0.05);
      },
      // 보스 공격을 막아낸 경우(비완벽 가드 느낌)
      guard_hit() {
        const t = t0();
        noise(t, 0.1, 0.3, "bandpass", 700, 380, 1.4, 0.003);
        tone(t, "triangle", 165, 105, 0.16, 0.22);
        tone(t, "sawtooth", 95, 55, 0.18, 0.16, { lp: 500 });
      },
      dodge() {
        const t = t0();
        noise(t, 0.19, 0.14, "bandpass", 460, 1900, 0.9, 0.015);
        tone(t, "sine", 230, 90, 0.12, 0.055);
      },
      // 석조 바닥 발소리
      step() {
        const t = t0(), k = 0.88 + Math.random() * 0.26;
        noise(t, 0.05, 0.055, "bandpass", 980 * k, 620 * k, 1.6, 0.002);
        tone(t, "sine", 105 * k, 58 * k, 0.05, 0.06);
      },
      fight() {
        const t = t0();
        partials(t, 880, [1, 1.5, 2.01, 2.76], 0.55, 0.11, "sine");
        noise(t, 0.05, 0.2, "bandpass", 3000, 2000, 1.5, 0.002);
        tone(t, "triangle", 440, 440, 0.18, 0.1);
      },
      round_start() {
        const t = t0();
        tone(t, "sawtooth", 196, 196, 0.24, 0.1, { lp: 900 });
        tone(t, "sawtooth", 294, 294, 0.24, 0.065, { lp: 1100 });
        noise(t, 0.06, 0.12, "bandpass", 900, 600, 1.5, 0.005);
      },
      ko() {
        const t = t0();
        tone(t, "sine", 120, 27, 0.5, 0.5);
        noise(t, 0.3, 0.36, "lowpass", 1100, 220, 0.8, 0.004);
        partials(t + 0.02, 340, [1, 1.53, 2.44], 0.5, 0.08, "triangle");
        crowd(t + 0.08, 1.7, 0.2);
      },
      win() {
        const t = t0();
        [[523, 0, 0.18], [659, 0.12, 0.2], [784, 0.24, 0.24], [1046, 0.4, 0.62]].forEach(([f, d, len]) => {
          tone(t + d, "triangle", f, f, len, 0.15);
          tone(t + d, "sawtooth", f, f, len * 0.8, 0.045, { lp: 2200 });
        });
        tone(t + 0.4, "sine", 523, 523, 0.6, 0.08);
        crowd(t + 0.15, 2.6, 0.24);
      },
      lose() {
        const t = t0();
        tone(t, "sawtooth", 300, 205, 0.28, 0.1, { lp: 700 });
        tone(t + 0.2, "sawtooth", 185, 92, 0.48, 0.1, { lp: 500 });
      },
      drop() {
        const t = t0();
        [880, 1175, 1568, 2093].forEach((f, i) => tone(t + i * 0.07, "triangle", f, f, 0.28, 0.1));
      },
      levelup() {
        const t = t0();
        [523, 659, 784, 1046, 1318].forEach((f, i) => tone(t + i * 0.06, "triangle", f, f, 0.3, 0.09));
      },
      ui() { const t = t0(); tone(t, "sine", 880, 620, 0.045, 0.07); },
      // ---- 보스 패턴 예고음 ----
      boss_slam() { const t = t0(); tone(t, "sine", 520, 700, 0.11, 0.08); tone(t, "sawtooth", 128, 96, 0.4, 0.24, { lp: 620, lp2: 300 }); tone(t, "sine", 64, 64, 0.42, 0.24); },
      boss_sweep() { const t = t0(); noise(t, 0.42, 0.2, "bandpass", 280, 1500, 1.2, 0.06); tone(t, "triangle", 380, 590, 0.36, 0.09); },
      boss_charge() { const t = t0(); tone(t, "sawtooth", 170, 320, 0.32, 0.14, { lp: 1200 }); noise(t, 0.34, 0.16, "highpass", 500, 2200, 0.8, 0.1); tone(t, "sine", 600, 900, 0.08, 0.06); },
      boss_thrust() { const t = t0(); noise(t, 0.24, 0.2, "highpass", 2400, 1100, 1.4, 0.02); tone(t, "triangle", 1450, 880, 0.15, 0.09); tone(t, "sine", 640, 880, 0.09, 0.07); },
      boss_quake() { const t = t0(); tone(t, "sine", 58, 40, 0.55, 0.36); tone(t, "sawtooth", 92, 68, 0.4, 0.16, { lp: 360 }); noise(t, 0.45, 0.14, "lowpass", 280, 120, 0.8, 0.08); },
      boss_ember() { const t = t0(); noise(t, 0.4, 0.16, "bandpass", 800, 2400, 0.9, 0.1); tone(t, "triangle", 420, 760, 0.3, 0.08); },
      // 페이즈 2 전환: 낮은 포효 + 금속 비명 + 지면 울림
      boss_phase() {
        const t = t0();
        tone(t, "sine", 62, 30, 0.7, 0.46);
        tone(t, "sawtooth", 88, 46, 1.15, 0.3, { lp: 560, lp2: 220, attack: 0.05 });
        tone(t, "sawtooth", 138, 66, 0.95, 0.18, { lp: 800, lp2: 240, attack: 0.06 });
        noise(t, 1.05, 0.3, "lowpass", 800, 260, 0.9, 0.08);
        tone(t + 0.1, "triangle", 380, 1300, 0.55, 0.075, { attack: 0.1 });
        partials(t + 0.22, 440, [1, 1.5, 2.25], 0.7, 0.055, "sine");
      },
      boss_groggy() { const t = t0(); tone(t, "triangle", 740, 420, 0.35, 0.12); tone(t + 0.05, "sine", 555, 330, 0.4, 0.09); },
      boss_down() { const t = t0(); tone(t, "sine", 110, 30, 0.75, 0.5); noise(t, 0.5, 0.34, "lowpass", 950, 180, 0.8, 0.004); partials(t + 0.05, 415, [1, 1.52, 2.4, 3.1], 0.9, 0.08, "triangle"); crowd(t + 0.2, 2.2, 0.22); }
    };

    function play(name, opts) {
      try { if (!ready()) return; const f = SFX[name]; if (f) f(opts || {}); } catch (e) {}
    }
    // ---- 미세 진동 (지원 기기에서만, 예외 0) ----
    const HAPTIC = { ui: 6, light: 10, heavy: 24, parry: [0, 26, 28, 42], hurt: [0, 34, 24, 30], dodge: 8, phase: [0, 55, 60, 55], ko: [0, 60, 40, 85], step: 4, guard: 14 };
    function vibrate(kind) { try { if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return; const p = HAPTIC[kind]; if (p != null) navigator.vibrate(p); } catch (e) {} }
    function syncUI() {
      try {
        document.querySelectorAll(".mute-btn").forEach((b) => {
          b.textContent = muted ? "🔇" : "🔊";
          b.setAttribute("aria-pressed", muted ? "true" : "false");
          b.setAttribute("aria-label", muted ? "소리 켜기" : "소리 끄기");
          b.title = muted ? "소리 켜기 (M)" : "소리 끄기 (M)";
          b.classList.toggle("muted", muted);
        });
      } catch (e) {}
    }
    function setMuted(m) {
      muted = !!m;
      try { localStorage.setItem(LS_MUTE, muted ? "1" : "0"); } catch (_) {}
      try { if (master && ctx) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(muted ? 0 : 0.86, ctx.currentTime, 0.02); } } catch (_) {}
      syncUI();
    }
    function toggle() { setMuted(!muted); if (!muted) { unlock(); play("ui"); } return muted; }

    window.IAAudio = { unlock, play, vibrate, toggle, setMuted, isMuted: () => muted, ensure, get ctx() { return ctx; }, version: VERSION, sfx: SFX };

    // 첫 사용자 제스처에서 AudioContext.resume() 안전 처리 + 음소거 버튼 바인딩
    const bind = () => {
      syncUI();
      document.querySelectorAll(".mute-btn").forEach((b) => {
        if (b.__iaBound) return; b.__iaBound = true;
        b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); unlock(); toggle(); });
        b.addEventListener("pointerdown", (e) => e.stopPropagation());
      });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind); else bind();
    try {
      const first = () => unlock();
      window.addEventListener("pointerdown", first, { passive: true, once: true });
      window.addEventListener("touchstart", first, { passive: true, once: true });
      window.addEventListener("keydown", (e) => {
        if (e.key === "m" || e.key === "M") {
          const tg = e.target && e.target.tagName;
          if (tg !== "INPUT" && tg !== "TEXTAREA") { unlock(); toggle(); }
        }
      });
    } catch (e) {}
  } catch (e) { window.IAAudio = window.IAAudio || { unlock() {}, play() {}, vibrate() {}, toggle() { return false; }, setMuted() {}, isMuted: () => false }; }
})();
