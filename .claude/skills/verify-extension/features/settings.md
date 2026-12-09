# 設定（ポップアップ）

ツールバーの拡張機能アイコンから開くポップアップで、LGTM 画像をコピーしたときに Approve を自動選択するかどうかと、ランダムに選ぶ画像の URL（最大 8 個）を設定できる。設定は `chrome.storage.sync` に保存され、開き直しても残る。

## Sub-features

- `settings-approve` で、Approve 自動選択を切り替える
- `settings-urls` で、画像 URL の入力欄を増やして URL を登録する
- `settings-persist` で、ポップアップを開き直しても設定が残ることを確かめる
- `settings-limit` で、8 個登録すると `Increase Input` が押せなくなり注意書きが出ることを確かめる（helper 未対応）

## How to get to it (user POV)

- Chrome のツールバーで Copy LGTM のアイコンを押す
- 自動化では `chrome-extension://<extension id>/popup.html` をタブで開く。中身は同じ

## Driving it with pnpm verify

Preconditions:

- `pnpm verify doctor` が通る

- **Approve 自動選択。** `checkbox "Automatically Select Approve"` にチェックを入れる。`pnpm verify settings` でこの操作が走る。チェックが付き、ストレージに `AutomaticallySelect: "true"` が入る。
- **URL 登録。** `button "Increase Input"` を押し、増えた `input[type="url"]` に `https://example.com/verify-lgtm.png` を入れる。ストレージに `urls: "[\"https://example.com/verify-lgtm.png\"]"` が入る。
- **保持。** ポップアップを再読み込みする。チェックと URL がそのまま表示される。
- **Proof.** `01-popup-initial.png`、`02-popup-configured.png`、`03-popup-reopened.png`、`result.json` の `storage: 設定が保存されている` の行（ストレージの中身が入っている）。

## Gotchas

- 開いた直後にチェックボックスを押すと、`useStorage` の初期読み込みが表示を未チェックに戻すことがある。そのときもストレージには `true` が入っていて、開き直せばチェックが付いている。人の速さでは起きにくいが、自動操作では 3 回中 2 回起きた。helper はチェックが反映されるまで押し直し、何回目に反映されたかを記録する
- ストレージの値は `@plasmohq/storage` の形式で、JSON 文字列として入っている（`"true"`、`"[\"https://...\"]"`）
- 空の入力欄はストレージ読み込み時に捨てられる。URL を入れずに閉じると欄は消える
