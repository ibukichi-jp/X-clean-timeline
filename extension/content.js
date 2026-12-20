// X Clean Timeline
// 1. ホームの「おすすめ / For you」タブを非表示にし、「フォロー中」を自動で選択
// 2. タイムライン上の広告（プロモーション）ポストを非表示
// 3. 左サイドバー（メインメニュー）の項目を選んで隠す（隠した項目は編集モードで元に戻せる）
// 4. X のロゴとタブのアイコンを Twitter 時代の鳥に戻し、タブの題名の「/ X」を「/ Twitter」にする
// 5. ポストのインプレッション数（表示回数）を隠す
// ※ 右サイドバーを消してタイムラインを広げる処理と、ポストの下のインプレッション数を隠す処理は styles.css で行う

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
    // 左サイドバーのメインメニュー（表示言語に左右されないよう aria-label は使わない）
    nav: ':is(header[role="banner"] nav[role="navigation"], [data-app-frame-nav] nav)',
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
      const timeline = tab.getAttribute("data-pinned-timeline");
      if (timeline === "for-you" || FOR_YOU_LABELS.has(label)) forYouTab = tab;
      else if (timeline === "following" || FOLLOWING_LABELS.has(label)) followingTab = tab;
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

  // ---- 3. 左サイドバー（メインメニュー）の項目を選んで隠す ----
  // 「編集」ボタンを押すと編集モードになり、項目をクリックするたびに表示/非表示が切り替わる。
  // 隠した項目は編集モード中だけ薄く表示されるので、もう一度クリックすれば元に戻せる。
  const EDITING = "xct-nav-editing";
  const NAV_STORAGE_KEY = "xct-hidden-nav";
  const NAV_EDIT_ID = "xct-nav-edit";
  // 隠せない項目（「もっと見る」は設定などへの入口なので残す）
  const NAV_KEEP = new Set(["AppTabBar_More_Menu"]);

  // 新しいメニューで data-testid がなくなっても、従来の保存値を引き継ぐ。
  const NAV_LEGACY_LINKS = new Map([
    ["AppTabBar_Home_Link", "/home"],
    ["AppTabBar_Explore_Link", "/explore"],
    ["AppTabBar_Notifications_Link", "/notifications"],
  ]);

  function loadHiddenNav() {
    try {
      const list = JSON.parse(localStorage.getItem(NAV_STORAGE_KEY) || "[]");
      return new Set(Array.isArray(list) ? list.filter((k) => typeof k === "string") : []);
    } catch {
      return new Set();
    }
  }

  const hiddenNav = loadHiddenNav();

  function saveHiddenNav() {
    try {
      localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify([...hiddenNav]));
    } catch {
      // 保存できなくても、このページを開いている間は切り替えが効く
    }
  }

  // 項目を見分けるキー: data-testid があればそれ、なければリンク先（Grok・履歴など）
  function navKey(item) {
    const testId = item.getAttribute("data-testid");
    const href = item.getAttribute("href");
    if (testId) return testId;
    for (const [key, path] of NAV_LEGACY_LINKS) {
      if (href === path) return key;
    }
    return href;
  }

  function navItemOf(target) {
    const item = target.closest?.(`${SEL.nav} > a, ${SEL.nav} > button`);
    if (!item || item.id === NAV_EDIT_ID) return null;
    const key = navKey(item);
    return key && !NAV_KEEP.has(key) ? { item, key } : null;
  }

  // 隠す項目は <style> で指定する（項目が描画された瞬間から効くので、一瞬見えることがない）
  const navStyle = document.createElement("style");
  navStyle.id = "xct-nav-style";

  function renderNavStyle() {
    const selectors = [...hiddenNav].filter((key) => !NAV_KEEP.has(key)).flatMap((key) => {
      const attr = key.startsWith("/") ? "href" : "data-testid";
      const selector = `${SEL.nav} > [${attr}="${key.replace(/["\\]/g, "\\$&")}"]`;
      const legacyLink = NAV_LEGACY_LINKS.get(key);
      return legacyLink ? [selector, `${SEL.nav} > a[href="${legacyLink}"]`] : [selector];
    });
    navStyle.textContent = selectors.length
      ? `html:not(.${EDITING}) :is(${selectors.join(", ")}) { display: none !important; }\n` +
        `html.${EDITING} :is(${selectors.join(", ")}) { opacity: 0.35; }`
      : "";
  }

  let navEdit = null;

  function updateNavEdit() {
    if (!navEdit) return;
    const editing = document.documentElement.classList.contains(EDITING);
    const label = editing ? "メニューの編集を終える" : "メニューの項目を編集";
    navEdit.textContent = editing ? "✓" : "✎";
    navEdit.title = editing ? `${label}（項目をクリックすると表示/非表示を切り替えます）` : label;
    navEdit.setAttribute("aria-label", label);
    navEdit.setAttribute("aria-pressed", String(editing));
  }

  function setEditing(editing) {
    document.documentElement.classList.toggle(EDITING, editing);
    updateNavEdit();
  }

  function createNavEdit() {
    const button = document.createElement("button");
    button.id = NAV_EDIT_ID;
    button.type = "button";
    button.addEventListener("click", () => {
      setEditing(!document.documentElement.classList.contains(EDITING));
    });
    return button;
  }

  // 編集モード中は、項目のクリックで画面を移動せず、表示/非表示を切り替える
  document.addEventListener(
    "click",
    (event) => {
      if (!document.documentElement.classList.contains(EDITING)) return;
      const found = navItemOf(event.target);
      if (!found) return;
      event.preventDefault();
      event.stopPropagation();
      if (hiddenNav.has(found.key)) hiddenNav.delete(found.key);
      else hiddenNav.add(found.key);
      saveHiddenNav();
      renderNavStyle();
      log("メニュー項目の表示を切り替え:", found.key, hiddenNav.has(found.key) ? "非表示" : "表示");
    },
    true,
  );

  // Esc で編集モードを終える
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.documentElement.classList.contains(EDITING)) setEditing(false);
  });

  function handleNav() {
    if (!navStyle.isConnected) document.documentElement.appendChild(navStyle);
    const nav = document.querySelector(SEL.nav);
    if (!nav) return;
    if (!navEdit) {
      navEdit = createNavEdit();
      updateNavEdit();
    }
    // X がメニューを描き直すと消えるので、そのたびに末尾へ付け直す
    if (navEdit.parentElement !== nav) nav.appendChild(navEdit);
  }

  // ---- 4. Twitter の鳥のロゴ・タブの題名 ----
  const BIRD_PATH =
    "M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z";
  const TWITTER_BLUE = "#1da1f2";

  // pip: 通知があるときに付く赤い点
  function birdSvg(color, pip = false) {
    const dot = pip ? '<circle cx="20" cy="18" r="4" fill="#f4212e" stroke="#fff" stroke-width="1.5"/>' : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${color}" d="${BIRD_PATH}"/>${dot}</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  // 左上のロゴ（ログイン後のメニュー・読み込み中の画面）。元の X の図形を隠し、背景に鳥を描く
  const LOGO = [
    'header[role="banner"] h1 a svg',
    '[data-app-frame-nav] a[aria-label="X"][href="/home"] > svg',
    "#placeholder > svg",
  ].join(", ");

  function buildLogoCss() {
    return [
      `:is(${LOGO}) > * { visibility: hidden !important; }`,
      `:is(${LOGO}) { background: url("${birdSvg(TWITTER_BLUE)}") center / contain no-repeat !important; }`,
    ].join("\n");
  }

  const logoStyle = document.createElement("style");
  logoStyle.id = "xct-logo-style";
  logoStyle.textContent = buildLogoCss();

  // タブのアイコン。X が通知の有無で差し替えるので、変わるたびに鳥へ戻す
  const FAVICON = birdSvg(TWITTER_BLUE);
  const FAVICON_PIP = birdSvg(TWITTER_BLUE, true);
  const watchedIcons = new WeakSet();
  const iconObserver = new MutationObserver(() => schedule());

  function handleFavicon() {
    for (const link of document.querySelectorAll('link[rel~="icon"]')) {
      const href = link.getAttribute("href") || "";
      if (href !== FAVICON && href !== FAVICON_PIP) {
        link.setAttribute("href", /pip/i.test(href) ? FAVICON_PIP : FAVICON);
        link.setAttribute("type", "image/svg+xml");
      }
      if (!watchedIcons.has(link)) {
        watchedIcons.add(link);
        iconObserver.observe(link, { attributes: true, attributeFilter: ["href"] });
      }
    }
  }

  // タブの題名（例:「ホーム / X」→「ホーム / Twitter」）。X は画面を移るたびに題名を書き直すので、そのたびに直す
  function handleTitle() {
    const title = document.title;
    const fixed = title === "X" ? "Twitter" : title.replace(/ \/ X$/, " / Twitter");
    if (fixed !== title) document.title = fixed;
  }

  function handleBrand() {
    if (!logoStyle.isConnected) document.documentElement.appendChild(logoStyle);
    handleFavicon();
    handleTitle();
  }

  // ---- 5. インプレッション数 ----
  // タイムラインのポストの下にある数（アナリティクスへのリンク）は styles.css で隠す。
  // ここでは、開いたポストの日時の横に出る「1.2万 件の表示」を隠す
  const VIEW_LABELS = new Set(["件の表示", "Views", "View"]);
  // 開いたポスト（タイムラインのポストと違い tabindex="-1" が付く）
  const FOCAL_TWEET = `${SEL.tweet}[tabindex="-1"]`;

  function handleViews() {
    for (const article of document.querySelectorAll(FOCAL_TWEET)) {
      for (const span of article.querySelectorAll("span")) {
        if (span.children.length > 0 || !VIEW_LABELS.has(labelOf(span))) continue;
        if (span.closest(SEL.labelExclude) || inQuotedPost(span, article)) continue;
        // 数とラベルをまとめた枠を隠す。日時まで含む大きな枠だったら、ラベルだけを隠す
        const box = span.closest("div");
        const target = box && article.contains(box) && !box.querySelector("time") ? box : span;
        if (target.classList.contains(HIDDEN)) continue;
        target.classList.add(HIDDEN);
        target.dataset.xctReason = "views";
        // 日時との間の「·」も隠す
        const sep = target.previousElementSibling;
        if (sep && labelOf(sep) === "·") sep.classList.add(HIDDEN);
        log("インプレッション数を非表示");
      }
    }
  }

  renderNavStyle();

  // 以前のバージョンで使っていた保存値を片付ける
  // （v1.0.3 の右サイドバー折りたたみ、v1.0.5〜1.0.6 の背景のテーマ）
  try {
    localStorage.removeItem("xct-sidebar-collapsed");
    localStorage.removeItem("xct-theme");
  } catch {
    // 何もしない
  }

  // ---- 監視 ----
  let scheduled = false;
  let warned = false;

  function run() {
    scheduled = false;
    try {
      handleTabs();
      handleAds();
      handleNav();
      handleBrand();
      handleViews();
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
