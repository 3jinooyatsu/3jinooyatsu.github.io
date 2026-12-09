// AI Agent のページ（PC）：ファーストビューの「無料で始める」が、スクロールでヘッダーの高さまで上がってきたら、
// そのボタンが右上（Menu のとなり）へ飛んで、小さく形を変える。上に戻ると、元の場所へ戻る。
// スマホでは、右上のボタンはいつも出ている（CSS）。動きを減らす設定の人には、飛ばさずに出し入れだけする。
(() => {
  const header = document.querySelector("[data-gh]");
  const trial = header && header.querySelector(".gh-trial");
  const wake = document.getElementById("agentWake");
  const hero = wake && wake.querySelector(".agent-wake-btn");
  if (!trial || !hero) return;
  const desktop = matchMedia("(min-width: 961px)");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ease = "cubic-bezier(.2,.8,.2,1)";
  let on = false;
  let anim = null;

  // a の場所と大きさから、b へ動くための変形
  const delta = (a, b) => `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;

  const show = () => {
    on = true;
    const from = hero.getBoundingClientRect();
    header.classList.add("has-trial");
    wake.classList.add("is-handed");
    if (still || !header.classList.contains("is-compact")) return;
    const to = trial.getBoundingClientRect();
    if (anim) anim.cancel();
    hero.getAnimations().forEach((a) => a.cancel());
    trial.style.transformOrigin = "0 0";
    anim = trial.animate(
      [{ transform: delta(from, to), borderRadius: "999px" }, { transform: "none" }],
      { duration: 650, easing: ease }
    );
  };

  // 戻るとき：右上のボタンを消し、ファーストビューのボタンを、右上の場所から本来の場所へ動かす。
  // ボタンはページの中にあるので、戻る途中にスクロールしても、着く場所がずれない
  const hide = () => {
    on = false;
    const from = trial.getBoundingClientRect();
    const shown = header.classList.contains("has-trial") && from.width > 0;
    if (anim) anim.cancel();
    header.classList.remove("has-trial");
    wake.classList.remove("is-handed");
    if (still || !shown) return;
    const to = hero.getBoundingClientRect();
    hero.style.transformOrigin = "0 0";
    anim = hero.animate(
      [{ transform: delta(from, to) }, { transform: "none" }],
      { duration: 550, easing: ease }
    );
  };

  let ticking = false;
  const update = () => {
    ticking = false;
    if (!desktop.matches) {
      if (on) { on = false; header.classList.remove("has-trial"); wake.classList.remove("is-handed"); }
      return;
    }
    const want = hero.getBoundingClientRect().top < header.offsetHeight * 0.6;
    if (want !== on) (want ? show : hide)();
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener("scroll", onScroll, { passive: true });
  desktop.addEventListener("change", update);
  update();
})();
