import { expect, test } from "./fixtures";

test("ポップアップ: 画像URLは8個までしか登録できない", async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);

  const increase = popup.getByRole("button", { name: "Increase Input" });
  const inputs = popup.locator('input[type="url"]');
  for (let i = 0; i < 8; i++) {
    await increase.click();
    await inputs.nth(i).fill(`https://example.com/lgtm${i}.png`);
  }

  await expect(inputs).toHaveCount(8);
  await expect(increase).toBeDisabled();
  await expect(
    popup.getByText("※No more than 8 images can be registered"),
  ).toBeVisible();
});
