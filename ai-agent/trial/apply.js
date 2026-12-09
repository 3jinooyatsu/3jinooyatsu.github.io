// AIエージェントの無料お試しの申込み。入力に合わせてキャラクターが動き、申し込むと眠りにつく。
// 送り先は、お問い合わせと同じ受け口（_contact-form/Code.gs。form: "trial"）。受け口が返す合言葉で、専用ページのアドレスを作る。
import { COLORS, hooks, say, setColor, state, stir } from "./agent.js";
import { ENDPOINT, greetingOf, SLEEP_TALK } from "./common.js";

// 相談の予約ページ（Google カレンダーの予約スケジュールの「埋め込み」の URL）。空のときは、メールで日時を相談する案内を出す
const BOOKING_URL = "https://calendar.google.com/calendar/appointments/schedules/AcZssZ1dbjqO3OIa68dgM5ENbFdzRybJpfEjPflidROTH5qBZtQaq7JFBaJzVyUmSZh2QS-ZFfNOw4WV?gv=true";

const $ = (id) => document.getElementById(id);
const checked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
let colorPicked = "";
const val = () => ({
  jobs: checked("job"), wish: $("wish").value.trim(), tools: [...checked("tool"), ...($("toolOther").value.trim() ? [$("toolOther").value.trim()] : [])], models: checked("model"), tone: checked("tone")[0],
  color: COLORS.find(([, c]) => c === colorPicked)?.[0] || "", name: $("name").value.trim(), company: $("company").value.trim(),
  person: $("person").value.trim(), email: $("email").value.trim(), business: $("business").value.trim(), size: $("size").value,
});
const nameOr = () => $("name").value.trim() || "この子";

// 「まだ決めていない」は、ほかと一緒に選ばない
$("jobs").addEventListener("change", (e) => {
  const unsure = document.querySelector('input[name="job"][value="まだ決めていない"]');
  if (e.target === unsure && unsure.checked) document.querySelectorAll('input[name="job"]').forEach((i) => { if (i !== unsure) i.checked = false; });
  else if (e.target.checked) unsure.checked = false;
}, true);

// AI：「おまかせ」と、ほかのモデルは一緒に選ばない。選べるのは2つまで
$("models").addEventListener("change", (e) => {
  const all = [...document.querySelectorAll('input[name="model"]')];
  if (e.target.value === "おまかせ" && e.target.checked) all.forEach((i) => { if (i !== e.target) i.checked = false; });
  else if (e.target.checked) all[0].checked = false;
  if (!all.some((i) => i.checked)) all[0].checked = true;
  const n = all.filter((i) => i.checked).length;
  [...$("models").querySelectorAll("label.opt")].forEach((l) => l.classList.toggle("is-off", !l.querySelector("input").checked && n >= 2));
}, true);

// 選ぶと、寝言を言う
$("jobs").addEventListener("change", (e) => { if (e.target.checked) { stir(); say(SLEEP_TALK[e.target.value] || "むにゃ…"); } hud(); });
$("tools").addEventListener("change", (e) => { if (e.target.checked) { stir(); say(`すぅ…${e.target.value}…おぼえた…`); } hud(); });
$("models").addEventListener("change", () => { stir(); hud(); });
$("tones").addEventListener("change", () => { stir(); hud(); sample(); });

// 色
const sw = $("swatches");
COLORS.forEach(([n, c]) => {
  const b = document.createElement("button"); b.className = "swatch"; b.type = "button"; b.title = n; b.style.setProperty("--c", c); b.setAttribute("aria-label", n); b.setAttribute("aria-pressed", "false");
  b.onclick = () => { sw.querySelectorAll(".swatch").forEach((x) => x.setAttribute("aria-pressed", x === b)); setColor(c); colorPicked = c; stir(); say(`むにゃ…${n}…すき…`, 2200); };
  sw.append(b);
});

// 呼び名
const NAMES = ["くるみ", "ぷりん", "まどれ", "かぬれ", "しょこら", "たると", "びすけ", "わっふる", "ましゅ", "ばうむ"];
$("suggest").onclick = () => { const cur = $("name").value; let n; do { n = NAMES[Math.floor(Math.random() * NAMES.length)]; } while (n === cur); $("name").value = n; $("name").dispatchEvent(new Event("input")); stir(); };
$("name").addEventListener("input", () => { updateTag(); sample(); });

// 話し方の見本
const greeting = () => { const v = val(); return greetingOf(v.name || "この子", v.jobs, v.tone); };
const sample = () => { $("sample").querySelector("span").textContent = greeting(); document.querySelectorAll(".nm").forEach((e) => (e.textContent = nameOr())); };
sample();

// 装備の一覧
const hudSet = (id, text) => { const el = $(id); if (el.textContent !== text) { el.textContent = text; el.classList.remove("is-new"); void el.offsetWidth; if (text) el.classList.add("is-new"); } };
function hud() {
  const v = val();
  hudSet("h-job", v.jobs.slice(0, 2).join("・") + (v.jobs.length > 2 ? ` ほか${v.jobs.length - 2}` : ""));
  hudSet("h-tool", v.tools.slice(0, 2).join("・") + (v.tools.length > 2 ? ` ほか${v.tools.length - 2}` : ""));
  hudSet("h-model", v.models.join("・"));
  hudSet("h-tone", cur >= 2 ? v.tone : "");
}

// 名札
const nameTag = $("nameTag");
function updateTag() {
  const label = state.awake ? "目覚めました" : state.mode === "sleep" ? "眠っています" : "うとうとしています";
  nameTag.replaceChildren($("name").value.trim() || "まだ名前がありません", Object.assign(document.createElement("small"), { textContent: label }));
}
hooks.onAwake = updateTag;

// ---------- 段の切り替え ----------
const steps = [...document.querySelectorAll("#steps .step")], bars = [...$("progress").children];
let cur = 0;
const LAST_INPUT = 4, DONE = 5;
function show(n) {
  cur = n;
  steps.forEach((s, i) => s.classList.toggle("is-now", i === n));
  bars.forEach((b, i) => { b.classList.toggle("is-done", i < n); b.classList.toggle("is-now", i === n); });
  document.querySelector(".hud").classList.toggle("is-hidden", n === DONE);
  $("steps").scrollTop = 0; $("hint").textContent = "";
  $("back").style.display = n === 0 || n === DONE ? "none" : "";
  const next = $("next");
  document.querySelector(".nav").style.display = n === DONE ? "none" : "";
  next.className = "btn " + (n === LAST_INPUT ? "btn--sleep" : "btn--next");
  next.textContent = n === LAST_INPUT ? "無料お試しを申し込む" : "つぎへ";
  if (n === 2 && !colorPicked) say("むにゃ…なにいろに…なるのかな…", 3000);
  if (n === LAST_INPUT) summary();
  hud();
}
function check(n) {
  const v = val();
  if (n === 0 && !v.jobs.length) return "職種を1つ以上選ぶか、「まだ決めていない」を選んでください。";
  if (n === 2 && !colorPicked) return "色を選んでください。";
  if (n === 2 && !v.name) return "呼び名を決めてください（「おまかせ」でも決められます）。";
  if (n === 3) {
    if (!v.person) return "お名前を入れてください。";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return "メールアドレスを確かめてください。";
    if (!$("agree").checked) return "同意のチェックを入れてください。";
  }
  return "";
}
function rows() {
  const v = val();
  return [["職種", [...v.jobs, "セキュリティ対策"].join("・")], ["詳しく", v.wish || "（なし）"], ["使っているもの", v.tools.join("・") || "（なし）"], ["AI", v.models.join("・")],
    ["色", v.color], ["話し方", v.tone], ["呼び名", v.name], ["会社", [v.company, v.business, v.size].filter(Boolean).join("／") || "（なし）"], ["ご連絡先", `${v.person}　${v.email}`]];
}
function summary() {
  const r = rows();
  $("summary").innerHTML = r.map(() => "<div><dt></dt><dd></dd></div>").join("");
  [...$("summary").children].forEach((d, i) => { d.querySelector("dt").textContent = r[i][0]; d.querySelector("dd").textContent = r[i][1]; });
}
$("back").onclick = () => show(Math.max(0, cur - 1));
$("next").onclick = () => {
  if (cur === DONE) return;
  const err = check(cur); if (err) { $("hint").textContent = err; return; }
  if (cur === LAST_INPUT) { apply(); return; }
  show(cur + 1);
};

// ---------- 申し込む：受け口に送り、眠りにつく ----------
let sending = false;
async function apply() {
  if (sending) return;
  sending = true;
  const next = $("next"), v = val();
  next.disabled = true; next.textContent = "送っています…";
  $("hint").textContent = "";
  const fields = [
    { label: "会社名", value: v.company }, { label: "お名前", value: v.person }, { label: "メールアドレス", value: v.email },
    { label: "業種", value: v.business }, { label: "従業員数", value: v.size },
    { label: "職種", value: v.jobs.join("、") }, { label: "詳しく", value: v.wish, long: true },
    { label: "使っている道具", value: v.tools.join("、") }, { label: "AI のモデル", value: v.models.join("、") },
    { label: "呼び名", value: v.name }, { label: "色", value: v.color }, { label: "話し方", value: v.tone },
  ];
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      // フォーム形式で送ると、Apps Script への事前確認の通信（プリフライト）が起きない
      body: new URLSearchParams({
        payload: JSON.stringify({
          form: "trial", name: v.person, email: v.email, website: $("website").value,
          subject: `【無料お試し】${v.name}｜${v.company ? `${v.company} ` : ""}${v.person}様`,
          fields, trial: { name: v.name, color: colorPicked, tone: v.tone, jobs: v.jobs, company: v.company },
        }),
      }),
      signal: AbortSignal.timeout?.(30000),
    });
    const result = await res.json();
    if (!result.ok || !/^[0-9a-f]{64}$/.test(result.token || "")) throw new Error(result.error || "no token");
    fallAsleep(result.token);
  } catch {
    $("hint").textContent = "送れませんでした。少し時間をおいてもう一度お試しいただくか、info@3jino-oyatsu.com までご連絡ください。";
    next.disabled = false; next.textContent = "無料お試しを申し込む";
    sending = false;
  }
}

// 申し込めたら：あくびをして、ぐっすり眠る。専用ページのアドレスと、相談の予約を出す
function fallAsleep(token) {
  const n = nameOr(), url = new URL(`status/#${token}`, location.href).href;
  say("ふぁ…。おやすみなさい…。", 2400);
  state.mode = "sleep"; state.hopT = 0; updateTag();
  $("doneTitle").textContent = `${n}は、眠りにつきました。`;
  $("statusUrl").value = url; $("openStatus").href = url;
  $("copyUrl").onclick = async () => {
    try { await navigator.clipboard.writeText(url); } catch { $("statusUrl").select(); document.execCommand?.("copy"); }
    $("copyUrl").textContent = "コピーしました";
  };
  if (BOOKING_URL) $("bookingFrame").src = BOOKING_URL;
  else { $("booking").hidden = true; $("bookingMail").hidden = false; }
  sample();
  show(DONE);
}

show(0); updateTag();
