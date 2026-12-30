export const isDesktopLite =
  import.meta.env.MODE === "desktop" &&
  import.meta.env.VITE_LIGHTPAGE_LITE === "true";
