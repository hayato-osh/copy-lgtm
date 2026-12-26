import { isSubmitReviewButtonText } from "../lib/githubPage";

/**
 * GitHub のレビューフォームを DOM から探して操作する（新旧UI両対応）
 *
 * - 旧UI（Rails製）: "Review changes" ボタンでフォームが開く
 * - 新UI（React製）: "Submit review" / "Submit comments" ボタンでダイアログが開く
 */

const findSubmitReviewButton = (): HTMLButtonElement | null =>
  document.querySelector<HTMLButtonElement>(
    'button[class*="ReviewMenuButton"]',
  ) ??
  Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      'button[data-variant="primary"]',
    ),
  ).find((btn) => isSubmitReviewButtonText(btn.textContent)) ??
  null;

/** Copy LGTM ボタンを置く位置。新UIはレビューボタン、旧UIはツールバーの直後 */
export const findButtonAnchor = (): Element | null =>
  findSubmitReviewButton() ??
  document.querySelector(".pr-toolbar > .diffbar > .pr-review-tools");

const findReviewOpener = (): HTMLButtonElement | null =>
  Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
    (btn) => btn.textContent?.trim().includes("Review changes"),
  ) ?? findSubmitReviewButton();

const findReviewTextarea = (): HTMLTextAreaElement | null =>
  document.querySelector<HTMLTextAreaElement>("#pull_request_review_body") ??
  document.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Markdown value"]',
  ) ??
  document.querySelector<HTMLTextAreaElement>(
    'textarea[placeholder="Leave a comment"]',
  );

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** レビューフォームを開き、textarea が現れるまで最大約3秒待つ */
export const openReviewForm = async (): Promise<HTMLTextAreaElement | null> => {
  findReviewOpener()?.click();

  for (let attempt = 1; ; attempt++) {
    const textarea = findReviewTextarea();
    if (textarea || attempt >= 30) {
      return textarea;
    }
    await sleep(100);
  }
};

/**
 * textarea に値を入れる
 * GitHub の React は value の setter を差し替えて変更を追跡しているので、
 * ネイティブの setter で書き換えてから input / change を発火させる
 */
export const setTextareaValue = (
  textarea: HTMLTextAreaElement,
  value: string,
) => {
  textarea.focus();
  Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )?.set?.call(textarea, value);
  textarea.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: value,
    }),
  );
  textarea.dispatchEvent(new Event("change", { bubbles: true }));
  setTimeout(() => textarea.blur(), 50);
};

/** Approve を選ぶ。click() なら React の controlled input にも反映される */
export const selectApprove = () => {
  const radio =
    document.querySelector<HTMLInputElement>(
      'input[id="pull_request_review[event]_approve"]',
    ) ??
    document.querySelector<HTMLInputElement>(
      'input[type="radio"][name="reviewEvent"][value="approve"]',
    );
  if (radio && !radio.checked && !radio.disabled) {
    radio.click();
  }
};
