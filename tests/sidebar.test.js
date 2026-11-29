// styles.css の右サイドバー用ルールを X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");

const searchForm = `<form action="#" aria-label="検索" role="search"><div><input data-testid="SearchBox_Search_Input" type="text"></div><div id="formInner"></div></form>`;

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const sidebar = (panels) => `
<div data-testid="sidebarColumn"><div id="outer">
  <div id="scrollSpacer" style="margin-top: 753px;"></div>
  <div id="sticky"><div><div aria-label="トレンド"><div id="panels">
    <div id="search"><div><div><div>${searchForm}</div></div></div></div>
    <div id="gap"></div>
    ${panels}
  </div></div></div></div>
</div></div>`;

const panels = `
<aside id="grok" aria-label="Get Grok Bot with X Premium" role="complementary"><span>Get Grok Bot</span></aside>
<div id="news"><div data-testid="news_sidebar"></div><div><h2 role="heading"><span>本日のニュース</span></h2></div></div>
<div id="trends"><section role="region"><h1>速報</h1><div data-testid="trend"></div></section></div>
<div id="wtf"><div><aside aria-label="おすすめユーザー" role="complementary"><h2>おすすめユーザー</h2></aside></div></div>
<div id="footer"><nav aria-label="フッター" role="navigation"><a href="https://x.com/tos">利用規約</a></nav></div>
<div id="dropdown" role="listbox"><h2>最近の検索</h2></div>`;

const html = `<!doctype html><html><head><style>${CSS}</style></head><body>
<div id="home">${sidebar(panels)}</div>
<div id="explore"><div data-testid="sidebarColumn"><div><aside id="exploreAside"><h2>関連性の高いアカウント</h2></aside></div></div></div>
<div id="main"><aside id="mainAside"><h2>サイドバーの外</h2></aside></div>
</body></html>`;

const dom = new JSDOM(html, { url: "https://x.com/home", pretendToBeVisual: true });
const { window } = dom;
const doc = window.document;
const hidden = (id) => window.getComputedStyle(doc.getElementById(id)).display === "none";

const expect = {
  // 隠す
  grok: true, news: true, trends: true, wtf: true, footer: true,
  // 隠さない
  search: false, formInner: false, gap: false, scrollSpacer: false, sticky: false, outer: false,
  dropdown: false, exploreAside: false, mainAside: false,
};

let fail = 0;
for (const [id, want] of Object.entries(expect)) {
  const got = hidden(id);
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? "OK  " : "NG  "} ${id.padEnd(15)} 期待:${want ? "隠す" : "表示"} 結果:${got ? "隠す" : "表示"}`);
}
console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
window.close();
process.exit(fail ? 1 : 0);
