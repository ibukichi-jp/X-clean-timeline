// 新しいホーム画面の構造を、実際の投稿や個人情報を含まない HTML で再現。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const load = (file) => fs.readFileSync(path.join(__dirname, "..", "extension", file), "utf8");
const html = `<!doctype html><style>${load("styles.css")}</style>
<div data-app-frame>
  <div data-app-frame-nav>
    <a aria-label="X" href="/home"><svg id="logo"><path id="x-mark"></path></svg></a>
    <nav>
      <a href="/explore" id="explore"><span>話題を検索</span></a>
      <button aria-haspopup="menu" id="more">その他のメニュー項目</button>
    </nav>
  </div>
  <div id="layout" style="display:grid;grid-template-columns:600px 1fr">
    <main>
      <div role="tablist">
        <button id="for-you" role="tab" data-pinned-timeline="for-you" aria-selected="true">おすすめポスト</button>
        <button id="following" role="tab" data-pinned-timeline="following" aria-selected="false">フォロー中のポスト</button>
      </div>
      <ul data-virtualized>
        <li id="organic" data-key="tweet-100"><div role="article">
          <article role="none"><span>広告</span>
            <div role="group">
              <div data-engagement-action="like">
                <button aria-pressed="false" id="like"><span id="count">
                  <svg id="like-icon"><use id="heart" href="#icon-heart"></use></svg>12
                </span></button>
              </div>
              <div data-engagement-action="reply"><button><svg><use id="reply-icon" href="#icon-reply"></use></svg></button></div>
            </div>
          </article>
        </div></li>
        <li id="ad" data-key="promoted-tweet-200-1"><div role="article">例からの広告</div></li>
      </ul>
      <aside id="inner-aside">本文内の補足</aside>
    </main>
    <aside id="sidebar">右サイドバー</aside>
  </div>
</div>
<aside id="outside">タイムラインの外</aside>`;

(async () => {
  const { window } = new JSDOM(html, {
    url: "https://x.com/home",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  try {
    const el = (id) => window.document.getElementById(id);
    const style = (id) => window.getComputedStyle(el(id));
    let clicks = 0;
    el("following").addEventListener("click", () => clicks++);
    window.localStorage.setItem("xct-hidden-nav", JSON.stringify(["AppTabBar_Explore_Link"]));
    window.eval(load("content.js"));
    await new Promise((resolve) => window.requestAnimationFrame(resolve));

    assert.equal(clicks, 1, "フォロー中へ切り替える");
    assert.equal(style("for-you").display, "none");
    assert.notEqual(style("following").display, "none");

    assert.equal(style("ad").display, "none");
    assert.notEqual(style("organic").display, "none", "本文が「広告」でも通常ポストは隠さない");
    el("ad").setAttribute("data-key", "tweet-300");
    assert.notEqual(style("ad").display, "none", "リスト項目が通常ポストに再利用されたら隠さない");

    assert.equal(style("sidebar").display, "none");
    assert.equal(style("layout").gridTemplateColumns, "minmax(0px, 1fr)");
    assert.notEqual(style("inner-aside").display, "none");
    assert.notEqual(style("outside").display, "none");

    assert.equal(style("explore").display, "none", "旧レイアウトの保存値を引き継ぐ");
    el("xct-nav-edit").click();
    assert.equal(style("explore").opacity, "0.35");
    el("explore").querySelector("span").click();
    el("more").click();
    el("xct-nav-edit").click();
    assert.notEqual(style("explore").display, "none");
    assert.notEqual(style("more").display, "none");
    assert.deepEqual(JSON.parse(window.localStorage.getItem("xct-hidden-nav")), []);

    assert.equal(style("x-mark").visibility, "hidden");
    assert.match(style("logo").background, /data:image\/svg\+xml/);
    assert.equal(style("heart").visibility, "hidden");
    assert.match(style("like-icon").getPropertyValue("mask"), /data:image\/svg\+xml/);
    assert.notEqual(style("reply-icon").visibility, "hidden");
    assert.notEqual(style("like-icon").backgroundColor, "rgb(255, 172, 51)");
    el("like").setAttribute("aria-pressed", "true");
    assert.equal(style("like-icon").backgroundColor, "rgb(255, 172, 51)");
    assert.equal(style("count").color, "rgb(255, 172, 51)");
    console.log("新しいホーム画面のテスト: すべて成功");
  } finally {
    window.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
