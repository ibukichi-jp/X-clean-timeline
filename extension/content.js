// X Clean Timeline
// 1. ホームの「おすすめ / For you」タブを非表示にし、「フォロー中」を自動で選択
// 2. タイムライン上の広告（プロモーション）ポストを非表示
// 3. 左サイドバー（メインメニュー）の項目を選んで隠す（隠した項目は編集モードで元に戻せる）
// ※ 右サイドバーを消してタイムラインを広げる処理は styles.css だけで行う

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
    nav: 'header[role="banner"] nav[role="navigation"]',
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

  // ---- 3. 左サイドバー（メインメニュー）の項目を選んで隠す ----
  // 「編集」ボタンを押すと編集モードになり、項目をクリックするたびに表示/非表示が切り替わる。
  // 隠した項目は編集モード中だけ薄く表示されるので、もう一度クリックすれば元に戻せる。
  const EDITING = "xct-nav-editing";
  const NAV_STORAGE_KEY = "xct-hidden-nav";
  const NAV_EDIT_ID = "xct-nav-edit";
  // 隠せない項目（「もっと見る」は設定などへの入口なので残す）
  const NAV_KEEP = new Set(["AppTabBar_More_Menu"]);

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
    return item.getAttribute("data-testid") || item.getAttribute("href") || null;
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
    const selectors = [...hiddenNav].map((key) => {
      const attr = key.startsWith("/") ? "href" : "data-testid";
      return `${SEL.nav} > [${attr}="${key.replace(/["\\]/g, "\\$&")}"]`;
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

  renderNavStyle();

  // v1.0.3 の右サイドバー折りたたみで使っていた保存値を片付ける
  try {
    localStorage.removeItem("xct-sidebar-collapsed");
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
