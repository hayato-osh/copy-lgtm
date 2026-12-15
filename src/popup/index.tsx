import githubIcon from "data-base64:~assets/github-icon.svg";
import logo from "data-base64:~assets/logo.svg";
import { useStorage } from "@plasmohq/storage/hook";
import { type ChangeEvent, useState } from "react";
import * as style from "./index.module.pcss";

const Popup = () => {
  const [isChecked, setIsChecked] = useStorage<boolean>(
    "AutomaticallySelect",
    (v) => (v === undefined ? false : v),
  );

  const [initialUrls, setInitialUrls] = useState<string[]>([]);

  const [urls, setUrls] = useStorage<string[]>("urls", (v) =>
    // 空文字列は除外する
    v === undefined ? [] : v.filter((url) => url !== ""),
  );

  const initialUrlsLength = initialUrls.length;

  // key を固定するために、初期値を保持する
  if (urls.length !== 0 && initialUrlsLength === 0) {
    setInitialUrls(urls);
  }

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

  const disabledIncreaseButton = initialUrlsLength >= 8 || urls.at(-1) === "";

  const onClickIncreaseButton = async () => {
    // 8個以上は登録できないようにする
    if (initialUrlsLength > 8) {
      return;
    }
    await setUrls((currentUrls) => [...currentUrls, ""]);
  };

  return (
    <div className={style.root}>
      <header className={style.header}>
        <img src={logo} alt="Copy LGTM" className={style.logo} />
        <a
          href="https://github.com/hayato-osh/copy-lgtm"
          target="_ blank"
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
          {[...Array(urls.length).keys()].map((_value, i) => (
            <input
              key={initialUrls[i]}
              type="url"
              className={style.input}
              value={urls[i]}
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
          disabled={disabledIncreaseButton}
        >
          Increase Input
        </button>
        {initialUrlsLength >= 8 && (
          <span>※No more than 8 images can be registered</span>
        )}
      </div>
    </div>
  );
};

export default Popup;
