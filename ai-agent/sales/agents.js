// ページの各所にいるキャラクター。見えているあいだだけ動かし、押すと跳ねる。
(() => {
  const seen = new IntersectionObserver((list) => list.forEach((e) => e.target.classList.toggle("is-live", e.isIntersecting)), { rootMargin: "80px" });
  document.querySelectorAll(".s-page .ag").forEach((a, i) => {
    a.style.setProperty("--d", `${-(i * 0.7) % 3}s`);
    seen.observe(a);
    a.addEventListener("click", () => { a.classList.remove("is-hop"); void a.offsetWidth; a.classList.add("is-hop"); });
    a.addEventListener("animationend", (e) => { if (e.animationName === "ag-hop") a.classList.remove("is-hop"); });
  });
})();
