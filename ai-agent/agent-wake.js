// AI Agent のページの「無料で始める」：右どなりで、申込みページと同じ AI が眠っている。
// ボタンに乗せると起きて、外すとまた眠る。マウスのない画面（スマホ）では、見えてから少しして、一度だけ起きる。
// 3D が使えないときは、ボタンだけが出る。
const link = document.getElementById("agentWake");
const canvasOk = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
if (link && canvasOk) {
  const { state, setColor, wake, loop } = await import("./trial/agent.js?v=20261209b");
  // ボタンと同じ色にする（色は時間帯で変わる）
  const paint = () => setColor(getComputedStyle(link.querySelector(".agent-wake-btn")).backgroundColor, true);
  paint();
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  state.mode = "sleep";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t;
  const up = () => { clearTimeout(t); link.classList.add("is-awake"); wake(); };
  const down = () => { t = setTimeout(() => { link.classList.remove("is-awake"); state.awake = false; state.stirT = 9; }, 400); };
  // 画面の外にあるあいだは、描かない
  let shown = false;
  new IntersectionObserver(([e]) => {
    loop.on = e.isIntersecting;
    if (e.isIntersecting && !shown && !still && !matchMedia("(hover: hover)").matches) {
      shown = true;
      setTimeout(() => { up(); setTimeout(down, 5000); }, 1800);
    }
  }).observe(link);
  if (!still) {
    link.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") up(); });
    link.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") down(); });
    link.addEventListener("focus", up); link.addEventListener("blur", down);
  }
}
