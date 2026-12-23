// 営業エージェントのページから来たとき、見ていた最初の画面（?hero=a / b / c）を、送る内容に1行足す。
// 決まった3つ以外と、付いていないときは、何も足さない。
(() => {
  const seen = { a: "A 街", b: "B リスト", c: "C 地図" };
  const key = new URLSearchParams(location.search).get("hero");
  const form = document.querySelector('form[data-form-type="agent"]');
  if (!form || !Object.hasOwn(seen, key)) return;
  const field = document.createElement("input");
  field.type = "hidden";
  field.name = "hero";
  field.dataset.mailLabel = "見ていた画面（営業エージェント）";
  field.value = seen[key];
  form.append(field);
})();
