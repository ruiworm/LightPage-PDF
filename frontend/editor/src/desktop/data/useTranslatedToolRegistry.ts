import { useMemo } from "react";
import {
  useTranslatedToolCatalog as useCoreCatalog,
  type TranslatedToolCatalog,
} from "@core/data/useTranslatedToolRegistry";
import { isDesktopLite } from "@app/constants/desktopEdition";
import { ToolCategoryId } from "@app/data/toolsTaxonomy";
import type { RegularToolId } from "@app/types/toolId";

export type { TranslatedToolCatalog };

const pinned = new Set<RegularToolId>([
  "redact",
  "rotate",
  "removePages",
  "split",
  "annotate",
  "sign",
  "addText",
  "addImage",
]);
const additionalTools = new Set<RegularToolId>([
  "removePages",
  "extractPages",
  "changePermissions",
]);
const localOnly = new Set<RegularToolId>([
  "removePages",
  "sign",
  "addText",
  "addImage",
  "compare",
  "annotate",
  "redact",
]);

export function liteCatalog(
  catalog: TranslatedToolCatalog,
): TranslatedToolCatalog {
  const regularTools = {} as TranslatedToolCatalog["regularTools"];
  for (const id of Object.keys(catalog.regularTools) as RegularToolId[]) {
    const tool = catalog.regularTools[id];
    if (
      !tool.component ||
      (tool.hiddenFromToolList && !additionalTools.has(id))
    )
      continue;
    regularTools[id] = {
      ...tool,
      categoryId: pinned.has(id)
        ? ToolCategoryId.RECOMMENDED_TOOLS
        : tool.categoryId,
      hiddenFromToolList: false,
      endpoints: localOnly.has(id) ? [] : tool.endpoints,
    };
  }
  const superTools = {} as TranslatedToolCatalog["superTools"];
  superTools.read = { ...catalog.superTools.read, endpoints: [] };
  superTools.multiTool = catalog.superTools.multiTool;
  const linkTools = {} as TranslatedToolCatalog["linkTools"];
  return {
    regularTools,
    superTools,
    linkTools,
    allTools: { ...regularTools, ...superTools, ...linkTools },
  };
}

export function useTranslatedToolCatalog(): TranslatedToolCatalog {
  const catalog = useCoreCatalog();
  return useMemo(
    () => (isDesktopLite ? liteCatalog(catalog) : catalog),
    [catalog],
  );
}
