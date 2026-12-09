/**
 * @OnlyCurrentDoc
 *
 * 3時のおやつ サイトのお問い合わせフォーム（開発・採用・会社、各アプリのサポート）と、AIエージェントの無料お試しの受け口。
 * サイトから届いた内容を、このスプレッドシートに記録し、メールで知らせ、Slack に通知する。
 * 無料お試しは、申し込みごとに合言葉を作り、専用ページ（準備の様子）に、表示に要るものだけを返す。
 *
 * 置き場所：記録用スプレッドシートの「拡張機能 → Apps Script」に貼り、ウェブアプリとして公開する（手順は README.md）。
 * 設定（Apps Script の「プロジェクトの設定 → スクリプト プロパティ」。変えるとすぐ反映され、再デプロイは不要）：
 *   SLACK_WEBHOOK_URL            Slack の Incoming Webhook の URL（ないときは Slack に送らない）
 *   SLACK_WEBHOOK_URL_RECRUIT    採用だけ別のチャンネルに送りたいとき（_DEVELOPMENT / _COMPANY / _APP も同じ）
 *   MAIL_TO                      通知メールの宛先（ないときは info@3jino-oyatsu.com）
 *   MAIL_TO_RECRUIT              採用だけ別の宛先にしたいとき（_DEVELOPMENT / _COMPANY / _APP も同じ）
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

// ブラウザで URL を開いたときの動作確認用。?status=合言葉 のときは、無料お試しの進み具合を返す
function doGet(e) {
  const token = e && e.parameter && e.parameter.status;
  if (token != null) return json_(trialStatus_(String(token)));
  return json_({ ok: true, service: "3jino-oyatsu contact form" });
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.parameter && e.parameter.payload) || "{}");
    // 人には見えない欄（website）が埋まっているのは自動送信。受け付けたふりをして捨てる
    if (data.website) return json_({ ok: true });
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

// 専用ページに返すのは、表示に要るものだけ（お名前・メール・詳しく書いた文・使っている道具は返さない）。
// 合言葉が合わない・終了したときは、あるかないかがわからないよう、同じ返事にする
function trialStatus_(token) {
  const none = { ok: false };
  if (!/^[0-9a-f]{64}$/.test(token)) return none;
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FORMS.trial.sheet);
  if (!sheet || sheet.getLastRow() < 2) return none;
  const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  const col = (name) => header.indexOf(name) + 1;
  const hit = sheet.getRange(2, col("合言葉"), sheet.getLastRow() - 1, 1).createTextFinder(token).matchEntireCell(true).findNext();
  if (!hit) return none;
  const row = sheet.getRange(hit.getRow(), 1, 1, header.length).getValues()[0];
  const get = (name) => row[col(name) - 1];
  const stage = TRIAL_STAGES.indexOf(String(get("段階")));
  if (stage < 0) return none;
  const applied = get("受付日時");
  return {
    ok: true,
    stage,
    name: String(get("呼び名")),
    color: String(get("色")),
    tone: String(get("話し方")),
    jobs: String(get("職種")).split("、").filter(Boolean),
    company: String(get("会社名") || ""),
    applied: applied instanceof Date ? applied.getTime() : null,
    booked: String(get("相談の日時") || ""),
  };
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
