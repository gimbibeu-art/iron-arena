// 휴대폰 화면 방향 선택 (가로/세로). 터치 기기에서만 보인다.
(() => {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  const card = document.querySelector("#lobby .card");
  if (!card) return;
  const box = document.createElement("div");
  box.className = "two-col";
  box.style.marginTop = "8px";
  const msg = document.createElement("p");
  msg.className = "msg";
  const set = async (mode) => {
    msg.textContent = "";
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement) await el.requestFullscreen();
      await screen.orientation.lock(mode);
    } catch (e) {
      msg.textContent = "이 폰은 자동 전환이 안 돼요. 화면 회전 잠금을 끄고 폰을 돌려 주세요.";
    }
  };
  for (const [mode, label] of [["landscape", "📱 가로 화면"], ["portrait", "📱 세로 화면"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.textContent = label;
    b.onclick = () => set(mode);
    box.appendChild(b);
  }
  card.append(box, msg);
})();
