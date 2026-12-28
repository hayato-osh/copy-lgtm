# 設定（ポップアップ）

ツールバーの拡張機能アイコンから開くポップアップで、LGTM 画像をコピーしたときに Approve を自動選択するかどうかと、ランダムに選ぶ画像の URL（最大 8 個）を設定できる。設定は `chrome.storage.sync` に保存され、開き直しても残る。

## Sub-features

- `settings-approve` で、Approve 自動選択を切り替える
- `settings-urls` で、画像 URL の入力欄を増やして URL を登録する
- `settings-persist` で、ポップアップを開き直しても設定が残ることを確かめる
- `settings-limit` で、8 個以上登録した状態でポップアップを開き直すと `Increase Input` が押せなくなり、`※No more than 8 images can be registered` が出ることを確かめる（helper 未対応）。上限は開いた時点の件数で判定されるので、1 回の表示の中では 9 個目以降も追加できてしまう

## How to get to it (user POV)

- Chrome のツールバーで Copy LGTM のアイコンを押す
- 自動化では `chrome-extension://<extension id>/popup.html` をタブで開く。中身は同じ

## Driving it with pnpm verify

Preconditions:

- `pnpm verify doctor` が通る

- **Approve 自動選択。** `checkbox "Automatically Select Approve"` にチェックを入れる。`pnpm verify settings` でこの操作が走る。チェックが付き、ストレージに `AutomaticallySelect: "true"` が入る。
- **URL 登録。** `button "Increase Input"` を押し、増えた `input[type="url"]` に `https://example.com/verify-lgtm.png` を入れる。ストレージに `urls: "[\"https://example.com/verify-lgtm.png\"]"` が入る。
- **保持。** ポップアップを再読み込みする。チェックと URL がそのまま表示される。
- **上限（手で操作する）。** `Increase Input` を押して増えた欄に URL を貼る操作を 8 回繰り返し、ポップアップを再読み込みする。`button "Increase Input"` が disabled になり、`※No more than 8 images can be registered` が出る。再読み込み前は disabled にならず、9 個目も入る（2026-12 に確認した挙動。CLAUDE.md の「最大8個」とは食い違う）。
- **Proof.** `01-popup-initial.png`、`02-popup-configured.png`、`03-popup-reopened.png`、`result.json` の `storage: 設定が保存されている` の行（ストレージの中身が入っている）。

## Gotchas

- 開いた直後にチェックボックスを `check()` すると `Clicking the checkbox did not change its state` で失敗することがある。多くは表示の反映が遅れただけでストレージには `true` が入るが、クリックが失われてストレージも `false` のままになることもある（2026-12 に 40 回試して、失敗 28 回のうち 4 回が `false`）。helper はチェックが反映されるまで押し直し、何回目に反映されたかを記録する。手で書くスクリプトでは、押したあとに表示とストレージの両方を確かめる
- ストレージの値は `@plasmohq/storage` の形式で、JSON 文字列として入っている（`"true"`、`"[\"https://...\"]"`）
- 空の入力欄はストレージ読み込み時に捨てられる。URL を入れずに閉じると欄は消える
- URL 欄は 1 文字入力するごとに `chrome.storage.sync` に書き込む。1 文字ずつ打つ操作（`pressSequentially` など）だと、URL 4〜5 個で sync の書き込み上限（`MAX_WRITE_OPERATIONS_PER_MINUTE`、毎分 120 回）に達し、以降の入力が保存されず `Increase Input` も効かなくなる。自動操作では `fill` で一度に入れる（helper もそうしている）
