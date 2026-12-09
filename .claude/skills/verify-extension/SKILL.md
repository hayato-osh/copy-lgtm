---
name: verify-extension
description: Copy LGTM の Chrome 拡張機能をビルドして Chromium に読み込み、ポップアップでの設定と GitHub PR 差分ページでの「Copy LGTM」ボタン操作をユーザーと同じ手順で動かして、スクリーンショットと結果 JSON を証拠として残す。content script・popup・background・セレクタを変えたとき、GitHub の UI 変更を疑うとき、PR に動作確認の証拠を載せるときに使う。
---

# verify-extension

拡張機能を本物の Chromium に読み込み、ユーザーの操作で動かして証拠を残す。操作は `scripts/verify.mts` に入っていて、`pnpm verify <command>` で呼ぶ。フィーチャーごとの手順は [`features/README.md`](features/README.md) にある。

## Launch

```bash
pnpm install --frozen-lockfile
PLASMO_PUBLIC_IMAGES_JSON=https://raw.githubusercontent.com/hayato-osh/copy-lgtm/main/images pnpm build
pnpm exec playwright install chromium   # doctor が Chromium なしと言ったときだけ
```

- `pnpm build` の出力は `build/chrome-mv3-prod/` に入る。`.env` がなければ `PLASMO_PUBLIC_IMAGES_JSON` を上のように渡す。渡さないと background が画像一覧を取りに行かず、同梱の `images/imageUrls.json` だけを使う
- サーバーは立てない。各コマンドが `mkdtemp` で作った使い捨てプロファイルで Chromium を起動し、終了時に閉じてプロファイルを消す。そのため複数のコマンドを並行して実行しても状態は混ざらない
- 既定はヘッドレス。画面を見たいときは `--headed` を付ける

## Doctor

```bash
pnpm verify doctor
```

次の 4 点を確認する。読み取り専用。

- manifest のバージョンが `package.json` と一致する
- ビルドより新しい `src/`・`images/` のファイルがない（あれば `pnpm build` し直す）
- Playwright の Chromium がある
- 拡張機能のサービスワーカーが起動して extension id が取れる

様子がおかしいときは最初にこれを実行する。FAIL の行に直し方が出る。

## Drive

```bash
pnpm verify <command> [--out <dir>] [--headed]
```

| command | ユーザー操作 | 合格条件 |
|---|---|---|
| `settings` | ポップアップで Approve 自動選択を ON にして URL を 1 つ登録し、開き直す | チェックと URL が残り、`chrome.storage.sync` に保存されている |
| `copy-new-ui` | `settings` と同じ設定をしてから、新UI（`/pull/1/changes`）で Copy LGTM を押す | textarea が `<img alt="LGTM" src="https://example.com/verify-lgtm.png" width="600px" />` になり、Approve が選択され、Success! が出る |
| `copy-old-ui` | 同じ流れを旧UI（`/pull/1/files`）で行う | 同上 |
| `copy-default` | 設定なしで新UIの Copy LGTM を押す | 入った画像の src が、配信中の `imageUrls.json` か同梱の一覧に含まれる。Approve は選択されない |
| `no-inject` | PR の Conversation ページ（`/pull/1`）を開く | Copy LGTM ボタンが出ない |
| `real-github` | 本物の PR #18 を開く | 未ログインなら `/files` にボタンが出る。ログイン状態があれば `/changes` で画像が入る |

- `real-github` 以外は `github.com` へのリクエストを Playwright の route で横取りし、`e2e/pages/` のフィクスチャ HTML を返す。`raw.githubusercontent.com` は横取りしないので、`copy-default` は本物の画像一覧を取得する
- 設定はポップアップ（`chrome-extension://<id>/popup.html`）の UI 操作で入れる。サービスワーカーから `chrome.storage` を読むのは、保存されたかを確かめる第2の視点としてだけ使う
- ハンドルはアクセシブルな名前を使う。`button "Copy LGTM"`、`checkbox "Automatically Select Approve"`、`button "Increase Input"` がそれ。Copy LGTM ボタンは Plasmo の shadow DOM の中にあるが、`getByRole` で届く
- `real-github` を新UIで回すには、`pnpm auth:github` で作った `.github-auth.json` をリポジトリ直下に置くか、`GH_UI_CHECK_STORAGE_STATE` にその中身を入れる。PR #18 は作者自身の PR なので Approve は disabled になる。このスクリプトはレビューを送信しない
- 新しい操作を足すときは `scripts/verify.mts` の `commands` と `run()` に足し、`features/` の該当ファイルに手順を書く

## Evidence

各コマンドは `--out`（既定は `.verify-artifacts/<command>-<時刻>/`、gitignore 済み）に次を書く。

- `NN-*.png`: 操作前後のスクリーンショット。ポップアップは `01`〜`03`、PR ページは `10`〜`11`
- `*.aria.yml`: 操作後のページの ARIA スナップショット。textarea の値と Approve の状態が文字で読める
- `result.json`: 各確認の `step` / `ok` / `detail`
- `console.log`: ポップアップと PR ページのコンソール出力

標準出力にも `PASS` / `FAIL` が 1 行ずつ出る。終了コードは、全部通れば 0、どれかが落ちれば 1、コマンド名を間違えれば 2 になる。

証拠の基準:

- 操作とその結果の状態の両方を残す。最後の画面だけでは足りない
- 保存を伴う操作は、別の視点で確かめる。ストレージの中身を読むか、ポップアップを開き直す
- ストレージに直接書いて設定を作らない。ポップアップから入れる。`e2e/` のテストはサービスワーカーからシードしているが、それはユーザーの操作ではない
- フィクスチャは GitHub の DOM の最小再現にすぎない。セレクタを変えたら `real-github` も回す
- PR に載せるときは、標準出力の PASS 行とスクリーンショットを本文かコメントに貼る

## Cleanup

各コマンドは終了時に、自分で起動した Chromium を閉じて使い捨てプロファイル（`$TMPDIR/copy-lgtm-verify-*`）を消す。途中で強制終了したときは、プロファイルのパスで自分の Chromium だけを探して止める。

```bash
pgrep -fl copy-lgtm-verify-          # 残っている検証用 Chromium（ユーザーの Chrome は出ない）
pkill -f copy-lgtm-verify-
find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'copy-lgtm-verify-*' -exec rm -rf {} +
```

`pkill chrome` や `pkill Chromium` のようにプロセス名では止めない。ユーザーの Chrome を巻き込む。`.verify-artifacts/` は証拠なので消さない。要らなくなったら手で消す。
