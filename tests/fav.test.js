// いいね（ハート）を昔の「ふぁぼ」（星）にする styles.css のルールを X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");

// いいねボタン（いいね前は data-testid="like"、いいね済みは "unlike"）
const button = (testid, id) => `<button data-testid="${testid}" id="${id}" aria-label="12 件のいいね">
  <div dir="ltr" style="color: rgb(113, 118, 123);">
    <div id="${id}-icon"><div id="${id}-circle"></div><svg viewBox="0 0 24 24" id="${id}-svg"><g id="${id}-heart"><path d="M16.697 5.5z"></path></g></svg></div>
    <div><span data-testid="app-text-transition-container" id="${id}-count"><span>12</span></span></div>
  </div>
</button>`;

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const html = `<!doctype html><html><head><style>${CSS}</style></head><body>
<article data-testid="tweet"><div role="group">
  ${button("like", "like")}
  ${button("unlike", "unlike")}
  <button data-testid="retweet" id="retweet"><svg viewBox="0 0 24 24" id="retweet-svg"><g id="retweet-icon"><path d="M4.5 3.88z"></path></g></svg></button>
</div></article>
</body></html>`;

const { window } = new JSDOM(html, { url: "https://x.com/home", pretendToBeVisual: true });
const style = (id) => window.getComputedStyle(window.document.getElementById(id));
const STAR = /data:image\/svg\+xml/;
const mask = (id) => {
  const s = style(id);
  return s.getPropertyValue("mask") || s.getPropertyValue("-webkit-mask") || s.getPropertyValue("mask-image");
};

const checks = [
  ["いいねのハートの図形を隠す", style("like-heart").visibility === "hidden"],
  ["いいねを星の形に切り抜く", STAR.test(mask("like-svg"))],
  ["いいね前の星は文字色で塗る", style("like-svg").backgroundColor === "currentcolor" || style("like-svg").backgroundColor === "rgb(113, 118, 123)"],
  ["いいね済みも星にする", style("unlike-heart").visibility === "hidden" && STAR.test(mask("unlike-svg"))],
  ["いいね済みの星は金色", style("unlike-svg").backgroundColor === "rgb(255, 172, 51)"],
  ["いいね済みの数も金色", style("unlike-count").color === "rgb(255, 172, 51)"],
  ["いいね前の数はそのまま", style("like-count").color !== "rgb(255, 172, 51)"],
  ["リポストなどほかのボタンには触れない", style("retweet-icon").visibility !== "hidden" && !STAR.test(mask("retweet-svg"))],
];

let fail = 0;
for (const [name, ok] of checks) {
  if (!ok) fail++;
  console.log(`${ok ? "OK  " : "NG  "} ${name}`);
}
console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
process.exit(fail ? 1 : 0);
