// 背景のテーマ切り替えと Twitter の鳥のロゴ（content.js + styles.css）を X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "extension", "content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// X が付ける色のクラス（クラス名は X の実際のもの。content.js はこれをハッシュの計算で求める）
const X_CSS = `
.r-14lw9ot { background-color: rgba(255,255,255,1.00); }
.r-kemksi { background-color: rgba(0,0,0,1.00); }
.r-yfoy6g { background-color: rgba(21,32,43,1.00); }
.r-5zmot { background-color: rgba(0,0,0,0.65); }
.r-l5o3uw { background-color: rgba(29,155,240,1.00); }
.r-18jsvk2 { color: rgba(15,20,25,1.00); }
.r-1nao33i { color: rgba(231,233,234,1.00); }
.r-vlxjld { color: rgba(247,249,249,1.00); }
.r-1bwzh9t { color: rgba(113,118,123,1.00); }
.r-1cvl2hr { color: rgba(29,155,240,1.00); }
.r-1igl3o0 { border-bottom-color: rgba(47,51,54,1.00); }
`;

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
// bodyBg: X が body に直接書く背景色（ライト = #FFFFFF / ダークブルー = #15202B / ブラック = #000000）
const html = (bodyBg) => `<!doctype html><html><head>
<title>ホーム / X</title>
<link rel="icon" href="https://abs.twimg.com/favicons/twitter.3.ico">
<style>${X_CSS}</style><style>${CSS}</style></head>
<body style="background-color: ${bodyBg};">
<header role="banner">
  <h1 role="heading"><a href="/home" aria-label="X"><div><svg id="logo" viewBox="0 0 24 24"><g><path d="M0 0h24v24H0z"></path></g></svg></div></a></h1>
  <nav aria-label="メインメニュー" role="navigation">
    <a href="/home" data-testid="AppTabBar_Home_Link" id="home"><span>ホーム</span></a>
    <button data-testid="AppTabBar_More_Menu" id="more"><span>もっと見る</span></button>
  </nav>
</header>
<main>
  <div id="page-black" class="r-kemksi"></div>
  <div id="page-white" class="r-14lw9ot"></div>
  <div id="page-dim" class="r-yfoy6g"></div>
  <div id="header-black" class="r-5zmot"></div>
  <span id="text-light" class="r-18jsvk2">本文（ライト）</span>
  <span id="text-black" class="r-1nao33i">本文（ブラック）</span>
  <span id="text-dim" class="r-vlxjld">本文（ダークブルー）</span>
  <span id="sub-black" class="r-1bwzh9t">@user · 1時間</span>
  <a id="link" class="r-1cvl2hr">#ハッシュタグ</a>
  <button id="post" class="r-l5o3uw">ポストする</button>
  <div id="border-black" class="r-1igl3o0"></div>
</main>
</body></html>`;

async function open({ bodyBg = "#000000", stored } = {}) {
  const dom = new JSDOM(html(bodyBg), {
    url: "https://x.com/home",
    runScripts: "outside-only",
    pretendToBeVisual: true,
    beforeParse(window) {
      if (stored !== undefined) window.localStorage.setItem("xct-theme", stored);
    },
  });
  dom.window.eval(SRC);
  await sleep(100);
  return dom.window;
}

const results = [];
const check = (name, ok) => results.push([name, ok]);

const BLUE = "rgb(29, 161, 242)";
const BLACK = "rgb(0, 0, 0)";

(async () => {
  // ---- X がブラック表示のとき ----
  let w = await open();
  let doc = w.document;
  const css = (id, prop) => w.getComputedStyle(doc.getElementById(id))[prop];
  const button = () => doc.getElementById("xct-theme");
  const root = () => doc.documentElement.classList;

  check("初めは X の設定どおり（テーマのクラスなし）", !root().contains("xct-theme-dark") && !root().contains("xct-theme-blue"));
  check("初めは X の色のまま", css("page-black", "backgroundColor") === BLACK && css("text-black", "color") === "rgb(231, 233, 234)");
  check("X の表示モード（ブラック）を見分ける", root().contains("xct-src-black"));
  check("テーマのボタンを編集ボタンの前に追加", button()?.nextElementSibling?.id === "xct-nav-edit" && button().parentElement === doc.querySelector("nav"));
  check("ボタンに今のテーマを表示", button().getAttribute("aria-label") === "背景: X の設定どおり");

  // ダーク → ツイッターブルー → X の設定どおり の順に切り替わる
  button().click();
  check("1回押すとダーク", root().contains("xct-theme-dark") && w.localStorage.getItem("xct-theme") === "dark");
  check("ダーク: ブラックの背景はそのまま黒", css("page-black", "backgroundColor") === BLACK);
  check("ダーク: body の背景を黒に", w.getComputedStyle(doc.body).backgroundColor === BLACK);

  button().click();
  check("2回押すとツイッターブルー", root().contains("xct-theme-blue") && !root().contains("xct-theme-dark"));
  check("ブルー: body の背景を水色に", w.getComputedStyle(doc.body).backgroundColor === BLUE);
  check("ブルー: 画面の背景（黒）を水色に", css("page-black", "backgroundColor") === BLUE);
  check("ブルー: 半透明のヘッダーも水色に", css("header-black", "backgroundColor") === "rgba(29, 161, 242, 0.85)");
  check("ブルー: 本文の文字を黒に", css("text-black", "color") === "rgb(15, 20, 25)");
  check("ブルー: 薄い文字も読める濃さに", css("sub-black", "color") === "rgba(15, 20, 25, 0.75)");
  check("ブルー: リンクを白に", css("link", "color") === "rgb(255, 255, 255)");
  check("ブルー: 青いボタンを黒に", css("post", "backgroundColor") === "rgb(15, 20, 25)");
  check("ブルー: 区切り線を半透明の黒に", css("border-black", "borderBottomColor") === "rgba(15, 20, 25, 0.2)");
  check("ブルー: 白いボタン（ブラック表示での「フォロー」など）はそのまま", css("page-white", "backgroundColor") === "rgb(255, 255, 255)");
  check("ブルー: ボタンの表示を更新", button().getAttribute("aria-label") === "背景: ツイッターブルー");

  button().click();
  check("3回押すと X の設定どおりに戻る", !root().contains("xct-theme-blue") && css("page-black", "backgroundColor") === BLACK);
  check("X の設定どおりも保存", w.localStorage.getItem("xct-theme") === "x");

  // ロゴとタブのアイコン
  const logo = w.getComputedStyle(doc.getElementById("logo"));
  check("左上のロゴに鳥を描く", logo.backgroundImage.includes("data:image/svg+xml"));
  check("元の X の図形を隠す", w.getComputedStyle(doc.querySelector("#logo > g")).visibility === "hidden");
  const icon = () => doc.querySelector('link[rel="icon"]').getAttribute("href");
  check("タブのアイコンを鳥に", icon().startsWith("data:image/svg+xml") && decodeURIComponent(icon()).includes("#1da1f2"));
  doc.querySelector('link[rel="icon"]').setAttribute("href", "https://abs.twimg.com/favicons/twitter-pip.3.ico");
  await sleep(50);
  check("通知ありのアイコンに変わったら、点付きの鳥に", decodeURIComponent(icon()).includes("<circle"));
  doc.querySelector('link[rel="icon"]').setAttribute("href", "https://abs.twimg.com/favicons/twitter.3.ico");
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

  // X がメニューを描き直してボタンが消えても付け直す
  button().remove();
  doc.querySelector("nav").appendChild(doc.createElement("span"));
  await sleep(50);
  check("消えたテーマのボタンを付け直す", button()?.nextElementSibling?.id === "xct-nav-edit");
  w.close();

  // ---- X がライト表示のとき ----
  w = await open({ bodyBg: "#FFFFFF", stored: "dark" });
  doc = w.document;
  const css2 = (id, prop) => w.getComputedStyle(doc.getElementById(id))[prop];
  check("保存したテーマ（ダーク）を復元", doc.documentElement.classList.contains("xct-theme-dark"));
  check("X の表示モード（ライト）を見分ける", doc.documentElement.classList.contains("xct-src-light"));
  check("ライト → ダーク: 白い背景を黒に", css2("page-white", "backgroundColor") === BLACK);
  check("ライト → ダーク: 黒い文字を明るく", css2("text-light", "color") === "rgb(231, 233, 234)");
  w.close();

  // ---- X がダークブルー表示のとき ----
  w = await open({ bodyBg: "#15202B", stored: "blue" });
  doc = w.document;
  const css3 = (id, prop) => w.getComputedStyle(doc.getElementById(id))[prop];
  check("X の表示モード（ダークブルー）を見分ける", doc.documentElement.classList.contains("xct-src-dim"));
  check("ダークブルー → ブルー: 紺の背景を水色に", css3("page-dim", "backgroundColor") === BLUE);
  check("ダークブルー → ブルー: 白い文字を黒に", css3("text-dim", "color") === "rgb(15, 20, 25)");
  check("ブルー: ロゴを白い鳥に", decodeURIComponent(w.getComputedStyle(doc.getElementById("logo")).backgroundImage).includes("#ffffff"));
  w.close();

  // 保存値が壊れていても動く
  w = await open({ stored: "rainbow" });
  check("保存値が壊れていたら X の設定どおり", !w.document.documentElement.className.includes("xct-theme-") && !!w.document.getElementById("xct-theme"));
  w.close();

  let fail = 0;
  for (const [name, ok] of results) {
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${name}`);
  }
  console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
  process.exit(fail ? 1 : 0);
})();
