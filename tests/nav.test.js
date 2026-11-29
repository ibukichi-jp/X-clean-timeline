// 左サイドバー（メインメニュー）の項目を隠す機能（content.js + styles.css）を X 風の模擬 DOM 上で確かめるテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "extension", "content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "..", "extension", "styles.css"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 実際の X の HTML（2026-11-29 取得）を簡略化した構造
const html = `<!doctype html><html><head><style>${CSS}</style></head><body>
<header role="banner"><nav aria-label="メインメニュー" role="navigation">
  <a href="/home" data-testid="AppTabBar_Home_Link" id="home"><span>ホーム</span></a>
  <a href="/explore" data-testid="AppTabBar_Explore_Link" id="explore"><span>話題を検索</span></a>
  <a href="/i/grok" aria-label="Grok" id="grok"><span>Grok</span></a>
  <a href="/i/premium_sign_up" data-testid="premium-signup-tab" id="premium"><span>プレミアム</span></a>
  <button data-testid="AppTabBar_More_Menu" id="more"><span>もっと見る</span></button>
</nav></header>
</body></html>`;

async function open(stored) {
  const dom = new JSDOM(html, {
    url: "https://x.com/home",
    runScripts: "outside-only",
    pretendToBeVisual: true,
    beforeParse(window) {
      if (stored !== undefined) window.localStorage.setItem("xct-hidden-nav", stored);
    },
  });
  dom.window.eval(SRC);
  await sleep(100);
  return dom.window;
}

const results = [];
const check = (name, ok) => results.push([name, ok]);

(async () => {
  let w = await open();
  let doc = w.document;
  const display = (id) => w.getComputedStyle(doc.getElementById(id)).display;
  const opacity = (id) => w.getComputedStyle(doc.getElementById(id)).opacity;
  const editButton = () => doc.getElementById("xct-nav-edit");
  const editing = () => doc.documentElement.classList.contains("xct-nav-editing");
  const stored = () => JSON.parse(w.localStorage.getItem("xct-hidden-nav") || "[]");

  // 画面移動の代わりに、クリックされたことを記録する（編集モード中は X 側に届かないはず）
  let navigated = [];
  doc.querySelector("nav").addEventListener("click", (e) => navigated.push(e.target.closest("a, button").id));

  check("初回はすべての項目を表示", ["home", "explore", "grok", "premium", "more"].every((id) => display(id) !== "none"));
  check("編集ボタンをメニューの末尾に追加", editButton()?.parentElement === doc.querySelector("nav") && doc.querySelector("nav").lastElementChild === editButton());
  check("初めは編集モードではない", !editing() && editButton().getAttribute("aria-pressed") === "false");

  // 編集モード外のクリックは普段どおり X に届く
  doc.querySelector("#premium span").click();
  check("編集モード外のクリックはそのまま動く", navigated.includes("premium") && stored().length === 0);
  navigated = [];

  // 編集モードで項目をクリックすると隠れる
  editButton().click();
  check("編集ボタンで編集モードになる", editing() && editButton().getAttribute("aria-pressed") === "true");
  navigated = []; // 編集ボタン自体のクリックは数えない
  doc.querySelector("#premium span").click();
  doc.querySelector("#grok span").click();
  check("編集中のクリックは画面移動しない", navigated.length === 0);
  check("隠した項目を保存（data-testid / リンク先）", stored().includes("premium-signup-tab") && stored().includes("/i/grok"));
  check("編集中は隠した項目を薄く表示", display("premium") !== "none" && opacity("premium") === "0.35");
  check("隠していない項目はそのまま", opacity("home") !== "0.35");

  // 「もっと見る」は隠せない
  doc.querySelector("#more span").click();
  check("「もっと見る」は隠せない", !stored().includes("AppTabBar_More_Menu"));

  // 編集モードを終えると隠れる
  editButton().click();
  check("もう一度押すと編集モードを終える", !editing());
  check("隠した項目が消える", display("premium") === "none" && display("grok") === "none");
  check("ほかの項目は表示", display("home") !== "none" && display("explore") !== "none" && display("more") !== "none");

  // 編集モードでもう一度クリックすると元に戻る
  editButton().click();
  doc.querySelector("#grok span").click();
  w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  check("Esc で編集モードを終える", !editing());
  check("もう一度クリックすると元に戻る", display("grok") !== "none" && !stored().includes("/i/grok"));
  check("ほかの隠した項目はそのまま", display("premium") === "none");

  // X がメニューを描き直して編集ボタンが消えても付け直す
  editButton().remove();
  doc.querySelector("nav").appendChild(doc.createElement("span"));
  await sleep(50);
  check("消えた編集ボタンを付け直す", !!editButton());
  w.close();

  // 保存した状態で開くと、最初から隠れている
  w = await open(JSON.stringify(["AppTabBar_Explore_Link"]));
  check("保存した非表示の項目を復元", w.getComputedStyle(w.document.getElementById("explore")).display === "none");
  w.close();

  // 保存値が壊れていても動く
  w = await open("{broken");
  check("保存値が壊れていてもすべて表示", w.getComputedStyle(w.document.getElementById("explore")).display !== "none" && !!w.document.getElementById("xct-nav-edit"));
  w.close();

  let fail = 0;
  for (const [name, ok] of results) {
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${name}`);
  }
  console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
  process.exit(fail ? 1 : 0);
})();
