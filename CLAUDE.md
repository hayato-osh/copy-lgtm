# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

Copy LGTMは、Plasmoフレームワークで構築されたChrome拡張機能です。GitHubのプルリクエストページに「Copy LGTM」ボタンを追加し、クリックするとランダムなLGTM（Looks Good To Me）画像をPRレビューコメントのテキストエリアに挿入します。

## コアアーキテクチャ

### Plasmoフレームワーク
- Chrome拡張機能開発用のPlasmoフレームワークで構築
- manifest v3アーキテクチャを使用
- コンテンツスクリプトがGitHub PRページにUIを注入
- バックグラウンドスクリプトがAPI呼び出しとデータ取得を処理
- `@plasmohq/storage`を使用した永続的なデータ保存
- `@plasmohq/messaging`を使用したコンテンツスクリプトとバックグラウンド間の通信

### 主要コンポーネント

**コンテンツスクリプト** (`src/contents/github-pr.tsx`):
- `https://github.com/*`にマッチするGitHub PRページに注入される
- PRの差分ページ（旧UI: `/pull/N/files`、新UI: `/pull/N/changes`）でのみ動作する
- `getInlineAnchorList`でボタンの挿入位置を決める。新UI: `button[class*="ReviewMenuButton"]`（ラベルは "Submit review" / "Submit comments"）の直後、旧UI: `.pr-toolbar > .diffbar > .pr-review-tools`の直後
- 主な機能：ランダムなLGTM画像をPRレビューのテキストエリアにコピー
- ユーザー設定に基づいて「Approve」ラジオボタンを自動選択（オプション）
- 画像の候補の決め方（カスタムURL → 配信中の一覧 → 同梱の一覧）はこのファイルの`loadImageUrls`だけが持つ

**レビューフォームの DOM 操作** (`src/github/reviewForm.ts`):
- GitHub のセレクタ（新旧UI）はすべてここに置く。ボタンの置き場所・フォームを開くボタン・textarea・Approve ラジオ
- `src/contents/`に置くと Plasmo が content script として扱うので、content script 以外のモジュールはここや`src/lib/`に置く

**バックグラウンドメッセージハンドラー** (`src/background/messages/getImages.ts`):
- `${PLASMO_PUBLIC_IMAGES_JSON}/imageUrls.json`（GitHubのraw URL）を取得して、中身をそのまま返す（取れなければ`null`）
- 検証と同梱の`images/imageUrls.json`へのフォールバックは content script 側で行う

**ポップアップ** (`src/popup/index.tsx`):
- 拡張機能の設定UI。ポップアップでしか使わない要素とスタイルは`src/popup/`に置く（共有コンポーネントは持たない）
- 最大8個のカスタムLGTM画像URLをユーザーが設定可能
- LGTM画像コピー時に自動的に「Approve」を選択するトグル
- `@plasmohq/storage/hook`を使用した永続的なストレージ

### 画像管理

LGTM画像はこのリポジトリの`images/`ディレクトリにコミットし、`https://raw.githubusercontent.com/hayato-osh/copy-lgtm/main/images/` から配信する（Firebase Storageは課金プランの都合で廃止）。

**生成スクリプト** (`scripts/generateImages.mts`、Node 22.6+ の型ストリップで実行、ts-node 不要):
- Pixabay APIから画像を取得
- Sharpライブラリで画像に「LGTM」を合成し、1280x720のJPEGにする
- `images/<pixabayId>.jpg`と`images/imageUrls.json`を書き出す（mainブランチにマージされると配信される）
- 環境変数：`PIXABAY_API_KEY`, `PLASMO_PUBLIC_IMAGES_JSON`

## 開発コマンド

```bash
# ホットリロード付きで開発サーバーを起動
pnpm dev

# プロダクション用に拡張機能をビルド
pnpm build

# 配布用に拡張機能をパッケージング
pnpm package

# コードをリント
pnpm lint

# リント問題を自動修正
pnpm fix

# ユニットテスト（Vitest、src/lib/ の純粋関数）
pnpm test

# E2Eテスト（Playwright、ビルド込み。ビルド済みなら pnpm test:e2e:only）
pnpm test:e2e

# 本物の github.com に対するE2E（GitHubのUI変更検知。ビルド済みで実行）
pnpm test:e2e:real

# 拡張機能を実際にChromiumで動かして証拠（スクリーンショット等）を残す（ビルド済みで実行）
# 手順とフィーチャーマップは .claude/skills/verify-extension/
pnpm verify doctor
pnpm verify copy-new-ui

# 新しいLGTM画像を生成してimages/に書き出す（PIXABAY_API_KEYが必要）
pnpm generate:images
```

## テスト

- **ユニットテスト（Vitest）**: URL検証・サニタイズ・コメントの組み立て・ページ判定などの純粋関数は`src/lib/`（`imageUrls.ts`, `githubPage.ts`）に切り出し、`src/lib/*.test.ts`でテストする。DOMに触るロジックを足すときも、純粋な部分は`src/lib/`に置くこと
- **E2Eテスト（Playwright、`e2e/`）**: `build/chrome-mv3-prod`をヘッドレスChromium（`channel: "chromium"`＋persistent context）に読み込み、`context.route`で`github.com`へのアクセスに`e2e/pages/`のフィクスチャHTML（新UI・旧UIのPR差分ページを最小再現）を返して、ボタン注入→クリック→textareaへの画像挿入→Approve自動選択までと、ポップアップの登録上限を検証する
- E2Eでのストレージのシードは拡張機能のサービスワーカー上で`chrome.storage.sync.set`する（`e2e/fixtures.ts`の`seedStorage`）。popupページ経由のシードはpopup側の`useStorage`初期化と競合して値が消えることがあるので使わない
- フィクスチャは実際のGitHub DOMの最小再現なので、GitHubのUI変更には追従できない。セレクタを変えたら本物のPRページでの確認も1回は行うこと
- **本物のGitHubに対するチェック（`e2e/real/`、`pnpm test:e2e:real`）**: open のまま維持している公開PR（#18 Sample PR。マージ済みPRだとApproveラジオが出ない）の差分ページに拡張機能を実際に注入して、GitHub側のUI変更による破壊を検知する。`playwright.real.config.ts`で分離し、通常の`pnpm test:e2e`からは除外。`ci.yml`の`real-github`ジョブがPRごとに実行する（手動実行も可）
  - 未ログインだとGitHubは旧UI（`/files`、`.pr-review-tools`）しか返さないので、新UI（`/changes`）の検証にはログイン状態が必要。`pnpm auth:github`（`scripts/saveGitHubAuth.mts`）でブラウザが開くのでログインを2FAまで完了させると、`user_session`クッキーを検知して`.github-auth.json`（gitignore済み）に自動保存される。その中身をリポジトリシークレット`GH_UI_CHECK_STORAGE_STATE`に登録すると新UIのテストも走る。未設定ならスキップされる
  - セッション切れは「GitHubにログインできていません」というメッセージで区別して失敗する。その場合は`pnpm auth:github`でシークレットを作り直す

## 環境設定

以下の内容で`.env`ファイルを作成：
- `PIXABAY_API_KEY`: 画像取得用のPixabay APIキー
- `PLASMO_PUBLIC_IMAGES_JSON`: 画像と`imageUrls.json`を配信するベースURL（`https://raw.githubusercontent.com/hayato-osh/copy-lgtm/main/images`）
- `PLASMO_PUBLIC_VERSION`: 拡張機能のバージョン（デフォルトはpackage.jsonのバージョン）

## コードスタイル

- Biomeでリント・フォーマット
- インポートの自動整理
- コミット前に`pnpm fix`を実行

## ストレージアーキテクチャ

使用される2つのストレージキー：
- `urls`: カスタムLGTM画像URLの配列（最大8個、形式：`https://`）
- `AutomaticallySelect`: Approveオプションの自動選択用のブール値

## 画像挿入ロジック

1. ローカルストレージでカスタムURLをチェック
2. 空の場合、バックグラウンドスクリプトから取得（GitHub raw URL → 取れない・有効なURLがなければ同梱の`images/imageUrls.json`）
3. どの候補も`sanitizeImageUrls`を通す：`https://`のみ（`raw.githubusercontent.com`以外は画像拡張子必須、SVGは信頼ドメインのみ）
4. ランダムに画像を選択
5. `appendLgtmImage`（`src/lib/imageUrls.ts`）でコメントを組み立てる。既に`<img alt="LGTM"`があればそのまま、なければ`<img alt="LGTM" src="${url}" width="600px" />`を末尾の行に足す
7. 自動選択が有効な場合、「Approve」ラジオボタンを`click()`で選択（Reactのcontrolled inputに反映させるため）

## GitHub連携

拡張機能はGitHub PRのレビューツールセクションにUIを注入します。

- 旧UI: ID `pull_request_review_body`のテキストエリアと、ID `pull_request_review[event]_approve`のApproveラジオボタン
- 新UI（React製 Files changed）: `textarea[aria-label="Markdown value"]`と`input[type="radio"][name="reviewEvent"][value="approve"]`

## リリース（Chrome ウェブストアへの提出）

3 つのワークフローで、バージョン更新から Chrome ウェブストアへの提出までを自動化している。

1. **`bump-version.yml`**（手動実行）: `patch` / `minor` / `major` を選ぶと `package.json` の `version` を上げ、`release/x.y.z` ブランチから PR（`release: x.y.z`）を自動作成する
2. **`release.yml`**（main への push で `package.json` が変わったとき）: そのバージョンのタグが無ければ GitHub Release（タグ名 = バージョン、`v` なし）を作成し、続けて `submit.yml` を `workflow_call` で呼ぶ。タグが既にあれば何もしない（Renovate 等の依存更新でも安全）
3. **`submit.yml`**: lint → build → package → zip を Release に添付 → `PlasmoHQ/bpp` で Chrome ウェブストアへ提出。タグと `package.json` の version が一致しないと失敗する

通常のリリース手順は「Actions → Bump version を実行 → できた PR をマージ」だけ。

補足:
- `GITHUB_TOKEN` で作成した Release は `release` イベントを発火しないため、`release.yml` から `submit.yml` を明示的に呼んでいる。手動で `gh release create` した場合は `release: published` トリガーで同じジョブが走る
- `submit.yml` の手動実行（`workflow_dispatch`）は Release への添付をスキップして提出のみ行う。ストアは同一バージョンの再提出を拒否するので、認証確認用途
- 必要なリポジトリシークレット: `SUBMIT_KEYS`（bpp 形式の JSON。`{"chrome": {"clientId", "clientSecret", "refreshToken", "extId"}}`）
- リポジトリ設定「Allow GitHub Actions to create and approve pull requests」が有効であること（`bump-version.yml` の PR 作成に必要）
