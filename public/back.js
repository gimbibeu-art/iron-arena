// 뒤로가기: 상점의 "← 뒤로" 버튼 + 휴대폰 뒤로가기 버튼(상점 닫기 / 게임에서 로비로)
(() => {
  const $ = (id) => document.getElementById(id);
  const shop = $("shopModal"), game = $("gameWrap"), closeShop = $("btnCloseShop"), leave = $("btnLeave");
  if (!shop || !game || !closeShop || !leave) return;

  const top = document.createElement("button");
  top.type = "button";
  top.className = "btn small";
  top.textContent = "← 뒤로";
  top.style.cssText = "align-self:flex-start;display:block;margin:0 0 10px;";
  top.onclick = () => closeShop.click();
  shop.querySelector(".card").prepend(top);

  const open = () => !shop.classList.contains("hidden") || !game.classList.contains("hidden");
  let pushed = false, ignore = false;
  const sync = () => {
    if (ignore) return;
    if (open() && !pushed) { history.pushState({ sub: 1 }, ""); pushed = true; }
    else if (!open() && pushed) { pushed = false; ignore = true; history.back(); }
  };
  window.addEventListener("popstate", () => {
    if (ignore) { ignore = false; sync(); return; }
    if (!pushed) return;
    pushed = false;
    if (!shop.classList.contains("hidden")) closeShop.click();
    else if (!game.classList.contains("hidden")) leave.click();
  });
  const mo = new MutationObserver(sync);
  for (const el of [shop, game]) mo.observe(el, { attributes: true, attributeFilter: ["class"] });
})();
