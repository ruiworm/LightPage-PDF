import React from "react";
import { useMantineColorScheme } from "@mantine/core";
import { brandAssets } from "@app/constants/brandAssets";

interface WordmarkProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  alt?: string;
  muted?: boolean;
}

export function Wordmark({ alt = "", muted = false, ...props }: WordmarkProps) {
  const { colorScheme } = useMantineColorScheme();
  const isDark = colorScheme === "dark";
  const { wordmark } = brandAssets;

  // light: black text (standard) or grey text (muted)
  // dark:  white text for both variants
  const src = isDark ? wordmark.white : muted ? wordmark.grey : wordmark.black;

  return <img src={src} alt={alt} {...props} />;
}
