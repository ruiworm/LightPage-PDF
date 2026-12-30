import { useMemo, useCallback, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchEndpointEnabled as resolveEndpointEnabled,
  fetchEndpointsAvailability,
} from "@app/api/config";
import { tauriBackendService } from "@app/services/tauriBackendService";
import { isBackendNotReadyError } from "@app/constants/backendErrors";
import { qk } from "@app/query/keys";
import { CONFIG_STALE_TIME } from "@app/query/staleTime";
import type { EndpointAvailabilityDetails } from "@app/types/endpointAvailability";
const localEndpoints = new Set(["remove-pages", "compare", "add-signature"]);
const OPTIMISTIC: EndpointAvailabilityDetails = { enabled: true, reason: null };
const RETRY_DELAY_MS = 2500;
const subscribe = (fn: () => void) => tauriBackendService.subscribeToStatus(fn);
const useStatus = () =>
  useSyncExternalStore(subscribe, () => tauriBackendService.getBackendStatus());
const retryWhileStarting = (_count: number, error: unknown) =>
  isBackendNotReadyError(error);

/** Desktop override: hits the backend directly, optimistic while it boots. */
export function useEndpointEnabled(endpoint: string): {
  enabled: boolean | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
} {
  const status = useStatus();
  const ready = status === "healthy";
  const queryKey = qk.endpointEnabled(endpoint);

  const { data, refetch } = useQuery({
    queryKey,
    queryFn: () => resolveEndpointEnabled(endpoint),
    enabled: Boolean(endpoint) && ready && !localEndpoints.has(endpoint),
    staleTime: CONFIG_STALE_TIME,
    retry: retryWhileStarting,
    retryDelay: RETRY_DELAY_MS,
  });

  return {
    enabled: endpoint ? localEndpoints.has(endpoint) || (data ?? true) : null,
    // Optimistic by design: the desktop endpoint check never blocks the UI.
    loading: false,
    error: null,
    refetch: useCallback(async () => {
      await refetch();
    }, [refetch]),
  };
}

export function useMultipleEndpointsEnabled(endpoints: string[]): {
  endpointStatus: Record<string, boolean>;
  endpointDetails: Record<string, EndpointAvailabilityDetails>;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
} {
  const status = useStatus();
  const ready = status === "healthy";
  const starting = status === "starting";
  const wanted = endpoints ?? [];
  const key = wanted.join(",");
  const queryKey = qk.endpointsAvailability();

  const { data, isPending, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchEndpointsAvailability(),
    enabled: wanted.length > 0 && ready,
    staleTime: CONFIG_STALE_TIME,
    retry: retryWhileStarting,
    retryDelay: RETRY_DELAY_MS,
  });

  const projected = useMemo(() => {
    const status: Record<string, boolean> = {};
    const details: Record<string, EndpointAvailabilityDetails> = {};
    for (const endpoint of key ? key.split(",") : []) {
      const detail = localEndpoints.has(endpoint)
        ? OPTIMISTIC
        : (data?.[endpoint] ?? OPTIMISTIC);
      status[endpoint] = detail.enabled;
      details[endpoint] = detail;
    }
    return { status, details };
  }, [data, key]);

  return {
    endpointStatus: projected.status,
    endpointDetails: projected.details,
    loading: wanted.length > 0 && (ready || starting) && isPending,
    error: null,
    refetch: useCallback(async () => {
      await refetch();
    }, [refetch]),
  };
}
