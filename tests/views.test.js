// ポストのインプレッション数（表示回数）を隠す処理（content.js + styles.css）を X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "extension", "content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ポストの下のボタン列（返信・リポスト・いいね・インプレッション数・ブックマーク）
const actions = (id) => `<div role="group" id="${id}">
  <div id="${id}-reply"><button data-testid="reply"><span>3</span></button></div>
  <div id="${id}-retweet"><button data-testid="retweet"><span>5</span></button></div>
  <div id="${id}-like"><button data-testid="like"><span>12</span></button></div>
  <div id="${id}-views"><a href="/user/status/1/analytics" aria-label="1234 件の表示。ポストのアナリティクスを表示"><span>1234</span></a></div>
  <div id="${id}-bookmark"><button data-testid="bookmark"></button></div>
</div>`;

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const html = `<!doctype html><html><head><style>${CSS}</style></head><body>
<div data-testid="cellInnerDiv"><article data-testid="tweet" tabindex="0" id="timeline-tweet">
  <div data-testid="User-Name"><span>テスト</span></div>
  <div data-testid="tweetText"><span>ふつうのポスト</span></div>
  ${actions("timeline-actions")}
</article></div>

<div data-testid="cellInnerDiv"><article data-testid="tweet" tabindex="-1" id="focal-tweet">
  <div data-testid="User-Name"><span>テスト</span></div>
  <div data-testid="tweetText"><span>件の表示</span></div>
  <div id="meta">
    <div dir="ltr"><a href="/user/status/2"><time datetime="2026-11-29T06:00:00.000Z">午後3:00 · 2026年11月29日</time></a></div>
    <div aria-hidden="true" id="meta-sep"><span>·</span></div>
    <div id="meta-views"><span><span data-testid="app-text-transition-container"><span>1.2万</span></span></span><span> 件の表示</span></div>
  </div>
  ${actions("focal-actions")}
</article></div>

<div data-testid="cellInnerDiv"><article data-testid="tweet" tabindex="-1" id="focal-en">
  <div id="meta-en">
    <div dir="ltr"><a href="/user/status/3"><time datetime="2026-11-29T06:00:00.000Z">3:00 PM · Nov 29, 2026</time></a></div>
    <div aria-hidden="true" id="meta-en-sep"><span>·</span></div>
    <div id="meta-en-views"><span><span data-testid="app-text-transition-container"><span>12K</span></span></span><span> Views</span></div>
  </div>
</article></div>
</body></html>`;

const dom = new JSDOM(html, { url: "https://x.com/user/status/2", runScripts: "outside-only", pretendToBeVisual: true });
const { window } = dom;
const doc = window.document;
const shown = (id) => window.getComputedStyle(doc.getElementById(id)).display !== "none";

(async () => {
  window.eval(SRC);
  await sleep(100);

  const checks = [
    ["タイムライン: ポストの下のインプレッション数を枠ごと隠す", !shown("timeline-actions-views")],
    ["タイムライン: ほかのボタンはそのまま", ["reply", "retweet", "like", "bookmark"].every((b) => shown(`timeline-actions-${b}`))],
    ["開いたポスト: 日時の横の「件の表示」を隠す", !shown("meta-views") && doc.getElementById("meta-views").dataset.xctReason === "views"],
    ["開いたポスト: 日時との間の「·」も隠す", !shown("meta-sep")],
    ["開いたポスト: 日時はそのまま", shown("meta") && !!doc.querySelector("#meta time") && window.getComputedStyle(doc.querySelector("#meta [dir]")).display !== "none"],
    ["開いたポスト: 本文の「件の表示」という文字は隠さない", shown("focal-tweet") && window.getComputedStyle(doc.querySelector("#focal-tweet [data-testid=tweetText]")).display !== "none"],
    ["開いたポスト: ボタン列のインプレッション数も隠す", !shown("focal-actions-views") && shown("focal-actions-like")],
    ["英語表示の「Views」も隠す", !shown("meta-en-views") && !shown("meta-en-sep")],
    ["ポストそのものは隠さない", shown("timeline-tweet") && shown("focal-tweet") && shown("focal-en")],
  ];

  let fail = 0;
  for (const [name, ok] of checks) {
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${name}`);
  }
  console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
  process.exit(fail ? 1 : 0);
})();
