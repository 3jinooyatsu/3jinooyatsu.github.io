/**
 * @OnlyCurrentDoc
 *
 * 3時のおやつ サイトのお問い合わせフォーム（開発・採用・会社、各アプリのサポート）と、AIエージェントの無料お試しの受け口。
 * サイトから届いた内容を、このスプレッドシートに記録し、メールで知らせ、Slack に通知する。
 * 無料お試しは、申し込みごとに合言葉を作り、専用ページ（準備の様子）に、表示に要るものだけを返す。
 * 無料お試しの15分の相談は、このアカウントのカレンダーの空きから選んでもらい、Google Meet つきの予定を作る（申し込んだ人だけが、合言葉で予約できる）。
 *   カレンダーの予定を作るには、Apps Script の「サービス」に「Google Calendar API」を足す（手順は README.md）。
 *
 * 置き場所：記録用スプレッドシートの「拡張機能 → Apps Script」に貼り、ウェブアプリとして公開する（手順は README.md）。
 * 設定（Apps Script の「プロジェクトの設定 → スクリプト プロパティ」。変えるとすぐ反映され、再デプロイは不要）：
 *   SLACK_WEBHOOK_URL            Slack の Incoming Webhook の URL（ないときは Slack に送らない）
 *   SLACK_WEBHOOK_URL_RECRUIT    採用だけ別のチャンネルに送りたいとき（_DEVELOPMENT / _COMPANY / _APP も同じ）
 *   MAIL_TO                      通知メールの宛先（ないときは info@3jino-oyatsu.com）
 *   MAIL_TO_RECRUIT              採用だけ別の宛先にしたいとき（_DEVELOPMENT / _COMPANY / _APP も同じ）
 *   BOOKING_HOURS                相談を受ける時間（ないときは 10:00-18:00。平日だけ、祝日は除く）
 *   BOOKING_DAYS                 何日先まで選べるか（ないときは 14）
 *   BOOKING_PER_DAY              1日に受ける相談の数（ないときは 2）
 *   BOOKING_BUFFER               ほかの予定との間に空ける分（ないときは 105＝1時間45分。相談が長くなることがあるため）
 *   BOOKING_INVITE               none にすると、お客さんに招待のメールを送らない（ないときは送る）
 */

const DEFAULT_MAIL_TO = "info@3jino-oyatsu.com";
const TIME_ZONE = "Asia/Tokyo";

// サイトのフォーム（data-form-type）→ 記録するシート名と、通知での呼び名
const FORMS = {
  agent: { sheet: "AIエージェントのご相談", label: "AIエージェントのご相談" },
  development: { sheet: "開発のご相談", label: "開発のご相談" },
  recruit: { sheet: "採用", label: "採用への応募・面談" },
  company: { sheet: "会社へのお問い合わせ", label: "会社へのお問い合わせ" },
  // 各アプリのサポートページ（どのアプリかは「アプリ」の列に入る）
  app: { sheet: "アプリのお問い合わせ", label: "アプリのお問い合わせ" },
  // AIエージェントの1か月無料のお試し（専用ページの合言葉を作る）
  trial: { sheet: "無料お試し", label: "AIエージェントの無料お試し" },
};

// 無料お試しの段階。シートの「段階」の列で選び直すと、専用ページの表示が変わる。
// 専用ページは、この並びの番号で表示する（0 相談待ち／1〜4 準備の4つの項目／5 手順書／6 目覚めた）。「終了」にすると、専用ページは開けなくなる
const TRIAL_STAGES = ["相談待ち", "準備：仕事とやり方", "準備：道具とつなぐ", "準備：セキュリティの見張り", "準備：動きの確かめ", "手順書を送った", "目覚めた"];
const TRIAL_END = "終了";
const TRIAL_TONES = ["ていねい", "やわらかい", "きびきび"];
// 無料お試しのシートの左端に置く列。合言葉は、専用ページのアドレスの # の後ろに付く
const TRIAL_COLUMNS = ["受付日時", "段階", "相談の日時", "合言葉", "お客さんの置き場", "会社名", "呼び名", "色", "話し方", "職種"];

// シートの左端に必ず置く列。「対応状況」はチームで書き換えて使う
const BASE_COLUMNS = ["受付日時", "対応状況"];

// 自動送信が続いたときに止める目安（10分間に受け付ける件数）
const LIMIT_PER_10MIN = 30;

// ブラウザで URL を開いたときの動作確認用。?status=合言葉 のときは、無料お試しの進み具合を返す。?slots=合言葉 のときは、相談の空き枠を返す
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.status != null) return json_(trialStatus_(String(p.status)));
  if (p.slots != null) return json_(trialSlots_(String(p.slots)));
  return json_({ ok: true, service: "3jino-oyatsu contact form" });
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.parameter && e.parameter.payload) || "{}");
    // 人には見えない欄（website）が埋まっているのは自動送信。受け付けたふりをして捨てる
    if (data.website) return json_({ ok: true });
    // 無料お試しの相談の予約（申込みとは別に、合言葉で受け付ける）
    if (data.form === "book") return json_(bookTrial_(data));
    const entry = parse_(data);
    if (entry.type === "trial") entry.trial = parseTrial_(data.trial);

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (overLimit_()) return json_({ ok: false, error: "busy" });
      // 記録や Slack が失敗しても、メールが届けば受け付けとする
      if (entry.trial) {
        // 無料お試しは、記録できないと専用ページが作れないので、失敗をそのまま返す
        entry.trial.token = newToken_();
        recordTrial_(entry);
      } else {
        try {
          record_(entry);
        } catch (err) {
          console.error("スプレッドシートへの記録に失敗", err);
        }
      }
    } finally {
      lock.releaseLock();
    }

    sendMail_(entry);
    try {
      notifySlack_(entry);
    } catch (err) {
      console.error("Slack への通知に失敗", err);
    }
    return json_(entry.trial ? { ok: true, token: entry.trial.token } : { ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: "failed" });
  }
}

// ---------- 受け取った内容の確認 ----------
function parse_(data) {
  const type = String(data.form || "");
  if (!Object.prototype.hasOwnProperty.call(FORMS, type)) throw new Error(`知らないフォーム：${type}`);
  // お名前はアプリのサポートでは任意。返信先のメールアドレスは必ずいる
  const name = text_(data.name, 100);
  const email = text_(data.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("メールアドレスが正しくない");

  const fields = (Array.isArray(data.fields) ? data.fields : [])
    .slice(0, 40)
    .filter((f) => f && typeof f === "object")
    .map((f) => ({ label: text_(f.label, 60), value: text_(f.value, f.long ? 5000 : 500, Boolean(f.long)), long: Boolean(f.long) }))
    .filter((f) => f.label);
  const subject = text_(data.subject, 200) || `【${FORMS[type].label}】${name ? `${name}様` : email}`;
  return { type, name, email, subject, fields, at: new Date() };
}

// 無料お試しの、専用ページに出すもの（AIエージェントの見た目と、会社名）。決まった形のものだけを受け取る
function parseTrial_(t) {
  t = t && typeof t === "object" ? t : {};
  const name = text_(t.name, 12);
  if (!name) throw new Error("呼び名がない");
  const color = String(t.color || "");
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error("色が正しくない");
  const tone = TRIAL_TONES.includes(t.tone) ? t.tone : TRIAL_TONES[0];
  const jobs = (Array.isArray(t.jobs) ? t.jobs : []).slice(0, 20).map((j) => text_(j, 30)).filter(Boolean);
  return { name, color, tone, jobs, company: text_(t.company, 100) };
}

// 推測されにくい合言葉（UUID 2つぶん、244ビットの乱数）
function newToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
}

// 文字列にして前後の空白を取り、長さをそろえる。1行の項目は改行もつぶす
function text_(value, max, multiline) {
  let s = String(value == null ? "" : value).replace(/\r\n?/g, "\n").trim();
  if (!multiline) s = s.replace(/\s+/g, " ");
  return s.slice(0, max);
}

function overLimit_() {
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get("recent") || 0) + 1;
  cache.put("recent", String(count), 600);
  return count > LIMIT_PER_10MIN;
}

// ---------- スプレッドシートに1行追加（フォームごとのシート。項目が増えたら列も足す） ----------
function record_(entry) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const name = FORMS[entry.type].sheet;
  const sheet = book.getSheetByName(name) || book.insertSheet(name);

  const width = sheet.getLastColumn();
  const header = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(String) : [];
  const before = header.length;
  [...BASE_COLUMNS, ...entry.fields.map((f) => f.label)].forEach((label) => {
    if (!header.includes(label)) header.push(label);
  });
  if (header.length !== before) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }

  const values = { 受付日時: entry.at, 対応状況: "未対応" };
  // 先頭に「'」を付けて文字として入れる（「=」で始まる入力を数式にしない・電話番号の先頭の 0 を残す）
  entry.fields.forEach((f) => {
    values[f.label] = f.value ? `'${f.value}` : "";
  });
  sheet.appendRow(header.map((label) => (label in values ? values[label] : "")));
}

// ---------- 無料お試し：シートに1行追加し、専用ページの進み具合を返す ----------
function trialSheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(FORMS.trial.sheet);
  if (!sheet) {
    sheet = book.insertSheet(FORMS.trial.sheet);
    sheet.getRange(1, 1, 1, TRIAL_COLUMNS.length).setValues([TRIAL_COLUMNS]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    // 「段階」は、決まった中から選ぶ
    const rule = SpreadsheetApp.newDataValidation().requireValueInList([...TRIAL_STAGES, TRIAL_END], true).setAllowInvalid(false).build();
    sheet.getRange(2, TRIAL_COLUMNS.indexOf("段階") + 1, sheet.getMaxRows() - 1, 1).setDataValidation(rule);
  }
  return sheet;
}

function recordTrial_(entry) {
  const sheet = trialSheet_();
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const before = header.length;
  entry.fields.forEach((f) => {
    if (!header.includes(f.label)) header.push(f.label);
  });
  if (header.length !== before) sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");

  const t = entry.trial;
  const values = { 受付日時: entry.at, 段階: TRIAL_STAGES[0], 相談の日時: "", 合言葉: t.token, お客さんの置き場: "", 会社名: t.company ? `'${t.company}` : "", 呼び名: `'${t.name}`, 色: t.color, 話し方: t.tone, 職種: `'${t.jobs.join("、")}` };
  entry.fields.forEach((f) => {
    if (!(f.label in values)) values[f.label] = f.value ? `'${f.value}` : "";
  });
  sheet.appendRow(header.map((label) => (label in values ? values[label] : "")));
}

// 合言葉の行を探す（なければ null）。get / set は、列の名前で読み書きする
function trialRow_(token) {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FORMS.trial.sheet);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const col = (name) => header.indexOf(name) + 1;
  if (!col("合言葉")) return null;
  const hit = sheet.getRange(2, col("合言葉"), sheet.getLastRow() - 1, 1).createTextFinder(token).matchEntireCell(true).findNext();
  if (!hit) return null;
  const at = hit.getRow();
  const row = sheet.getRange(at, 1, 1, header.length).getValues()[0];
  return {
    get: (name) => (col(name) ? row[col(name) - 1] : ""),
    set: (name, value) => {
      if (!col(name)) { header.push(name); sheet.getRange(1, header.length).setValue(name).setFontWeight("bold"); }
      sheet.getRange(at, col(name)).setValue(value);
    },
  };
}

// 専用ページに返すのは、表示に要るものだけ（お名前・メール・詳しく書いた文・使っている道具は返さない）。
// 合言葉が合わない・終了したときは、あるかないかがわからないよう、同じ返事にする
function trialStatus_(token) {
  const none = { ok: false };
  const r = trialRow_(token);
  if (!r) return none;
  const stage = TRIAL_STAGES.indexOf(String(r.get("段階")));
  if (stage < 0) return none;
  const applied = r.get("受付日時");
  return {
    ok: true,
    stage,
    name: String(r.get("呼び名")),
    color: String(r.get("色")),
    tone: String(r.get("話し方")),
    jobs: String(r.get("職種")).split("、").filter(Boolean),
    company: String(r.get("会社名") || ""),
    applied: applied instanceof Date ? applied.getTime() : null,
    booked: String(r.get("相談の日時") || ""),
  };
}

// ---------- 無料お試し：15分の相談の予約（このアカウントのカレンダー） ----------
const BOOKING_MINUTES = 15;
const BOOKING_STEP = 30; // 枠の始まりの間隔（分）
const DAY_MS = 86400000;
const JST_MS = 9 * 3600000; // 日本時間は夏時間がないので、9時間ずらして日付を数える
const BOOKING_TAG = "oyatsuTrial"; // このしくみで作った予定の印（1日の数を数える）

function bookingSetting_(key, def) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return v == null || String(v).trim() === "" ? def : String(v).trim();
}

// 日本時間の「◯月◯日（曜）HH:MM〜」
function slotText_(ms) {
  const d = new Date(ms + JST_MS);
  const hh = String(d.getUTCHours()).padStart(2, "0"), mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${"日月火水木金土"[d.getUTCDay()]}）${hh}:${mm}〜`;
}

// 空いている枠の始まり（ミリ秒）。翌日から BOOKING_DAYS 日先までの平日（祝日を除く）で、ほかの予定と重ならないもの
function freeSlots_() {
  const [from, to] = bookingSetting_("BOOKING_HOURS", "10:00-18:00").split("-").map((t) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); });
  const days = Number(bookingSetting_("BOOKING_DAYS", "14"));
  const perDay = Number(bookingSetting_("BOOKING_PER_DAY", "2"));
  const buffer = Number(bookingSetting_("BOOKING_BUFFER", "105")) * 60000;
  const today = Math.floor((Date.now() + JST_MS) / DAY_MS);
  const start = (today + 1) * DAY_MS - JST_MS, end = (today + 1 + days) * DAY_MS - JST_MS;

  const cal = CalendarApp.getDefaultCalendar();
  const busy = [], ours = {};
  cal.getEvents(new Date(start), new Date(end)).forEach((e) => {
    if (e.getMyStatus && e.getMyStatus() === CalendarApp.GuestStatus.NO) return; // 断った予定は、空きとみなす
    const s = e.isAllDayEvent() ? e.getAllDayStartDate().getTime() : e.getStartTime().getTime();
    const t = e.isAllDayEvent() ? e.getAllDayEndDate().getTime() : e.getEndTime().getTime();
    busy.push([s, t]);
    if (e.getTag(BOOKING_TAG) === "1") { const k = Math.floor((s + JST_MS) / DAY_MS); ours[k] = (ours[k] || 0) + 1; }
  });
  // 祝日（日本の祝日のカレンダーを、読めるときだけ使う）
  const holidays = {};
  try {
    const h = CalendarApp.getCalendarById("ja.japanese#holiday@group.v.calendar.google.com");
    if (h) h.getEvents(new Date(start), new Date(end)).forEach((e) => { holidays[Math.floor((e.getStartTime().getTime() + JST_MS) / DAY_MS)] = true; });
  } catch (err) {
    console.error("祝日のカレンダーを読めない", err);
  }

  const slots = [];
  for (let k = today + 1; k < today + 1 + days; k++) {
    const wd = new Date(k * DAY_MS).getUTCDay();
    if (wd === 0 || wd === 6 || holidays[k] || (ours[k] || 0) >= perDay) continue;
    for (let m = from; m + BOOKING_MINUTES <= to; m += BOOKING_STEP) {
      const s = k * DAY_MS - JST_MS + m * 60000, t = s + BOOKING_MINUTES * 60000;
      if (busy.some(([bs, bt]) => bs < t + buffer && bt > s - buffer)) continue;
      slots.push(s);
    }
  }
  return slots;
}

// エディタで1回実行する：カレンダーの権限の許可を求める画面を出し、空き枠の数と、予定を作れるかを確かめる（予定は作らない）
function checkBooking() {
  const slots = freeSlots_();
  Calendar.Events.list("primary", { maxResults: 1, timeMin: new Date().toISOString() });
  console.log(`空き枠：${slots.length} 件。最初の枠：${slots.length ? slotText_(slots[0]) : "なし"}。Google Calendar API：つながっています`);
}

// 空き枠を返す。予約できるのは「相談待ち」の申込みだけ。もう予約してあれば、その日時を返す
function trialSlots_(token) {
  const r = trialRow_(token);
  if (!r || TRIAL_STAGES.indexOf(String(r.get("段階"))) !== 0) return { ok: false };
  const booked = String(r.get("相談の日時") || "");
  if (booked) return { ok: true, booked };
  return { ok: true, slots: freeSlots_(), minutes: BOOKING_MINUTES };
}

// 予約する：空きをもう一度確かめてから、Google Meet つきの予定を作り、シートの「相談の日時」に書く
function bookTrial_(data) {
  const token = String(data.token || ""), start = Number(data.start);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (overLimit_()) return { ok: false, error: "busy" };
    const r = trialRow_(token);
    if (!r || TRIAL_STAGES.indexOf(String(r.get("段階"))) !== 0) return { ok: false };
    const already = String(r.get("相談の日時") || "");
    if (already) return { ok: false, error: "booked", booked: already };
    if (!Number.isFinite(start) || !freeSlots_().includes(start)) return { ok: false, error: "taken" };
    const email = String(r.get("メールアドレス") || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "failed" };
    const who = [String(r.get("会社名") || ""), `${String(r.get("お名前") || "")}様`].filter((x) => x && x !== "様").join(" ");

    const event = Calendar.Events.insert({
      summary: `無料トライアルのご相談（15分）｜${who}`,
      description: "おやつAIエージェントの無料トライアルの、15分のご相談です。任せたい仕事と、いま使っている道具について、お話をうかがいます。\n\n3時のおやつ合同会社",
      start: { dateTime: new Date(start).toISOString(), timeZone: TIME_ZONE },
      end: { dateTime: new Date(start + BOOKING_MINUTES * 60000).toISOString(), timeZone: TIME_ZONE },
      attendees: [{ email }],
      conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: "hangoutsMeet" } } },
      extendedProperties: { private: { [BOOKING_TAG]: "1" } },
    }, "primary", { conferenceDataVersion: 1, sendUpdates: bookingSetting_("BOOKING_INVITE", "all") === "none" ? "none" : "all" });

    const text = slotText_(start);
    r.set("相談の日時", text);
    r.set("相談の予定", event.htmlLink || event.id || "");
    return { ok: true, booked: text };
  } finally {
    lock.releaseLock();
  }
}

// ---------- メールで知らせる（返信すると、問い合わせた人に届く） ----------
function sendMail_(entry) {
  const lines = [];
  entry.fields.forEach((f) => {
    if (f.long) lines.push("", `${f.label}：`, f.value || "-", "");
    else lines.push(`${f.label}：${f.value || "-"}`);
  });
  const body = [
    `サイトの「${FORMS[entry.type].label}」フォームから届きました。`,
    `このメールに返信すると、${entry.name ? `${entry.name}様（${entry.email}）` : `${entry.email} `}あてに送られます。`,
    "",
    "――――――――――――――――",
    ...lines,
    "――――――――――――――――",
    `受付日時：${formatDate_(entry.at)}`,
  ].join("\n");

  MailApp.sendEmail({
    to: setting_("MAIL_TO", entry.type) || DEFAULT_MAIL_TO,
    subject: entry.subject,
    body,
    replyTo: entry.email,
    name: "3時のおやつ お問い合わせフォーム",
  });
}

// ---------- Slack に通知 ----------
function notifySlack_(entry) {
  const url = setting_("SLACK_WEBHOOK_URL", entry.type);
  if (!url) return;

  const filled = entry.fields.filter((f) => f.value);
  const short = filled.filter((f) => !f.long);
  const long = filled.filter((f) => f.long);
  const blocks = [{ type: "header", text: { type: "plain_text", text: clip_(entry.subject, 150) } }];
  for (let i = 0; i < short.length; i += 10) {
    blocks.push({
      type: "section",
      fields: short.slice(i, i + 10).map((f) => ({ type: "mrkdwn", text: `*${slack_(f.label)}*\n${clip_(slack_(f.value), 1900)}` })),
    });
  }
  long.forEach((f) => {
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*${slack_(f.label)}*\n${clip_(slack_(f.value), 2800)}` } });
  });
  blocks.push({
    type: "context",
    elements: [{ type: "mrkdwn", text: `${formatDate_(entry.at)} 受付　<${sheetUrl_(entry)}|スプレッドシートで見る>` }],
  });

  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ text: `${FORMS[entry.type].label}：${entry.subject}`, blocks }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error(`Slack ${res.getResponseCode()}：${res.getContentText()}`);
}

function sheetUrl_(entry) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName(FORMS[entry.type].sheet);
  return book.getUrl() + (sheet ? `#gid=${sheet.getSheetId()}` : "");
}

// ---------- 小物 ----------
// スクリプト プロパティ。MAIL_TO_RECRUIT のようにフォームごとの値があれば、そちらを使う
function setting_(key, type) {
  const props = PropertiesService.getScriptProperties();
  return (props.getProperty(`${key}_${type.toUpperCase()}`) || props.getProperty(key) || "").trim();
}

function formatDate_(date) {
  return Utilities.formatDate(date, TIME_ZONE, "yyyy/MM/dd HH:mm");
}

function clip_(s, max) {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Slack の書式で特別な意味を持つ記号を文字に戻す（<!channel> などで全員に通知されないように）
function slack_(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
