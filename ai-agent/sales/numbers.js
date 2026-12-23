// 数字が見えたら、0 から数え上げる。同じ枠の中の棒グラフも、同じ速さで伸ばす。
// HTML には最終の値を書いてあるので、JS がないときと、動きを減らす設定のときは、そのまま見える。
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  const DURATION = 1600;
  const seen = new IntersectionObserver((list) => list.forEach((e) => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    run(e.target);
  }), { threshold: 0.35 });
  const parts = (box) => [...box.querySelectorAll("[data-count], [data-gauge]")];
  const draw = (box, rate) => parts(box).forEach((el) => {
    if (el.dataset.count) el.textContent = Math.round(el.dataset.count * rate);
    else el.style.width = `${el.dataset.gauge * rate}%`;
  });
  const run = (box) => {
    let start;
    const step = (now) => {
      start ??= now;
      const t = Math.min((now - start) / DURATION, 1);
      draw(box, 1 - (1 - t) ** 3);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  // プレゼントの箱：見えたら、開いてリストが飛び出す動く絵に差し替える（それまでは、開いたあとの1枚）
  const anim = new IntersectionObserver((list) => list.forEach((e) => {
    if (!e.isIntersecting) return;
    anim.unobserve(e.target);
    e.target.src = e.target.dataset.anim;
  }), { threshold: 0.25 });
  document.querySelectorAll("[data-anim]").forEach((img) => anim.observe(img));
  document.fonts.ready.then(() => document.querySelectorAll(".st33, .nu li").forEach((box) => {
    if (!parts(box).length) return;
    // 桁が増えても横に揺れないように、最終の値の幅を先に取っておく
    box.querySelectorAll("[data-count]").forEach((el) => { el.style.minWidth = `${el.offsetWidth}px`; });
    draw(box, 0);
    seen.observe(box);
  }));
})();
