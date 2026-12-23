// 最初の画面の3案（a 街／b リスト／c 地図）を、URL の ?hero= で切り替える。
// 描く前に決めたいので、defer を付けずに、絵のすぐ後ろで読む。
(() => {
  const box = document.querySelector("[data-hero]");
  const want = (new URLSearchParams(location.search).get("hero") || "").toLowerCase();
  if (!["a", "b", "c"].includes(want)) return;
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
