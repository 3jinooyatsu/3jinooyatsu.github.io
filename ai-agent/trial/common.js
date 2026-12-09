// 申込みのページと、準備の様子のページで使うもの
// 受け口（_contact-form/Code.gs）。お問い合わせのフォーム（assets/site.js の CONTACT_ENDPOINT）と同じ
const LIVE = "https://script.google.com/macros/s/AKfycbxfIG0UFjsjybp7tcpYAvUzTce7l6b8mqKfjP7VCSA6XNmIiM1Sf9R_3A2wkZZuhERaJQ/exec";
// 手元（localhost）で試すときだけ、?endpoint= で、受け口のまねに向けられる。公開しているサイトでは、いつも本物の受け口
const local = ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).get("endpoint");
export const ENDPOINT = local || LIVE;

// 職種を選んだときの寝言
export const SLEEP_TALK = {
  営業: "むにゃ…ていあんしょ…", 営業事務: "すぅ…みつもりしょ…つくる…", 一般事務: "むにゃ…しょるい…まかせて…", データ入力: "むにゃ…にゅうりょく…とくい…", "受付・電話対応": "すぅ…おでんわ…うけます…",
  経理: "むにゃ…レシート…まかせて…", 総務: "すぅ…びひん…たりてる…", "人事・採用": "むにゃ…めんせつ…にってい…", 秘書: "すぅ…きょうのよてい…",
  カスタマーサポート: "むにゃ…おへんじ…かきます…", "予約・問い合わせの受付": "すぅ…ごよやく…うけたまわり…", マーケティング: "むにゃ…すうじ…のびてる…", "広報・SNS運用": "むにゃ…いい見出し…",
  ライター: "すぅ…いいぶんしょう…", Webデザイナー: "むにゃ…ぴくせる…", グラフィックデザイナー: "むにゃ…いろ…かたち…", 動画編集者: "すぅ…かっと…つなぐ…",
  "リサーチ・調査": "すぅ…しらべもの…", "Webサイトの更新": "むにゃ…おしらせ…のせる…", エンジニア: "むにゃ…こーど…", まだ決めていない: "むにゃ…いっしょに…きめよ…",
};

// 目覚めたときのあいさつ（話し方ごと）
export function greetingOf(name, jobs, tone) {
  const job = (jobs || []).find((j) => j !== "まだ決めていない") || "お仕事";
  const lines = { ていねい: `はじめまして、${name}です。${job}を担当いたします。どうぞよろしくお願いいたします。`, やわらかい: `はじめまして、${name}です！${job}のこと、なんでも声をかけてくださいね。`, きびきび: `${name}です。${job}を担当します。さっそく始めましょう。` };
  return lines[tone] || lines.ていねい;
}
