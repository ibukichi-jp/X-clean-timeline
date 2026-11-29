# X Clean Timeline

X(Twitter)の「おすすめ」タブを非表示にし、タイムラインの広告ポストを隠すChrome拡張機能です。

## インストール方法

1. このリポジトリを `git clone` するか、GitHub の「Code」→「Download ZIP」で取得して展開する
   （フォルダ名は `X-clean-timeline`。ZIP の場合は `X-clean-timeline-main`）
2. Chromeで `chrome://extensions` を開く
3. 右上の「デベロッパー モード」をオンにする
4. 「パッケージ化されていない拡張機能を読み込む」をクリックし、手順1のフォルダの中の **`extension` フォルダ** を選ぶ
5. x.com を開く（開いていた場合は再読み込み）

> v1.0.0 から更新した場合: 拡張機能のファイルは `extension` フォルダに移りました。
> `chrome://extensions` で古い拡張機能を削除し、`extension` フォルダを読み込み直してください。

## 動作

- ホームの「おすすめ」タブを隠し、「フォロー中」を自動で選択します
- 「広告」「プロモーション」「Ad」「Promoted」「〇〇からの広告」などのラベルが付いたポストを隠します
- 右サイドバーの検索ボックス以外（Premium の宣伝・本日のニュース・トレンド・おすすめユーザー・フッター）を隠します
  （`extension/styles.css`。サイドバーに検索ボックスがないページでは何も隠しません）
- 画面右上のボタン（🔍 / »）で右サイドバーを折りたためます。畳んでいる間はタイムラインが広がります
  （初期状態は畳んだ状態。開くと検索欄にカーソルが移ります。状態はブラウザに保存されます）
- X の表示言語が **日本語または英語** のときのみ動作します
- 「おすすめ」を一時的に見たいときは、`chrome://extensions` でこの拡張機能をオフにしてください

## フォルダ構成

```
X-clean-timeline/
├── extension/          Chrome で読み込む拡張機能本体
│   ├── manifest.json
│   ├── content.js
│   └── styles.css
├── tests/
│   ├── content.test.js テスト（広告・タブ）
│   ├── sidebar.test.js テスト（右サイドバー）
│   └── sidebar-toggle.test.js テスト（右サイドバーの折りたたみ）
├── package.json        テスト用（拡張機能の動作には不要）
└── .node-version       テストに使う Node.js のバージョン
```

テスト用の `node_modules` には、Chrome が読み込みを拒否するファイル（名前が `_` で始まるもの）が含まれます。
そのため、拡張機能本体は `extension` フォルダに分けています。リポジトリ全体ではなく `extension` フォルダを読み込んでください。

## うまく動かないとき

XはページのHTML構造をよく変更します。動かなくなったら次を確認してください。

- DevTools（F12）のコンソールに `[X Clean Timeline]` の警告が出ていないか
- 隠されたポストの要素には `data-xct-reason` 属性が付き、隠した理由（`placementTracking`、`impression-pixel`、`label:広告` など）が分かります
- `extension/content.js` 冒頭の `DEBUG` を `true` にすると、隠したポストと理由がコンソールに出ます

直すときは、`extension/content.js` 冒頭のラベル一覧や `SEL` のセレクタを実際のページ（右クリック →「検証」）と見比べて修正してください。
コードを変更したら `chrome://extensions` で拡張機能の再読み込みボタンを押します。

## テスト

X の画面構造を真似た HTML の上で `extension/content.js` を動かし、広告の判定とタブの処理を確かめます。
右サイドバーについては、`extension/styles.css` のルールで正しい要素だけが隠れるかを確かめます。

Node.js **26.13.1** が必要です（`.node-version` で指定しています）。
[fnm](https://github.com/Schniz/fnm) を `--use-on-cd` 付きで設定していれば、このフォルダに移動したときに自動で切り替わります。

```sh
npm install
npm test
```

X の画面構造が変わってセレクタを直したときは、`tests/content.test.js` や `tests/sidebar.test.js` の模擬 HTML も実際のページに合わせて更新してください。
