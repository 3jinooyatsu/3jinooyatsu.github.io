// 最初の画面の3案（a 街／b リスト／c 地図）を、開くたびにランダムで出す。続けて同じ案は出さない。
// 広告などで案を決めたいときは、URL に ?hero=a / b / c を付ける。描く前に決めたいので、defer を付けずに、絵のすぐ後ろで読む。
(() => {
  const all = ["a", "b", "c"];
  const box = document.querySelector("[data-hero]");
  const want = (new URLSearchParams(location.search).get("hero") || "").toLowerCase();
  if (!all.includes(want)) {
    let last = "";
    try { last = sessionStorage.getItem("hero") || ""; } catch {}
    const rest = all.filter((k) => k !== last);
    const next = rest[Math.floor(Math.random() * rest.length)];
    try { sessionStorage.setItem("hero", next); } catch {}
    box.dataset.hero = next;
    return;
  }
  box.dataset.hero = want;
  // 広告から来た人だけを比べたいので、URL に指定があるときだけ、申し込みのリンクに案を付けて渡す
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('a[href*="/contact/"]').forEach((a) => {
      const url = new URL(a.href);
      url.searchParams.set("hero", want);
      a.href = url.href;
    });
  });
})();
