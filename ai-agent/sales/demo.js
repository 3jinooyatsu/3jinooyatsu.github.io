// 最初の画面の、動く見本：サービスを読む → 全国から探す → 理由 → 話し方 → 会いに行く。
// 見えているあいだだけ、順に進む。押した段で止まる。動きを減らす設定の人には自動で進めず、押して見てもらう。
(() => {
  const box = document.querySelector("[data-demo]");
  if (!box) return;
  const scenes = [...box.querySelectorAll(".dm-scene")];
  const buttons = [...box.querySelectorAll("[data-go]")];
  const pause = box.querySelector("[data-pause]");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SPAN = [5200, 6200, 6200, 6200, 6800];

  // 点で描いた日本地図（形の目安）。県の位置は、県庁所在地のあたり
  const JP = ["                         ##", "                        ####", "                        #####  #", "                       #########", "                        ########", "                         #####", "                        ##", "                       ###", "                       ####", "                       ####", "                      #####", "                      ####", "                     #####", "                    ######", "                   ######", "                 ########", "              ##########", "           ############", "         #############", "       ####### ######", "     ######     ##", "   #####  ####", "  ####   #####", "  #####   ##", "   ####", "   ###"];
  const PINS = [[26, 3], [24, 11], [21, 12], [20, 17], [20, 18], [22, 17], [16, 18], [13, 18], [8, 19], [4, 22]];
  const NS = "http://www.w3.org/2000/svg";
  const add = (to, tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); to.append(e); return e; };
  const svg = add(box.querySelector("[data-map]"), "svg", { viewBox: "0 0 380 300", "aria-hidden": "true" });
  JP.forEach((row, y) => [...row].forEach((c, x) => c === "#" && add(svg, "circle", { class: "land", cx: 14 + x * 11, cy: 12 + y * 11, r: 3.6, style: `--x:${x + y}` })));
  PINS.forEach(([x, y], i) => { const g = add(svg, "g", { class: "pin", style: `--i:${i}` }); add(g, "circle", { class: "ring", cx: 14 + x * 11, cy: 12 + y * 11, r: 11 }); add(g, "circle", { cx: 14 + x * 11, cy: 12 + y * 11, r: 5 }); });

  let at = 0, timer = 0, playing = !still, seen = false;
  const show = (i) => {
    at = i;
    box.parentElement.dataset.at = i; // 上に座っているキャラクターのうち、今の段の1体が跳ねる
    scenes.forEach((s, n) => s.classList.toggle("is-on", n === i));
    buttons.forEach((b, n) => { b.toggleAttribute("data-done", n < i); if (n === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
    box.style.setProperty("--span", `${SPAN[i]}ms`);
    clearTimeout(timer);
    if (playing && seen) timer = setTimeout(() => show((i + 1) % scenes.length), SPAN[i]);
  };
  const play = (on) => {
    playing = on;
    box.classList.toggle("is-playing", on && seen);
    pause.textContent = on ? "動きを止める" : "続きを見る";
    show(at);
  };
  buttons.forEach((b, i) => b.addEventListener("click", () => { at = i; play(false); }));
  pause.addEventListener("click", () => { if (!playing) at = (at + 1) % scenes.length; play(!playing); });
  pause.hidden = still;
  box.classList.add("is-ready");
  show(0);
  new IntersectionObserver(([e]) => { if (e.isIntersecting === seen) return; seen = e.isIntersecting; box.classList.toggle("is-playing", playing && seen); show(at); }, { threshold: 0.25 }).observe(box);
})();
