import { useConfigNavSections as useCoreSections } from "@core/components/shared/config/configNavSections";
import GeneralSection from "@app/components/shared/config/configSections/GeneralSection";
export * from "@core/components/shared/config/configNavSections";
export function useConfigNavSections(
  ...args: Parameters<typeof useCoreSections>
) {
  return useCoreSections(...args).map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.key === "general"
        ? { ...item, component: <GeneralSection /> }
        : item,
    ),
  }));
}
