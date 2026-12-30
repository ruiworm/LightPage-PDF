import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchGroupEnabled } from "@app/api/config";
import { qk } from "@app/query/keys";
import { CONFIG_STALE_TIME } from "@app/query/staleTime";
import type { GroupEnabledResult } from "@app/types/groupEnabled";
import { tauriBackendService } from "@app/services/tauriBackendService";
const subscribe = (listener: () => void) =>
  tauriBackendService.subscribeToStatus(listener);
export function useGroupEnabled(group: string): GroupEnabledResult {
  const ready = useSyncExternalStore(
    subscribe,
    () => tauriBackendService.isOnline,
  );
  const { data, isPending } = useQuery({
    queryKey: qk.groupEnabled(group),
    queryFn: () => fetchGroupEnabled(group),
    staleTime: CONFIG_STALE_TIME,
    enabled: ready,
  });
  return {
    enabled: !ready ? true : isPending ? null : (data ?? false),
    unavailableReason: null,
  };
}
