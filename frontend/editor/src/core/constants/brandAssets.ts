import { BASE_PATH } from "@app/constants/app";

const folder = `${BASE_PATH}/modern-logo`;

export const brandAssets = {
  wordmark: {
    black: `${folder}/StirlingPDFLogoBlackText.svg`,
    grey: `${folder}/StirlingPDFLogoGreyText.svg`,
    white: `${folder}/StirlingPDFLogoWhiteText.svg`,
  },
  favicon: `${folder}/favicon.ico`,
  logo192: `${folder}/logo192.png`,
  manifestHref: `${BASE_PATH}/manifest.json`,
} as const;
