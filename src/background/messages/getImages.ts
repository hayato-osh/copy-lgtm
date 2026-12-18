import type { PlasmoMessaging } from "@plasmohq/messaging";

export type GetImagesResponse = {
  /** 配信中の imageUrls.json の中身。取れなければ null。検証は受け取る側で行う */
  images: unknown;
};

/**
 * 配信中（raw.githubusercontent.com）の imageUrls.json を取得する
 */
const handler: PlasmoMessaging.MessageHandler<
  undefined,
  GetImagesResponse
> = async (_, res) => {
  const endpoint = process.env.PLASMO_PUBLIC_IMAGES_JSON;
  let images: unknown = null;

  if (!endpoint) {
    console.warn("PLASMO_PUBLIC_IMAGES_JSON is not defined");
  } else {
    try {
      const response = await fetch(`${endpoint}/imageUrls.json`);
      if (response.ok) {
        images = await response.json();
      }
    } catch (error) {
      console.error("Failed to fetch imageUrls.json:", error);
    }
  }

  res.send({ images });
};

export default handler;
