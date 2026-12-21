# 本物の GitHub

公開 PR #18「Sample PR」（open のまま維持している）の差分ページに拡張機能を実際に注入し、GitHub 側の DOM 変更でボタンの注入や画像の挿入が壊れていないかを確かめる。

## Sub-features

- `real-old-ui` で、未ログイン時の `/files`（旧UI）にボタンが出る
- `real-new-ui` で、ログイン時の `/changes`（新UI）でボタンを押すと画像が入る

## How to get to it (user POV)

- https://github.com/hayato-osh/copy-lgtm/pull/18/files を開く。未ログインだと GitHub は旧UIを返す
- ログインした状態で https://github.com/hayato-osh/copy-lgtm/pull/18/changes を開き、`Copy LGTM` を押す

## Driving it with pnpm verify

Preconditions:

- `pnpm verify doctor` が通る
- `github.com` に出られるネットワークがある
- 新UIを確かめるときだけ、`pnpm auth:github` で作った `.github-auth.json` がリポジトリ直下にあるか、`GH_UI_CHECK_STORAGE_STATE` にその中身が入っている

- **未ログイン。** `pnpm verify real-github` を実行する。ログイン状態がなければ `/files` を開き、`button "Copy LGTM"` が見えることを確かめる。未ログインではレビュー欄がないので、挿入は確かめられない。結果の行にもそう書かれる。
- **ログイン済み。** ログイン状態があれば `/changes` を開いてボタンを押す。`textarea[aria-label="Markdown value"]` に `<img alt="LGTM" src="https://..." width="600px" />` が入り、`meta[name="user-login"]` にログイン名がある。
- **Proof.** 未ログインは `10-real-old-ui.png`（PR #18 の Files changed の右上に Copy LGTM が見える）。ログイン済みは `10-pr-before-click.png`、`11-pr-after-click.png`、`11-pr-after-click.aria.yml`。

## Gotchas

- 未ログインの結果だけで新UIが壊れていないとは言えない。新UIを触る変更ではログイン状態を用意して回すか、未検証として報告する
- PR #18 は作者自身の PR なので Approve ラジオは disabled になる。誤って承認されることはなく、このスクリプトはレビューを送信しない
- PR #18 がマージやクローズされると、レビューのダイアログが変わって Approve が出なくなる。open のまま保つ
- セッションが切れていると `本物の GitHub: ログインできている` が FAIL になる。`pnpm auth:github` で作り直す
- CI の `github-session` ジョブが赤で「secret の期限切れ」と出ていれば、PR の変更とは無関係。その間 `real-github` は未ログインのテストだけを回して緑になるので、新UIは未検証として扱う
- ネットワークが不安定なときは、UI 変更と見分けるためにもう 1 回だけ実行する
