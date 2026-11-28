// X Clean Timeline
// 1. ホームの「おすすめ / For you」タブを非表示にし、「フォロー中」を自動で選択
// 2. タイムライン上の広告（プロモーション）ポストを非表示

(() => {
  "use strict";

  // ---- 設定 ----
  // true にすると、隠したポストとその理由を DevTools のコンソールに出す
  const DEBUG = false;

  // 「おすすめ」タブのラベル（表示言語ごと）
  const FOR_YOU_LABELS = new Set(["おすすめ", "For you"]);
  // 「フォロー中」タブのラベル
  const FOLLOWING_LABELS = new Set(["フォロー中", "Following"]);
  // 広告ポストに付くラベル
  const AD_LABELS = new Set(["広告", "プロモーション", "Ad", "Promoted"]);
  // 「comic.jpからの広告」「Ad from ○○」のような形のラベル
  const AD_LABEL_PATTERNS = [/からの広告$/, /^Ad from /i, /^Promoted by /i];

  // X の DOM のセレクタ（X の仕様変更で壊れたらここを直す）
  const SEL = {
    tab: '[role="tablist"] [role="tab"]',
    tweet: 'article[data-testid="tweet"]',
    cell: '[data-testid="cellInnerDiv"]',
    placement: '[data-testid="placementTracking"]',
    pixel: '[data-testid="top-impression-pixel"]',
    userName: '[data-testid="User-Name"]',
    // 広告ラベルを探すときに除外する場所（本文・表示名・リンクカード・動画）
    labelExclude:
      '[data-testid="tweetText"], [data-testid="User-Name"], [data-testid="card.wrapper"], [data-testid="videoPlayer"]',
  };

  // 広告ラベルは遅れて描画されることがあるので、広告でないと判定したポストも
  // 初めて見てからこの時間（ミリ秒）までは判定し直す
  const RECHECK_MS = 4000;
  // 「フォロー中」を自動でクリックする最短間隔（ミリ秒）
  const CLICK_INTERVAL_MS = 2000;

  const HIDDEN = "xct-hidden";
  const TAG = "[X Clean Timeline]";

  const log = (...args) => DEBUG && console.debug(TAG, ...args);

  const isHome = () => location.pathname === "/home" || location.pathname === "/";

  const labelOf = (el) => (el.textContent || "").trim();

  // ---- 1. おすすめタブ ----
  let lastClick = -Infinity;

  function handleTabs() {
    if (!isHome()) return;

    let forYouTab = null;
    let followingTab = null;
    for (const tab of document.querySelectorAll(SEL.tab)) {
      const label = labelOf(tab);
      if (FOR_YOU_LABELS.has(label)) forYouTab = tab;
      else if (FOLLOWING_LABELS.has(label)) followingTab = tab;
    }

    // 切り替え先が見つからないときは何もしない（タブだけ消えて戻れなくなるのを防ぐ）
    if (!forYouTab || !followingTab) return;

    // おすすめが選ばれていたらフォロー中に切り替える（クリックし続けないよう間隔をあける）
    const now = performance.now();
    if (forYouTab.getAttribute("aria-selected") === "true" && now - lastClick > CLICK_INTERVAL_MS) {
      lastClick = now;
      followingTab.click();
      log("「フォロー中」に切り替え");
    }

    // タブの外枠（role="presentation"）ごと隠す。外枠がフォロー中まで含むならタブだけを隠す
    let wrapper = forYouTab.closest('[role="presentation"]') || forYouTab;
    if (wrapper.contains(followingTab)) wrapper = forYouTab;
    wrapper.classList.add(HIDDEN);
  }

  // ---- 2. 広告ポスト ----
  function isAdLabel(text) {
    if (AD_LABELS.has(text)) return true;
    return AD_LABEL_PATTERNS.some((re) => re.test(text));
  }

  // 引用ポスト（ポスト内に入れ子になった、表示名を持つリンク）の中かどうか
  function inQuotedPost(el, article) {
    const link = el.closest('div[role="link"]');
    return !!link && article.contains(link) && !!link.querySelector(SEL.userName);
  }

  // 広告なら隠す理由の文字列を、広告でなければ null を返す
  function adReason(article, cell) {
    // 広告ポストは、広告計測用の要素（placementTracking）に外側から包まれている
    if (article.closest(SEL.placement)) return "placementTracking";

    // 計測用ピクセルは、ポストの外側（同じセル内）にある場合だけ広告とみなす
    const pixel = cell !== article && cell.querySelector(SEL.pixel);
    if (pixel && !article.contains(pixel)) return "impression-pixel";

    // 本文・表示名・カード・動画・引用ポスト以外にある「広告」ラベルを探す
    // （「x.comからの広告」は <a>、「yahoo.co.jpからの広告」は <button>、「広告」は <span> で表示される）
    for (const el of article.querySelectorAll("span, a, button")) {
      if (el.tagName !== "BUTTON" && el.children.length > 0) continue;
      const text = labelOf(el);
      if (!isAdLabel(text)) continue;
      if (el.closest(SEL.labelExclude) || inQuotedPost(el, article)) continue;
      return `label:${text}`;
    }
    return null;
  }

  // ポストを初めて見た時刻（セルが別ポストに再利用されても判定し直せるよう、ポスト単位で持つ）
  const firstSeen = new WeakMap();

  function handleAds() {
    const now = performance.now();
    for (const article of document.querySelectorAll(SEL.tweet)) {
      const cell = article.closest(SEL.cell) || article;
      if (cell.classList.contains(HIDDEN)) continue;

      let seen = firstSeen.get(article);
      if (seen === undefined) firstSeen.set(article, (seen = now));
      if (now - seen > RECHECK_MS) continue; // 十分待っても広告ではなかった

      const reason = adReason(article, cell);
      if (!reason) continue;

      cell.classList.add(HIDDEN);
      cell.dataset.xctReason = reason; // DevTools の「要素」タブで隠した理由を確認できる
      log("広告を非表示:", reason, article.querySelector(SEL.userName)?.textContent);
    }
  }

  // ---- 監視 ----
  let scheduled = false;
  let warned = false;

  function run() {
    scheduled = false;
    try {
      handleTabs();
      handleAds();
    } catch (e) {
      // 毎フレーム同じエラーが流れないよう、警告は1回だけ出す
      if (!warned) {
        warned = true;
        console.warn(TAG, "エラーが起きました。X の仕様変更の可能性があります。", e);
      }
    }
  }

  // DOM の変化をまとめて、描画の直前に1回だけ処理する
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(run);
  }

  // document_start の時点では body がないので、ルート要素から監視する
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  schedule();
})();
