// content.js を X 風の模擬 DOM 上で動かすテスト
// 実行: npm test
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, "..", "extension", "content.js"), "utf8");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const header = (name, extra = "") =>
  `<div data-testid="User-Name"><span>${name}</span><span>@user</span></div>${extra}`;
const tweet = ({ name = "普通の人", text = "こんにちは", extra = "", body = "" } = {}) =>
  `<article data-testid="tweet">${header(name, extra)}<div data-testid="tweetText"><span>${text}</span></div>${body}</article>`;
const cell = (id, inner) => `<div data-testid="cellInnerDiv" id="${id}">${inner}</div>`;

const html = `<!doctype html><html><head></head><body>
<div role="tablist">
  <div role="presentation"><a role="tab" id="foryou" aria-selected="true"><span>おすすめ</span></a></div>
  <div role="presentation"><a role="tab" id="following" aria-selected="false"><span>フォロー中</span></a></div>
</div>
<div id="list">
${cell("normal", tweet())}
${cell("nameAd", tweet({ name: "Ad" }))}
${cell("nameEmoji", tweet({ name: "広告" }) .replace("<span>広告</span>", "<span>広告</span><img alt='🎉'>"))}
${cell("textAd", tweet({ text: "広告" }))}
${cell("cardAd", tweet({ body: `<div data-testid="card.wrapper"><span>Ad</span></div>` }))}
${cell("videoAd", tweet({ body: `<div data-testid="videoPlayer"><span>Ad</span></div>` }))}
${cell("quoteAd", tweet({ body: `<div role="link">${header("広告")}<div><span>引用本文</span></div></div>` }))}
${cell("videoPlacement", tweet({ body: `<div data-testid="placementTracking"><video></video></div>` }))}
${cell("pixelInside", tweet({ body: `<div data-testid="top-impression-pixel"></div>` }))}
${cell("labelAd", tweet({ extra: `<div><span>広告</span></div>` }))}
${cell("fromAd", tweet({ extra: `<div><span>comic.jpからの広告</span></div>` }))}
${cell("enAd", tweet({ extra: `<button><span>Promoted</span></button>` }))}
${cell("placementAd", `<div data-testid="placementTracking">${tweet()}</div>`)}
${cell("pixelAd", `<div data-testid="top-impression-pixel"></div>${tweet()}`)}
${/* ---- 実際の X の HTML（2026-11-28 取得）を簡略化した構造 ---- */ ""}
${cell("realAdLink", `<div><div><div data-testid="placementTracking"><div data-testid="top-impression-pixel"><div data-testid="placementTracking"><div></div></div></div>${tweet({ body: `<div data-testid="card.spineClickTarget"><div data-testid="card.wrapper"><div data-testid="placementTracking"><div data-testid="videoPlayer"></div></div></div><div><div><a href="#">x.comからの広告</a></div></div></div>` })}</div></div></div>`)}
${cell("realAdButton", `<div><div><div data-testid="placementTracking"><div data-testid="top-impression-pixel"></div>${tweet({ body: `<div data-testid="card.spineClickTarget"><div data-testid="card.wrapper"><span>スライド1/10 - カルーセル</span></div><div><div><button>yahoo.co.jpからの広告</button></div></div></div>` })}</div></div></div>`)}
${cell("realAdSpan", `<div><div><div data-testid="placementTracking"><div data-testid="top-impression-pixel"></div>${tweet({ extra: `<div><div><div><span>広告</span></div><button data-testid="caret"></button></div></div>` })}</div></div></div>`)}
${cell("labelOnlyLink", tweet({ body: `<div data-testid="card.spineClickTarget"><div data-testid="card.wrapper"></div><div><a href="#">x.comからの広告</a></div></div>` }))}
${cell("labelOnlyButton", tweet({ body: `<div><button>yahoo.co.jpからの広告</button></div>` }))}
${cell("organicVideo", tweet({ body: `<div data-testid="tweetPhoto"><div data-testid="placementTracking"><div data-testid="videoPlayer"><span>0:14</span></div></div></div>` }))}
${cell("organicQuote", tweet({ body: `<div><span>引用</span><div tabindex="0" role="link"><div data-testid="User-Name"><span>広告</span></div><div data-testid="tweetText"><span>Ad</span></div></div></div>` }))}
${cell("textLinkAd", tweet({ text: `<a href="#">広告</a>` }))}
${cell("lateAd", tweet())}
${cell("tooLateAd", tweet())}
</div></body></html>`;

(async () => {
  const dom = new JSDOM(html, { url: "https://x.com/home", runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  const doc = window.document;

  // X のタブ切り替えを真似る
  let clicks = 0;
  doc.getElementById("following").addEventListener("click", () => {
    clicks++;
    doc.getElementById("foryou").setAttribute("aria-selected", "false");
    doc.getElementById("following").setAttribute("aria-selected", "true");
  });

  window.eval(SRC);
  await sleep(100);

  // 1秒後: ラベルが遅れて描画される広告（判定されるべき）
  await sleep(900);
  doc.querySelector("#lateAd [data-testid='User-Name']").insertAdjacentHTML("afterend", "<div><span>広告</span></div>");
  // 5秒後: 4秒の打ち切りを超えて描画される広告（既知の制限: 判定されない）
  await sleep(4100);
  doc.querySelector("#tooLateAd [data-testid='User-Name']").insertAdjacentHTML("afterend", "<div><span>広告</span></div>");
  // 新しいセルが追加された場合（判定されるべき）
  doc.getElementById("list").insertAdjacentHTML("beforeend", cell("newAd", tweet({ extra: `<div><span>Ad</span></div>` })));
  await sleep(200);

  const hidden = (id) => doc.getElementById(id).classList.contains("xct-hidden");
  const reason = (id) => doc.getElementById(id).dataset.xctReason || "";
  const expect = {
    normal: false, nameAd: false, nameEmoji: false, textAd: false, cardAd: false, videoAd: false,
    quoteAd: false, videoPlacement: false, pixelInside: false,
    labelAd: true, fromAd: true, enAd: true, placementAd: true, pixelAd: true, lateAd: true, newAd: true,
    tooLateAd: false, // 既知の制限
    realAdLink: true, realAdButton: true, realAdSpan: true, labelOnlyLink: true, labelOnlyButton: true,
    organicVideo: false, organicQuote: false, textLinkAd: false,
  };

  let fail = 0;
  for (const [id, want] of Object.entries(expect)) {
    const got = hidden(id);
    const ok = got === want;
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${id.padEnd(15)} 期待:${want ? "隠す" : "表示"} 結果:${got ? "隠す" : "表示"} ${reason(id)}`);
  }

  const forYouWrapperHidden = doc.getElementById("foryou").parentElement.classList.contains("xct-hidden");
  const followingHidden = doc.getElementById("following").closest(".xct-hidden") !== null;
  const tabChecks = [
    ["おすすめタブの外枠を隠す", forYouWrapperHidden],
    ["フォロー中タブは隠さない", !followingHidden],
    ["フォロー中へ1回だけ切り替え", clicks === 1],
  ];
  for (const [name, ok] of tabChecks) {
    if (!ok) fail++;
    console.log(`${ok ? "OK  " : "NG  "} ${name}${name.includes("切り替え") ? ` (クリック回数 ${clicks})` : ""}`);
  }
  console.log(fail ? `\n${fail} 件失敗` : "\nすべて成功");
  window.close();
  process.exit(fail ? 1 : 0);
})();
