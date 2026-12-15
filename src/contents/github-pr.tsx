import styleText from "data-text:./github-pr.module.pcss";
import { sendToBackground } from "@plasmohq/messaging";
import { Storage } from "@plasmohq/storage";
import type { PlasmoCSConfig, PlasmoGetInlineAnchorList } from "plasmo";
import { useState } from "react";
import bundledImageUrls from "../../images/imageUrls.json";
import type { GetImagesResponse } from "../background/messages/getImages";
import {
  findButtonAnchor,
  openReviewForm,
  selectApprove,
  setTextareaValue,
} from "../github/reviewForm";
import { isPRFilesPage } from "../lib/githubPage";
import { appendLgtmImage, sanitizeImageUrls } from "../lib/imageUrls";
import * as style from "./github-pr.module.pcss";

export const config: PlasmoCSConfig = {
  matches: ["https://github.com/*"],
};

export const getStyle = () => {
  const element = document.createElement("style");
  element.textContent = styleText;
  return element;
};

export const getInlineAnchorList: PlasmoGetInlineAnchorList = async () => {
  if (!isPRFilesPage(window.location.pathname)) {
    return [];
  }
  const anchor = findButtonAnchor();
  return anchor ? [{ element: anchor, insertPosition: "afterend" }] : [];
};

const storage = new Storage();

/** 画像の候補。ポップアップで登録した URL → 配信中の一覧 → 同梱の一覧の順に使う */
const loadImageUrls = async (): Promise<string[]> => {
  const custom = sanitizeImageUrls(await storage.get<string[]>("urls"));
  if (custom.length > 0) {
    return custom;
  }

  try {
    const res = await sendToBackground<undefined, GetImagesResponse>({
      name: "getImages",
    });
    const remote = sanitizeImageUrls(res?.images);
    if (remote.length > 0) {
      return remote;
    }
  } catch (error) {
    console.error("Failed to fetch images from background:", error);
  }

  return sanitizeImageUrls(bundledImageUrls);
};

const copyLgtm = async (): Promise<boolean> => {
  const textarea = await openReviewForm();
  if (!textarea) {
    console.error(
      "Textarea not found. Please manually open the review dialog and try again.",
    );
    return false;
  }

  const images = await loadImageUrls();
  if (images.length === 0) {
    console.error("No valid images available");
    return false;
  }

  const image = images[Math.floor(Math.random() * images.length)];
  const comment = appendLgtmImage(textarea.value, image);
  if (comment !== textarea.value) {
    setTextareaValue(textarea, comment);
  }

  if (await storage.get<boolean>("AutomaticallySelect")) {
    selectApprove();
  }
  return true;
};

const PlasmoInline = () => {
  const [isCopied, setIsCopied] = useState(false);

  const onClick = async () => {
    try {
      if (await copyLgtm()) {
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 3000);
      }
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className={style.root}>
      <button
        type="button"
        className={style.btn}
        disabled={isCopied}
        onClick={onClick}
      >
        Copy LGTM
      </button>
      {isCopied && <div className={style.tooltip}>Success!</div>}
    </div>
  );
};

export default PlasmoInline;
