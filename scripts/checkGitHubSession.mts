/**
 * GH_UI_CHECK_STORAGE_STATE のセッションがまだ使えるかを、ブラウザなしで確かめる（CI の github-session ジョブ）
 *
 * 期限切れを real-github の失敗として見せると、PR ごとに「この PR のせいか」を調べ直すことになる。
 * そのため拡張機能のテストより先に判定し、結果を job output の session で後続に渡す。
 *
 * 実行: node --experimental-strip-types scripts/checkGitHubSession.mts（依存パッケージ不要）
 */
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

type Session =
  | { status: "valid" | "unset" }
  | { status: "expired" | "malformed" | "unknown"; detail: string };

type Cookie = { name: string; value: string; domain: string; expires: number };

const FIX =
  "PR とは無関係。直し方: pnpm auth:github → gh secret set GH_UI_CHECK_STORAGE_STATE < .github-auth.json";

const REPORT: Record<
  Session["status"],
  { level: "notice" | "error"; message: string }
> = {
  valid: { level: "notice", message: "GitHub のセッションは有効" },
  unset: {
    level: "notice",
    message:
      "GH_UI_CHECK_STORAGE_STATE が未設定（fork や Dependabot の PR では渡されない）。新UIのテストはスキップする",
  },
  expired: { level: "error", message: `secret の期限切れ。${FIX}` },
  malformed: { level: "error", message: `secret の中身が不正。${FIX}` },
  unknown: {
    level: "error",
    message:
      "GitHub の応答からセッションの状態を判定できない（secret の期限切れとは限らない）。ジョブを再実行し、続くなら scripts/checkGitHubSession.mts を見直す",
  },
};

const parseCookies = (raw: string): Cookie[] | null => {
  try {
    const { cookies } = JSON.parse(raw) as { cookies?: Cookie[] };
    return cookies?.some(({ name }) => name === "user_session")
      ? cookies
      : null;
  } catch {
    return null;
  }
};

/** e2e/real/github.spec.ts と同じ meta[name="user-login"] で判定する。未ログインなら content が空になる */
const fetchLogin = async (cookies: Cookie[]): Promise<string> => {
  const response = await fetch("https://github.com/", {
    headers: {
      cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const login = (await response.text()).match(
    /<meta name="user-login" content="([^"]*)"/,
  )?.[1];
  if (login === undefined) throw new Error('meta[name="user-login"] がない');
  return login;
};

const checkSession = async (raw: string | undefined): Promise<Session> => {
  if (!raw) return { status: "unset" };

  const cookies = parseCookies(raw);
  if (!cookies) {
    return {
      status: "malformed",
      detail: "JSON として読めないか、user_session クッキーがない",
    };
  }

  // ブラウザは期限を過ぎたクッキーを送らないので、テストと同じ条件にそろえる（-1 はセッションクッキー）
  const live = cookies.filter(
    ({ domain, expires }) =>
      /^\.?github\.com$/.test(domain) &&
      (expires === -1 || expires * 1000 > Date.now()),
  );
  if (!live.some(({ name }) => name === "user_session")) {
    return {
      status: "expired",
      detail: "user_session クッキーの有効期限を過ぎている",
    };
  }

  let detail = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return (await fetchLogin(live))
        ? { status: "valid" }
        : { status: "expired", detail: "GitHub が未ログインとして応答した" };
    } catch (error) {
      detail = String(error);
      console.log(`${attempt} 回目の確認に失敗: ${detail}`);
      if (attempt < 3) await sleep(5_000);
    }
  }
  return { status: "unknown", detail };
};

const session = await checkSession(process.env.GH_UI_CHECK_STORAGE_STATE);
const { level, message } = REPORT[session.status];

if ("detail" in session) console.log(`判定の根拠: ${session.detail}`);
console.log(`::${level} title=GitHub session::${message}`);

const { GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env;
if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${message}\n`);
if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `session=${session.status}\n`);

if (level === "error") process.exitCode = 1;
