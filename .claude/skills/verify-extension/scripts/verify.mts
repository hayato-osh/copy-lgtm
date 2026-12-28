import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  type BrowserContext,
  chromium,
  expect,
  type Page,
} from "@playwright/test";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
const extensionPath = path.join(repoRoot, "build/chrome-mv3-prod");
const pagesDir = path.join(repoRoot, "e2e/pages");
const INJECTION_GRACE_MS = 1_500;
const REAL_PR_URL = "https://github.com/hayato-osh/copy-lgtm/pull/18";
const CUSTOM_URL = "https://example.com/verify-lgtm.png";
const lgtmImg = (url: string) =>
  `<img alt="LGTM" src="${url}" width="600px" />`;

const commands = [
  "doctor",
  "settings",
  "copy-new-ui",
  "copy-old-ui",
  "copy-default",
  "no-inject",
  "real-github",
] as const;
type Command = (typeof commands)[number];

const args = process.argv.slice(2);
const command = args[0] as Command;
if (!commands.includes(command)) {
  console.error(
    `usage: verify.mts <${commands.join("|")}> [--out <dir>] [--headed]`,
  );
  process.exit(2);
}
const outFlag = args.indexOf("--out");
const outDir = path.resolve(
  outFlag >= 0
    ? args[outFlag + 1]
    : path.join(
        repoRoot,
        ".verify-artifacts",
        `${command}-${new Date().toISOString().replace(/[:.]/g, "-")}`,
      ),
);
const headed = args.includes("--headed");

type StepResult = { step: string; ok: boolean; detail: string };
const results: StepResult[] = [];
const consoleLines: string[] = [];

const record = (step: string, ok: boolean, detail: string) => {
  results.push({ step, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${step}: ${detail}`);
};

const check = async (step: string, fn: () => Promise<string>) => {
  try {
    record(step, true, await fn());
  } catch (error) {
    record(step, false, String(error).split("\n").slice(0, 6).join(" | "));
  }
};

const shot = async (page: Page, name: string) => {
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(`  screenshot: ${path.relative(repoRoot, file)}`);
};

const ariaSnapshot = async (page: Page, name: string) => {
  const file = path.join(outDir, `${name}.aria.yml`);
  writeFileSync(file, await page.locator("body").ariaSnapshot());
  console.log(`  aria: ${path.relative(repoRoot, file)}`);
};

const launch = async (profileDir: string) => {
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: "chromium",
    headless: !headed,
    viewport: { width: 1280, height: 800 },
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker", { timeout: 15_000 }));
  return { context, extensionId: new URL(worker.url()).host };
};

const readStorage = async (context: BrowserContext) => {
  const worker = context.serviceWorkers()[0];
  return worker.evaluate(() => chrome.storage.sync.get(null)) as Promise<
    Record<string, string>
  >;
};

const serveFixture = (context: BrowserContext, file: string) =>
  context.route("https://github.com/**", (route) =>
    route.fulfill({
      path: path.join(pagesDir, file),
      contentType: "text/html",
    }),
  );

const trackConsole = (page: Page, label: string) =>
  page.on("console", (msg) =>
    consoleLines.push(`[${label}] ${msg.type()}: ${msg.text()}`),
  );

const configureViaPopup = async (
  context: BrowserContext,
  extensionId: string,
) => {
  const popup = await context.newPage();
  trackConsole(popup, "popup");
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await shot(popup, "01-popup-initial");

  await check("popup: Approve 自動選択を ON にする", async () => {
    const checkbox = popup.getByRole("checkbox", {
      name: "Automatically Select Approve",
    });
    await expect(checkbox).not.toBeChecked();
    // 開いた直後は useStorage の読み込みがクリックを上書きすることがある（Gotchas 参照）
    let attempts = 0;
    await expect(async () => {
      attempts++;
      await checkbox.check({ timeout: 1_000 });
    }).toPass({ timeout: 5_000 });
    await expect(checkbox).toBeChecked();
    return `チェックボックスが checked になった（${attempts} 回目のクリックで反映）`;
  });

  await check("popup: 画像 URL を登録する", async () => {
    await popup.getByRole("button", { name: "Increase Input" }).click();
    const input = popup.locator('input[type="url"]').last();
    await input.fill(CUSTOM_URL);
    await expect(input).toHaveValue(CUSTOM_URL);
    return `入力欄に ${CUSTOM_URL} が入った`;
  });
  await shot(popup, "02-popup-configured");

  await check("storage: 設定が保存されている", async () => {
    await expect
      .poll(() => readStorage(context), { timeout: 5_000 })
      .toMatchObject({
        urls: JSON.stringify([CUSTOM_URL]),
        AutomaticallySelect: "true",
      });
    return JSON.stringify(await readStorage(context));
  });

  await check("popup: 開き直しても設定が残っている", async () => {
    await popup.reload();
    await expect(
      popup.getByRole("checkbox", { name: "Automatically Select Approve" }),
    ).toBeChecked();
    await expect(popup.locator('input[type="url"]').first()).toHaveValue(
      CUSTOM_URL,
    );
    return "再読み込み後もチェックと URL が表示される";
  });
  await shot(popup, "03-popup-reopened");
  await popup.close();
};

const copyOnPrPage = async (
  context: BrowserContext,
  opts: {
    url: string;
    textarea: string;
    approve: string;
    expectImg: (value: string) => void;
    expectApprove: boolean;
  },
) => {
  const page = await context.newPage();
  trackConsole(page, "pr-page");
  await page.goto(opts.url, { waitUntil: "domcontentloaded" });

  const button = page.getByRole("button", { name: "Copy LGTM" });
  await check("PR ページ: Copy LGTM ボタンが注入される", async () => {
    await expect(button).toBeVisible({ timeout: 15_000 });
    return `${opts.url} にボタンが表示された`;
  });
  await shot(page, "10-pr-before-click");

  await check("PR ページ: クリックで LGTM 画像が textarea に入る", async () => {
    await button.click();
    const textarea = page.locator(opts.textarea);
    await expect(textarea).toBeVisible();
    await expect
      .poll(() => textarea.inputValue(), { timeout: 15_000 })
      .toContain('<img alt="LGTM"');
    const value = await textarea.inputValue();
    opts.expectImg(value);
    return `textarea = ${value}`;
  });

  await check("PR ページ: Success! が表示される", async () => {
    await expect(page.getByText("Success!")).toBeVisible();
    return "Success! のツールチップが出た";
  });

  await check(
    `PR ページ: Approve が ${opts.expectApprove ? "選択される" : "選択されない"}`,
    async () => {
      const radio = page.locator(opts.approve);
      if (opts.expectApprove) await expect(radio).toBeChecked();
      else await expect(radio).not.toBeChecked();
      return `Approve checked = ${await radio.isChecked()}`;
    },
  );
  await shot(page, "11-pr-after-click");
  await ariaSnapshot(page, "11-pr-after-click");
  return page;
};

const NEW_UI = {
  url: "https://github.com/verify-owner/verify-repo/pull/1/changes",
  textarea: 'textarea[aria-label="Markdown value"]',
  approve: 'input[type="radio"][name="reviewEvent"][value="approve"]',
};
const OLD_UI = {
  url: "https://github.com/verify-owner/verify-repo/pull/1/files",
  textarea: "#pull_request_review_body",
  approve: 'input[id="pull_request_review[event]_approve"]',
};

const doctor = async () => {
  await check("build: manifest がある", async () => {
    const manifest = JSON.parse(
      readFileSync(path.join(extensionPath, "manifest.json"), "utf8"),
    );
    const pkg = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    if (manifest.version !== pkg.version)
      throw new Error(
        `manifest ${manifest.version} と package.json ${pkg.version} が違う。pnpm build し直す`,
      );
    return `${manifest.name} ${manifest.version}`;
  });
  await check("build: src より新しい", async () => {
    const built = statSync(path.join(extensionPath, "manifest.json")).mtimeMs;
    const files = execFileSync(
      "git",
      ["ls-files", "-co", "--exclude-standard", "src", "images"],
      { cwd: repoRoot, encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean);
    const stale = files.filter(
      (f) =>
        existsSync(path.join(repoRoot, f)) &&
        statSync(path.join(repoRoot, f)).mtimeMs > built,
    );
    if (stale.length)
      throw new Error(
        `ビルド後に変更されたファイル: ${stale.join(", ")}。pnpm build し直す`,
      );
    return "ビルド後に変更された src/images のファイルなし";
  });
  await check("chromium: Playwright の Chromium がある", async () => {
    const exe = chromium.executablePath();
    if (!existsSync(exe))
      throw new Error(`${exe} がない。pnpm exec playwright install chromium`);
    return exe;
  });
  const profile = mkdtempSync(path.join(tmpdir(), "copy-lgtm-verify-"));
  try {
    await check("extension: サービスワーカーが起動する", async () => {
      const { context, extensionId } = await launch(profile);
      await context.close();
      return `extension id ${extensionId}`;
    });
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
};

const withBrowser = async (
  fn: (context: BrowserContext, extensionId: string) => Promise<void>,
) => {
  const profile = mkdtempSync(path.join(tmpdir(), "copy-lgtm-verify-"));
  const { context, extensionId } = await launch(profile);
  try {
    await fn(context, extensionId);
  } finally {
    await context.close();
    rmSync(profile, { recursive: true, force: true });
  }
};

const run = async () => {
  mkdirSync(outDir, { recursive: true });
  switch (command) {
    case "doctor":
      return doctor();
    case "settings":
      return withBrowser(configureViaPopup);
    case "copy-new-ui":
    case "copy-old-ui":
      return withBrowser(async (context, extensionId) => {
        await configureViaPopup(context, extensionId);
        const ui = command === "copy-new-ui" ? NEW_UI : OLD_UI;
        await serveFixture(
          context,
          command === "copy-new-ui" ? "new-ui.html" : "old-ui.html",
        );
        await copyOnPrPage(context, {
          ...ui,
          expectImg: (v) => expect(v).toBe(lgtmImg(CUSTOM_URL)),
          expectApprove: true,
        });
      });
    case "copy-default":
      return withBrowser(async (context) => {
        const published = await fetch(
          `${process.env.PLASMO_PUBLIC_IMAGES_JSON ?? "https://raw.githubusercontent.com/hayato-osh/copy-lgtm/main/images"}/imageUrls.json`,
        )
          .then((r) => r.json() as Promise<string[]>)
          .catch(() => [] as string[]);
        const bundled = JSON.parse(
          readFileSync(path.join(repoRoot, "images/imageUrls.json"), "utf8"),
        ) as string[];
        await serveFixture(context, "new-ui.html");
        await copyOnPrPage(context, {
          ...NEW_UI,
          expectImg: (v) => {
            const src = v.match(/src="([^"]+)"/)?.[1] ?? "";
            const from = published.includes(src)
              ? "配信中の imageUrls.json"
              : bundled.includes(src)
                ? "同梱の images/imageUrls.json"
                : null;
            if (!from) throw new Error(`${src} はどちらの一覧にもない`);
            record("画像の出どころ", true, `${src} は${from}に含まれる`);
          },
          expectApprove: false,
        });
      });
    case "no-inject":
      return withBrowser(async (context) => {
        await serveFixture(context, "overview.html");
        const page = await context.newPage();
        trackConsole(page, "pr-page");
        await page.goto("https://github.com/verify-owner/verify-repo/pull/1");
        await check("Conversation ページ: ボタンが出ない", async () => {
          await expect(page.locator("body")).toContainText("Conversation");
          await page.waitForTimeout(INJECTION_GRACE_MS);
          await expect(
            page.getByRole("button", { name: "Copy LGTM" }),
          ).toHaveCount(0);
          return `${INJECTION_GRACE_MS}ms 待っても Copy LGTM ボタンは 0 個`;
        });
        await shot(page, "10-overview");
        await ariaSnapshot(page, "10-overview");
      });
    case "real-github":
      return withBrowser(async (context) => {
        const authFile = path.join(repoRoot, ".github-auth.json");
        const raw =
          process.env.GH_UI_CHECK_STORAGE_STATE ??
          (existsSync(authFile) ? readFileSync(authFile, "utf8") : null);
        if (!raw) {
          const page = await context.newPage();
          trackConsole(page, "pr-page");
          await page.goto(`${REAL_PR_URL}/files`, {
            waitUntil: "domcontentloaded",
          });
          await check(
            "本物の GitHub（未ログイン・旧UI）: ボタンが注入される",
            async () => {
              await expect(
                page.getByRole("button", { name: "Copy LGTM" }),
              ).toBeVisible({ timeout: 20_000 });
              return `${REAL_PR_URL}/files にボタンが表示された（未ログインなのでレビュー欄はなく、挿入は確認できない）`;
            },
          );
          await shot(page, "10-real-old-ui");
          return;
        }
        let cookies: Parameters<BrowserContext["addCookies"]>[0];
        try {
          cookies = JSON.parse(raw).cookies;
        } catch {
          // JSON.parse のエラー文は入力の一部（Cookie の値）を引用するので出さない
          throw new Error(
            "ログイン状態が JSON として読めない。pnpm auth:github で作り直す",
          );
        }
        await context.addCookies(cookies);
        const page = await copyOnPrPage(context, {
          url: `${REAL_PR_URL}/changes`,
          textarea: NEW_UI.textarea,
          approve: NEW_UI.approve,
          expectImg: (v) =>
            expect(v).toMatch(
              /<img alt="LGTM" src="https:\/\/[^"]+" width="600px" \/>/,
            ),
          expectApprove: false,
        });
        await check("本物の GitHub: ログインできている", async () => {
          const login = await page
            .locator('meta[name="user-login"]')
            .getAttribute("content");
          if (!login)
            throw new Error(
              "ログインできていない。pnpm auth:github で作り直す",
            );
          return `login = ${login}`;
        });
      });
  }
};

try {
  if (
    !existsSync(path.join(extensionPath, "manifest.json")) &&
    command !== "doctor"
  ) {
    throw new Error(`${extensionPath} がない。先に pnpm build する`);
  }
  await run();
} catch (error) {
  record("run", false, String(error));
} finally {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "console.log"), consoleLines.join("\n"));
  writeFileSync(
    path.join(outDir, "result.json"),
    JSON.stringify({ command, at: new Date().toISOString(), results }, null, 2),
  );
  const failed = results.filter((r) => !r.ok).length;
  console.log(
    `\n${failed ? "FAILED" : "OK"} ${command}: ${results.length - failed}/${results.length} passed`,
  );
  console.log(`evidence: ${path.relative(repoRoot, outDir)}/`);
  process.exitCode = failed || results.length === 0 ? 1 : 0;
}
