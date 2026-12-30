import type { ImgHTMLAttributes } from "react";
import markUrl from "@app/assets/brand/branding-logo/logo-mark.svg";

export function LogoIcon({
  alt = "",
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  return <img src={markUrl} alt={alt} {...props} />;
}
