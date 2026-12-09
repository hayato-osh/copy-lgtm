# Copy LGTM ボタン

PR の差分ページ（新UI `/pull/N/changes`、旧UI `/pull/N/files`）に「Copy LGTM」ボタンが出る。押すとレビュー欄が開き、ランダムな LGTM 画像の `<img>` タグがレビューコメントに入る。設定によっては Approve も選択される。

## Sub-features

- `copy-inject-new` で、新UIの `Submit review` ボタンの直後にボタンが出る
- `copy-inject-old` で、旧UIの `.pr-review-tools` の直後にボタンが出る
- `copy-custom` で、ポップアップで登録した URL の画像が入る
- `copy-default` で、カスタム URL がないときに配信中の `imageUrls.json`（取れなければ同梱の一覧）から画像が入る
- `copy-approve` で、Approve 自動選択が ON なら Approve ラジオが選択される
- `copy-no-dup` で、レビュー欄に `<img alt="LGTM"` が既にあれば二重に入れない（helper 未対応。`e2e/lgtm.spec.ts` が担当）
- `copy-no-inject` で、差分ページ以外（Conversation など）にはボタンを出さない

## How to get to it (user POV)

- PR を開いて「Files changed」タブに移り、右上の `Copy LGTM` を押す
- 新UIでは `Submit review`（または `Submit comments`）ボタンの右、旧UIでは `Review changes` の右にある

## Driving it with pnpm verify

Preconditions:

- `pnpm verify doctor` が通る
- `copy-default` は `raw.githubusercontent.com` に出られるネットワークがあると配信中の一覧を使う。出られなければ同梱の一覧になる

- **新UIでカスタム画像。** `pnpm verify copy-new-ui` を実行する。ポップアップで Approve 自動選択を ON にし URL を登録したあと、`/pull/1/changes` で `button "Copy LGTM"` を押す。`textbox "Markdown value"` が `<img alt="LGTM" src="https://example.com/verify-lgtm.png" width="600px" />` になり、`radio "Approve"` が checked、`Success!` が出る。
- **旧UIでカスタム画像。** `pnpm verify copy-old-ui` を実行する。同じ流れを `/pull/1/files` で行う。`#pull_request_review_body` に同じ `<img>` が入り、`#pull_request_review[event]_approve` が checked になる。
- **既定の画像。** `pnpm verify copy-default` を実行する。設定なしで新UIのボタンを押す。入った `src` が配信中か同梱の一覧のどちらに含まれるかが `画像の出どころ` の行に出る。Approve は選択されない。
- **差分ページ以外。** `pnpm verify no-inject` を実行する。`/pull/1` を開いて 1500ms 待っても `button "Copy LGTM"` は 0 個。
- **Proof.** `10-pr-before-click.png`、`11-pr-after-click.png`、`11-pr-after-click.aria.yml`（textarea の値と Approve の状態が文字で読める）、`result.json`。

## Gotchas

- ボタンを押すと `Success!` が出ている 3 秒間はボタンが disabled になる。続けて押す確認では待つ
- 既定画像の取得は background から `raw.githubusercontent.com` への往復を含み、数秒かかることがある。textarea の値は固定の sleep ではなく、値が入るまでポーリングする（helper は 15 秒まで待つ）
- カスタム URL がないと、コンソールに `Invalid image URLs format: not an array` の warning が出る。未設定のストレージを読んだだけなので異常ではない
- フィクスチャは GitHub の DOM の最小再現。ここで通っても本物の GitHub で通るとは限らない。セレクタを変えたら [本物の GitHub](./real-github.md) も回す
