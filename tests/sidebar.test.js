// 右サイドバーを消してタイムラインを広げる styles.css のルールを X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");

// X が付けるクラスの代わり（r-1ye8kvj = max-width: 600px）
const X_CSS = ".r-1ye8kvj { max-width: 600px; }";

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const html = `<!doctype html><html><head><style>${X_CSS}</style><style>${CSS}</style></head><body>
<main role="main"><div id="row">
  <div data-testid="primaryColumn" id="primary" class="r-1ye8kvj">
    <div id="timeline" class="r-1ye8kvj"><section role="region">
      <article data-testid="tweet"><div role="group" id="actions" class="r-1ye8kvj"></div></article>
    </section></div>
  </div>
  <div data-testid="sidebarColumn" id="sidebar"><form role="search"><input type="text"></form></div>
</div></main>
<div id="outside" class="r-1ye8kvj"></div>
</body></html>`;

const { window } = new JSDOM(html, { url: "https://x.com/home", pretendToBeVisual: true });
const style = (id) => window.getComputedStyle(window.document.getElementById(id));

const checks = [
  ["右サイドバーを消す", style("sidebar").display === "none"],
  ["タイムラインの最大幅を外す", style("primary").maxWidth === "none"],
  ["タイムライン内側の最大幅も外す", style("timeline").maxWidth === "none"],
  ["ポストのボタン列は広げない", style("actions").maxWidth === "600px"],
  ["タイムライン外の要素には触れない", style("outside").maxWidth === "600px"],
];

let fail = 0;
for (const [name, ok] of checks) {
  if (!ok) fail++;
  console.log(`${ok ? "OK  " : "NG  "} ${name}`);
}
console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
window.close();
process.exit(fail ? 1 : 0);
