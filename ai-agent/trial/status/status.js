// AIエージェントの準備の様子（申し込んだ会社だけが見る専用ページ）。
// アドレスの # の後ろの合言葉で、受け口から進み具合を読む（# の後ろは、このサイトのサーバーにもリンク先にも送られない）。
// 進み具合は、受け口のシートの「段階」を、3時のおやつが選び直して変える。
import { hooks, say, setCharge, setColor, state, stir, wake } from "../agent.js";
import { ENDPOINT, greetingOf } from "../common.js";
import { mountBooking } from "../booking.js";

const $ = (id) => document.getElementById(id);
const token = location.hash.slice(1);
const W = "日月火水木金土";
const fmt = (ms) => { const x = new Date(ms); return `${x.getMonth() + 1}月${x.getDate()}日（${W[x.getDay()]}）`; };
const PREP = ["任せる仕事と、やり方をまとめる", "使っている道具と、つなぐ準備", "セキュリティ対策の見張りを整える", "動きを確かめる"];
const DREAMS = ["むにゃ…そうだん…たのしみ…", ...PREP.map((p) => `すぅ…${p.replace(/[、。]/g, "…")}…`), "むにゃ…もうすぐ…おきる…"];
state.mode = "sleep";

function notFound() {
  $("stTitle").textContent = "このページは、開けませんでした。";
  $("stLead").textContent = "申し込みのあとにお出しした、専用ページのアドレスで開いてください。アドレスがわからないときや、お試しが終わったあとは、info@3jino-oyatsu.com までご連絡ください。";
  say("むにゃ…？", 2400);
}

function render(d, quiet = false) {
  const at = d.stage, n = d.name;
  const tag = $("nameTag");
  const updateTag = () => tag.replaceChildren(n, Object.assign(document.createElement("small"), { textContent: state.awake ? "目覚めました" : "眠っています" }));
  hooks.onAwake = updateTag; tag.hidden = false; updateTag();
  setColor(d.color, true);
  const steps = [
    { t: "申し込み", m: d.applied ? fmt(d.applied) : "", s: "done" },
    { t: "15分の相談", m: d.booked ? `${d.booked}　Google Meet` : "日時が決まると、ここに出ます", s: at === 0 ? "now" : "done" },
    { t: "準備", m: at === 0 ? "相談のあとに始めます" : at <= 4 ? "準備しています" : "できました", s: at === 0 ? "" : at <= 4 ? "now" : "done", sub: at > 0 },
    { t: "手順書をお送りする", m: at >= 5 ? "メールでお送りしました" : "準備ができたら、メールでお送りします", s: at === 5 ? "now" : at > 5 ? "done" : "" },
    { t: `${n}が目覚める`, m: at >= 6 ? "目覚めました。ここから1か月、無料で試せます" : "手順書の通りにつなぐと、目覚めます", s: at >= 6 ? "done" : "", goal: true },
  ];
  $("track").innerHTML = steps.map((x) => `<li class="${x.s ? "is-" + x.s : ""}${x.goal ? " is-goal" : ""}"><b></b><span class="meta"></span>${x.sub ? `<ul>${PREP.map((_, k) => `<li class="${k < at - 1 || at > 4 ? "is-done" : k === at - 1 ? "is-now" : ""}"></li>`).join("")}</ul>` : ""}</li>`).join("");
  [...$("track").children].forEach((li, k) => { li.querySelector("b").textContent = steps[k].t; li.querySelector(".meta").textContent = steps[k].m; li.querySelectorAll("ul li").forEach((x, j) => (x.textContent = PREP[j])); });
  $("stTitle").textContent = at >= 6 ? `${n}が、目覚めました。` : `${n}は、眠りながら準備をしています。`;
  $("stLead").textContent = at >= 6 ? "いつものチャットから、話しかけてみてください。" : d.company ? `${d.company}さまの${n}の、準備の様子です。準備が進むと、顔が少しずつ明るくなります。` : `準備が進むと、${n}の顔が少しずつ明るくなります。`;
  $("stNote").hidden = false;
  document.title = `${n}の準備の様子｜3時のおやつ`;
  setCharge(Math.min(at, 5) / 5);

  if (at >= 6) {
    // 目覚めの演出は、目覚めてから初めて開いたときだけ。2回目からは、起きた姿で迎える
    const seenKey = `oyatsu-trial-woke-${token.slice(0, 16)}`;
    let seen = false;
    try { seen = localStorage.getItem(seenKey) === "1"; localStorage.setItem(seenKey, "1"); } catch {}
    if (seen) { wake(); state.wakeT = 99; state.fired = { burst: true, tag: true }; updateTag(); say(greetingOf(n, d.jobs, d.tone), 6000, true); }
    else setTimeout(() => wake(greetingOf(n, d.jobs, d.tone)), 1400);
  } else {
    if (!quiet) setTimeout(() => { stir(); say(DREAMS[Math.min(at, DREAMS.length - 1)], 3600); }, 900);
  }
  // まだ相談の日時が決まっていなければ、ここでも選べる
  if (at === 0 && !d.booked) mountBooking(token, { onBooked: (text) => { d.booked = text; render(d, true); } });
}

async function load() {
  if (!/^[0-9a-f]{64}$/.test(token)) return notFound();
  try {
    const res = await fetch(`${ENDPOINT}?status=${token}`, { signal: AbortSignal.timeout?.(20000) });
    const d = await res.json();
    // 返事の形を確かめる（受け口が古いままのときも、ここで止める）
    if (!d.ok || !Number.isInteger(d.stage) || d.stage < 0 || d.stage > 6 || typeof d.name !== "string" || !/^#[0-9a-fA-F]{6}$/.test(d.color || "")) return notFound();
    render(d);
  } catch {
    $("stTitle").textContent = "読み込めませんでした。";
    $("stLead").textContent = "少し時間をおいて、開き直してください。";
  }
}
load();
