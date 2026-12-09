// 15分の相談の予約。受け口が、カレンダーの空き枠を返し、選んだ枠に Google Meet つきの予定を作る。
// 申込みのあとの画面と、準備の様子のページ（まだ予約していないとき）で使う。
// ページには #booking（中に #days・#slots・#bookingConfirm・#bookingPicked・#bookingOk・#bookingDone・#bookingNote）と、#bookingMail（空きがないとき）を置く
import { say } from "./agent.js";
import { ENDPOINT } from "./common.js";

const $ = (id) => document.getElementById(id);
const W = "日月火水木金土";
const JST = 9 * 3600000, DAY = 86400000;
const parts = (ms) => { const d = new Date(ms + JST); return { day: Math.floor((ms + JST) / DAY), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: W[d.getUTCDay()], t: `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}` }; };

export async function mountBooking(token, { onBooked } = {}) {
  const box = $("booking"), note = $("bookingNote");
  box.hidden = false; $("bookingMail").hidden = true;
  note.textContent = "空いている時間を読み込んでいます…";
  let data;
  try {
    const res = await fetch(`${ENDPOINT}?slots=${token}`, { signal: AbortSignal.timeout?.(20000) });
    data = await res.json();
  } catch { data = null; }
  if (data?.ok && data.booked) return showBooked(data.booked, onBooked);
  if (!data?.ok || !Array.isArray(data.slots) || !data.slots.length) {
    // 読めない・空きがないときは、メールで日時を相談する
    box.hidden = true; $("bookingMail").hidden = false;
    return;
  }
  note.textContent = "";
  render(data.slots);

  function render(slots) {
    const days = [...new Set(slots.map((s) => parts(s).day))];
    let picked = null;
    $("bookingConfirm").hidden = true;
    const pickDay = (k) => {
      $("bookingConfirm").hidden = true; picked = null;
      [...$("days").children].forEach((b, i) => b.setAttribute("aria-pressed", days[i] === k));
      $("slots").replaceChildren(...slots.filter((s) => parts(s).day === k).map((s) => {
        const b = document.createElement("button"); b.type = "button"; b.className = "slot"; b.textContent = parts(s).t; b.setAttribute("aria-pressed", "false");
        b.onclick = () => {
          $("slots").querySelectorAll(".slot").forEach((x) => x.setAttribute("aria-pressed", x === b));
          picked = s; const p = parts(s);
          $("bookingPicked").textContent = `${p.m}月${p.d}日（${p.w}）${p.t}〜（15分）`;
          $("bookingConfirm").hidden = false;
        };
        return b;
      }));
    };
    $("days").replaceChildren(...days.map((k) => {
      const p = parts(slots.find((s) => parts(s).day === k));
      const b = document.createElement("button"); b.type = "button"; b.className = "day";
      b.append(Object.assign(document.createElement("small"), { textContent: p.w }), Object.assign(document.createElement("b"), { textContent: `${p.m}/${p.d}` }));
      b.onclick = () => pickDay(k);
      return b;
    }));
    pickDay(days[0]);

    $("bookingOk").onclick = async () => {
      if (picked == null) return;
      const ok = $("bookingOk"); ok.disabled = true; ok.textContent = "予約しています…"; note.textContent = "";
      let r = null;
      try {
        const res = await fetch(ENDPOINT, { method: "POST", body: new URLSearchParams({ payload: JSON.stringify({ form: "book", token, start: picked }) }), signal: AbortSignal.timeout?.(30000) });
        r = await res.json();
      } catch {}
      ok.disabled = false; ok.textContent = "この日時で予約する";
      if (r?.ok || r?.error === "booked") return showBooked(r.booked, onBooked);
      if (r?.error === "taken") {
        // 先に埋まった：空きを読み直す
        note.textContent = "その時間は、ちょうど埋まってしまいました。ほかの時間を選んでください。";
        try { const d2 = await (await fetch(`${ENDPOINT}?slots=${token}`)).json(); if (d2?.ok && d2.slots?.length) return render(d2.slots); } catch {}
      }
      note.textContent = "予約できませんでした。少し時間をおいて、もう一度お試しください。";
    };
  }
}

function showBooked(text, onBooked) {
  $("booking").classList.add("is-booked");
  $("booking").querySelector(".booking-title").textContent = "15分の相談の日時が、決まりました";
  $("booking").querySelector(".booking-sub").hidden = true;
  $("bookingConfirm").hidden = true;
  $("days").hidden = true; $("slots").hidden = true;
  $("bookingNote").textContent = "";
  $("bookingDone").hidden = false;
  $("bookingDone").textContent = `${text}（15分）で予約しました。Google Meet のリンクを、メールでお送りしました。`;
  say("すぅ…そのひ…まってる…", 2600);
  onBooked?.(text);
}
