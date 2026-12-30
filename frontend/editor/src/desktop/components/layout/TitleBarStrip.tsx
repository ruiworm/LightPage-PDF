import { WindowControls } from "@app/components/layout/WindowControls";
import styles from "@app/components/layout/TitleBarStrip.module.css";

export function TitleBarStrip() {
  return (
    <div className={styles.strip} data-title-bar-strip>
      <WindowControls placement="caption" />
    </div>
  );
}
