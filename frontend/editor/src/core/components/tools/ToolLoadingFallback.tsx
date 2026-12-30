import { LoadingFallback } from "@app/components/shared/LoadingFallback";
import { useTranslation } from "react-i18next";

export default function ToolLoadingFallback({
  toolName,
}: {
  toolName?: string;
}) {
  const { t } = useTranslation();
  return (
    <LoadingFallback
      label={
        toolName
          ? t("toolLoading.named", "Loading {{toolName}}...", { toolName })
          : t("toolLoading.generic", "Loading tool...")
      }
    />
  );
}
