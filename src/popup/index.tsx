import githubIcon from "data-base64:~assets/github-icon.svg";
import logo from "data-base64:~assets/logo.svg";
import { useStorage } from "@plasmohq/storage/hook";
import type { ChangeEvent } from "react";
import * as style from "./index.module.pcss";

const MAX_URLS = 8;

const Popup = () => {
  const [isChecked, setIsChecked] = useStorage<boolean>(
    "AutomaticallySelect",
    (v) => (v === undefined ? false : v),
  );

  const [urls, setUrls] = useStorage<string[]>("urls", (v) =>
    // 空文字列は除外する
    v === undefined ? [] : v.filter((url) => url !== ""),
  );

  const onChangeCheck = async (e: ChangeEvent<HTMLInputElement>) => {
    await setIsChecked(e.target.checked);
  };

  const onChangeValue = async (e: ChangeEvent<HTMLInputElement>, i: number) => {
    const { value } = e.target;
    await setUrls((currentUrls) => {
      const newUrls = [...currentUrls];
      newUrls[i] = value;

      return newUrls;
    });
  };

  const isFull = urls.length >= MAX_URLS;

  const onClickIncreaseButton = async () => {
    await setUrls((currentUrls) => [...currentUrls, ""]);
  };

  return (
    <div className={style.root}>
      <header className={style.header}>
        <img src={logo} alt="Copy LGTM" className={style.logo} />
        <a
          href="https://github.com/hayato-osh/copy-lgtm"
          target="_blank"
          rel="noopener noreferrer"
        >
          <img src={githubIcon} alt="GitHub" className={style.githubIcon} />
        </a>
      </header>
      <div>
        <label className={style.label}>
          <input
            type="checkbox"
            className={style.checkbox}
            onChange={onChangeCheck}
            checked={isChecked}
          />
          Automatically Select Approve
        </label>
      </div>
      <div className={style.urlControl}>
        <label className={`${style.label} ${style.urlList}`}>
          LGTM Image URLs (format: https://*)
          {urls.map((url, i) => (
            <input
              // biome-ignore lint/suspicious/noArrayIndexKey: 入力欄は末尾に足すだけで並び替えも削除もしない
              key={i}
              type="url"
              className={style.input}
              value={url}
              onChange={(e) => onChangeValue(e, i)}
              // biome-ignore lint/a11y/noAutofocus: 足した入力欄にそのまま入力できるようにする
              autoFocus={i === urls.length - 1}
            />
          ))}
        </label>
        <button
          type="button"
          className={style.button}
          onClick={onClickIncreaseButton}
          disabled={isFull || urls.at(-1) === ""}
        >
          Increase Input
        </button>
        {isFull && (
          <span>※No more than {MAX_URLS} images can be registered</span>
        )}
      </div>
    </div>
  );
};

export default Popup;
