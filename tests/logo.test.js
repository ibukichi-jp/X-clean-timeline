// Twitter の鳥のロゴ・タブのアイコン・タブの題名（content.js）を X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "extension", "content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const html = `<!doctype html><html><head>
<title>ホーム / X</title>
<link rel="icon" href="https://abs.twimg.com/favicons/twitter.3.ico">
<style>${CSS}</style></head>
<body style="background-color: #000000;">
<header role="banner">
  <h1 role="heading"><a href="/home" aria-label="X"><div><svg id="logo" viewBox="0 0 24 24"><g><path d="M0 0h24v24H0z"></path></g></svg></div></a></h1>
  <nav aria-label="メインメニュー" role="navigation">
    <a href="/home" data-testid="AppTabBar_Home_Link" id="home"><span>ホーム</span></a>
    <button data-testid="AppTabBar_More_Menu" id="more"><span>もっと見る</span></button>
  </nav>
</header>
</body></html>`;

const dom = new JSDOM(html, {
  url: "https://x.com/home",
  runScripts: "outside-only",
  pretendToBeVisual: true,
  beforeParse(window) {
    // v1.0.6 までの背景のテーマの保存値
    window.localStorage.setItem("xct-theme", "dark");
  },
});
const w = dom.window;
const doc = w.document;

const results = [];
const check = (name, ok) => results.push([name, ok]);

(async () => {
  w.eval(SRC);
  await sleep(100);

  // ロゴ
  const logo = w.getComputedStyle(doc.getElementById("logo"));
  check("左上のロゴに青い鳥を描く", decodeURIComponent(logo.backgroundImage).includes("#1da1f2"));
  check("元の X の図形を隠す", w.getComputedStyle(doc.querySelector("#logo > g")).visibility === "hidden");

  // タブのアイコン
  const link = () => doc.querySelector('link[rel="icon"]');
  const icon = () => link().getAttribute("href");
  check("タブのアイコンを鳥に", icon().startsWith("data:image/svg+xml") && decodeURIComponent(icon()).includes("#1da1f2"));
  link().setAttribute("href", "https://abs.twimg.com/favicons/twitter-pip.3.ico");
  await sleep(50);
  check("通知ありのアイコンに変わったら、点付きの鳥に", decodeURIComponent(icon()).includes("<circle"));
  link().setAttribute("href", "https://abs.twimg.com/favicons/twitter.3.ico");
  await sleep(50);
  check("通知がなくなったら、点なしの鳥に戻す", icon().startsWith("data:image/svg+xml") && !decodeURIComponent(icon()).includes("<circle"));

  // タブの題名
  check("タブの題名の「/ X」を「/ Twitter」に", doc.title === "ホーム / Twitter");
  doc.title = "(3) 通知 / X";
  await sleep(50);
  check("画面を移って題名が変わっても「/ Twitter」に", doc.title === "(3) 通知 / Twitter");
  doc.title = "X";
  await sleep(50);
  check("題名が「X」だけのときは「Twitter」に", doc.title === "Twitter");
  doc.title = "Xユーザーのテストさん: 「X / X」";
  await sleep(50);
  check("末尾以外の X は変えない", doc.title === "Xユーザーのテストさん: 「X / X」");

  // 背景のテーマ（v1.0.7 で削除）の後片付け
  check("テーマのボタンを出さない", !doc.getElementById("xct-theme"));
  check("テーマのクラスを付けない", !doc.documentElement.className.includes("xct-theme"));
  check("テーマの保存値を消す", w.localStorage.getItem("xct-theme") === null);
  check("body の背景は X のまま", w.getComputedStyle(doc.body).backgroundColor === "rgb(0, 0, 0)");

  let fail = 0;
  for (const [name, ok] of results) {
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${name}`);
  }
  console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
  process.exit(fail ? 1 : 0);
})();
