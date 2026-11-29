// X Clean Timeline
// 1. ホームの「おすすめ / For you」タブを非表示にし、「フォロー中」を自動で選択
// 2. タイムライン上の広告（プロモーション）ポストを非表示
// 3. 左サイドバー（メインメニュー）の項目を選んで隠す（隠した項目は編集モードで元に戻せる）
// 4. 背景のテーマ（X の設定どおり / ダーク）を左メニューのボタンで切り替える
// 5. X のロゴとタブのアイコンを Twitter 時代の鳥に戻し、タブの題名の「/ X」を「/ Twitter」にする
// 6. ポストのインプレッション数（表示回数）を隠す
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
    if (!item || item.id.startsWith("xct-")) return null; // この拡張機能が足したボタン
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
    if (!themeButton) {
      themeButton = createThemeButton();
      updateThemeButton();
    }
    // X がメニューを描き直すと消えるので、そのたびに末尾へ付け直す（テーマ → 編集 の順）
    if (themeButton.parentElement !== nav || navEdit.parentElement !== nav || navEdit.previousElementSibling !== themeButton) {
      nav.append(themeButton, navEdit);
    }
  }

  // ---- 4. 背景のテーマ ----
  // X（React Native for Web）は色をクラスで指定し、クラス名は「プロパティ名 + 値」のハッシュで決まる
  // （例: r-kemksi = background-color: rgba(0,0,0,1.00)）。同じ計算でクラス名を求め、色を上書きする。
  const THEME_KEY = "xct-theme";
  const THEME_ID = "xct-theme";
  const THEME_NAMES = { x: "X の設定どおり", dark: "ダーク" };
  const THEME_ORDER = ["x", "dark"];

  // X の3つの表示モード（ライト / ダークブルー / ブラック）が使う色
  const X_PALETTES = {
    light: {
      bg: [255, 255, 255], header: [255, 255, 255, 0.85], text: [15, 20, 25], sub: [83, 100, 113],
      surface: [[247, 249, 249], [239, 243, 244]], border: [[239, 243, 244], [207, 217, 222]],
    },
    dim: {
      bg: [21, 32, 43], header: [21, 32, 43, 0.75], text: [247, 249, 249], sub: [139, 152, 165],
      surface: [[30, 39, 50], [39, 51, 64]], border: [[56, 68, 77], [66, 83, 100]],
    },
    black: {
      bg: [0, 0, 0], header: [0, 0, 0, 0.65], text: [231, 233, 234], sub: [113, 118, 123],
      surface: [[22, 24, 28], [32, 35, 39]], border: [[47, 51, 54], [51, 54, 57]],
    },
  };
  // X のアクセントカラー（リンク・ポストするボタンなど）と、ボタンにカーソルを乗せたときの色
  const X_ACCENT = [29, 155, 240];
  const X_ACCENT_HOVER = [26, 140, 216];

  // テーマごとの置き換え先の色
  const THEME_COLORS = {
    dark: {
      bg: "#000000", header: "rgba(0, 0, 0, 0.65)", surface: "#16181c", text: "#e7e9ea", sub: "#71767b",
      border: "#2f3336", accent: "#1da1f2", accentBg: "#1da1f2", accentBgHover: "#1a91da",
    },
  };

  const BORDER_PROPS = ["borderColor", "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor"];

  // React Native for Web がクラス名に使うハッシュ（murmurhash2, seed 1）
  function murmurhash2(str, seed) {
    const mul = (a) => (a & 0xffff) * 0x5bd1e995 + ((((a >>> 16) * 0x5bd1e995) & 0xffff) << 16);
    let l = str.length;
    let h = seed ^ l;
    let i = 0;
    while (l >= 4) {
      let k =
        (str.charCodeAt(i) & 0xff) |
        ((str.charCodeAt(i + 1) & 0xff) << 8) |
        ((str.charCodeAt(i + 2) & 0xff) << 16) |
        ((str.charCodeAt(i + 3) & 0xff) << 24);
      k = mul(k);
      k ^= k >>> 24;
      k = mul(k);
      h = mul(h) ^ k;
      l -= 4;
      i += 4;
    }
    if (l === 3) h ^= (str.charCodeAt(i + 2) & 0xff) << 16;
    if (l >= 2) h ^= (str.charCodeAt(i + 1) & 0xff) << 8;
    if (l >= 1) {
      h ^= str.charCodeAt(i) & 0xff;
      h = mul(h);
    }
    h ^= h >>> 13;
    h = mul(h);
    h ^= h >>> 15;
    return h >>> 0;
  }

  const rgba = ([r, g, b, a = 1]) => `rgba(${r},${g},${b},${a.toFixed(2)})`;
  const xClass = (prop, color) => "r-" + murmurhash2(prop + rgba(color), 1).toString(36);
  const kebab = (prop) => prop.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

  // テーマ × X の表示モードごとに、色の上書きルールを作る
  function buildThemeCss() {
    const rules = [];
    for (const [theme, to] of Object.entries(THEME_COLORS)) {
      rules.push(`html.xct-theme-${theme} body { background-color: ${to.bg} !important; }`);
      for (const [src, from] of Object.entries(X_PALETTES)) {
        const pairs = [
          [["backgroundColor"], from.bg, to.bg],
          [["backgroundColor"], from.header, to.header],
          ...from.surface.map((c) => [["backgroundColor"], c, to.surface]),
          [["backgroundColor"], X_ACCENT, to.accentBg],
          [["backgroundColor"], X_ACCENT_HOVER, to.accentBgHover],
          [["color"], from.text, to.text],
          [["color"], from.sub, to.sub],
          [["color"], X_ACCENT, to.accent],
          ...from.border.map((c) => [BORDER_PROPS, c, to.border]),
          [BORDER_PROPS, X_ACCENT, to.accent],
        ];
        const scope = `html.xct-theme-${theme}.xct-src-${src}`;
        for (const [props, color, value] of pairs) {
          for (const prop of props) {
            rules.push(`${scope} .${xClass(prop, color)} { ${kebab(prop)}: ${value} !important; }`);
          }
        }
      }
    }
    return rules.join("\n");
  }

  function loadTheme() {
    try {
      const theme = localStorage.getItem(THEME_KEY);
      return THEME_ORDER.includes(theme) ? theme : "x";
    } catch {
      return "x";
    }
  }

  let theme = loadTheme();

  function applyTheme() {
    const root = document.documentElement;
    for (const t of THEME_ORDER) root.classList.toggle(`xct-theme-${t}`, t === theme && t !== "x");
  }

  // 今の X の表示モード。X が body に直接書く背景色で見分ける（上書きした色は style 属性に出ない）
  function xSourceTheme() {
    const color = document.body?.style.backgroundColor || "";
    const [r, g, b] = (color.match(/\d+/g) || []).map(Number);
    if (r === 21 && g === 32 && b === 43) return "dim";
    if (r === 0 && g === 0 && b === 0) return "black";
    return "light";
  }

  let themeButton = null;

  function updateThemeButton() {
    if (!themeButton) return;
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
    const label = `背景: ${THEME_NAMES[theme]}`;
    themeButton.textContent = "◐";
    themeButton.title = `${label}（クリックで「${THEME_NAMES[next]}」に切り替え）`;
    themeButton.setAttribute("aria-label", label);
    themeButton.dataset.theme = theme;
  }

  function createThemeButton() {
    const button = document.createElement("button");
    button.id = THEME_ID;
    button.type = "button";
    button.addEventListener("click", () => {
      theme = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch {
        // 保存できなくても、このページを開いている間は切り替えが効く
      }
      applyTheme();
      updateThemeButton();
      log("背景のテーマを切り替え:", theme);
    });
    return button;
  }

  // ---- 5. Twitter の鳥のロゴ ----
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
  const LOGO = ['header[role="banner"] h1 a svg', "#placeholder > svg"].join(", ");

  function buildLogoCss() {
    return [
      `:is(${LOGO}) > * { visibility: hidden !important; }`,
      `:is(${LOGO}) { background: url("${birdSvg(TWITTER_BLUE)}") center / contain no-repeat !important; }`,
    ].join("\n");
  }

  const themeStyle = document.createElement("style");
  themeStyle.id = "xct-theme-style";
  themeStyle.textContent = buildLogoCss() + "\n" + buildThemeCss();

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

  function handleTheme() {
    if (!themeStyle.isConnected) document.documentElement.appendChild(themeStyle);
    const root = document.documentElement;
    const src = xSourceTheme();
    for (const s of Object.keys(X_PALETTES)) root.classList.toggle(`xct-src-${s}`, s === src);
    handleFavicon();
    handleTitle();
  }

  // ---- 6. インプレッション数 ----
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
  applyTheme();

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
      handleTheme();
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
