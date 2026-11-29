// 右サイドバーの折りたたみボタン（content.js + styles.css）を X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "extension", "content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// X が付けるクラスの代わり（r-1ye8kvj = max-width: 600px）
const X_CSS = ".r-1ye8kvj { max-width: 600px; }";

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const page = ({ sidebar = true } = {}) => `<!doctype html><html><head>
<style>${X_CSS}</style><style>${CSS}</style></head><body>
<div id="react-root"><main role="main"><div id="row">
  <div data-testid="primaryColumn" id="primary" class="r-1ye8kvj">
    <div id="timeline" class="r-1ye8kvj"><section role="region">
      <article data-testid="tweet"><div role="group" id="actions" class="r-1ye8kvj"></div></article>
    </section></div>
  </div>
  ${sidebar ? `<div data-testid="sidebarColumn" id="sidebar"><form role="search">
    <input data-testid="SearchBox_Search_Input" id="search" type="text"></form></div>` : ""}
</div></main></div>
</body></html>`;

async function open(options = {}, stored) {
  const dom = new JSDOM(page(options), {
    url: "https://x.com/home",
    runScripts: "outside-only",
    pretendToBeVisual: true,
    beforeParse(window) {
      if (stored !== undefined) window.localStorage.setItem("xct-sidebar-collapsed", stored);
    },
  });
  dom.window.eval(SRC);
  await sleep(100);
  return dom.window;
}

const results = [];
const check = (name, ok) => results.push([name, ok]);

(async () => {
  // 初回（保存なし）: 畳んだ状態で始まる
  let w = await open();
  let doc = w.document;
  const style = (id) => w.getComputedStyle(doc.getElementById(id));
  const button = () => doc.getElementById("xct-sidebar-toggle");
  const collapsed = () => doc.documentElement.classList.contains("xct-sidebar-collapsed");

  check("初回は畳んだ状態", collapsed());
  check("畳むとサイドバーを隠す", style("sidebar").display === "none");
  check("畳むとタイムラインの最大幅を外す", style("primary").maxWidth === "none");
  check("畳むと内側の最大幅も外す", style("timeline").maxWidth === "none");
  check("ポストのボタン列は広げない", style("actions").maxWidth === "600px");
  check("ボタンを表示する", !!button() && !button().hidden);
  check("ボタンのラベル（畳んだ状態）", button().getAttribute("aria-expanded") === "false" && button().title === "検索欄を表示");

  // ボタンを押すと開く
  button().click();
  await sleep(50);
  check("押すと開く", !collapsed());
  check("開くとサイドバーを表示", style("sidebar").display !== "none");
  check("開くとタイムラインの幅を戻す", style("primary").maxWidth === "600px");
  check("開くと検索欄にカーソルを移す", doc.activeElement === doc.getElementById("search"));
  check("開いた状態を保存", w.localStorage.getItem("xct-sidebar-collapsed") === "0");
  check("ボタンのラベル（開いた状態）", button().getAttribute("aria-expanded") === "true" && button().title === "検索欄を隠す");

  // もう一度押すと畳む
  button().click();
  await sleep(50);
  check("もう一度押すと畳む", collapsed() && w.localStorage.getItem("xct-sidebar-collapsed") === "1");
  w.close();

  // 開いた状態が保存されていれば、開いた状態で始まる
  w = await open({}, "0");
  check("保存した開いた状態を復元", !w.document.documentElement.classList.contains("xct-sidebar-collapsed"));
  w.close();

  // サイドバーがない画面ではボタンを出さない
  w = await open({ sidebar: false });
  check("サイドバーがなければボタンを隠す", w.document.getElementById("xct-sidebar-toggle").hidden);
  w.close();

  let fail = 0;
  for (const [name, ok] of results) {
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${name}`);
  }
  console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
  process.exit(fail ? 1 : 0);
})();
