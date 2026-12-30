import i18n from "@app/i18n";
import { tauriBackendService } from "@app/services/tauriBackendService";
import type { BackendHealthState } from "@app/types/backendHealth";

type Listener = (state: BackendHealthState) => void;

class BackendHealthMonitor {
  private listeners = new Set<Listener>();
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private readonly intervalMs: number;
  private state: BackendHealthState = {
    status: tauriBackendService.getBackendStatus(),
    error: null,
    isOnline: tauriBackendService.getBackendStatus() === "healthy",
  };

  constructor(pollingInterval = 5000) {
    this.intervalMs = pollingInterval;

    // Reflect status updates from the backend service immediately
    tauriBackendService.subscribeToStatus((status) => {
      if (status === "stopped" || status === "starting") this.stopPolling();
      this.updateState({
        status,
        error:
          status === "unhealthy"
            ? i18n.t("backendHealth.offline", "Backend Offline")
            : null,
        message:
          status === "starting"
            ? i18n.t("backendHealth.checking", "Checking backend status...")
            : status === "healthy"
              ? i18n.t("backendHealth.online", "Backend Online")
              : status === "unhealthy"
                ? i18n.t("backendHealth.offline", "Backend Offline")
                : null,
      });
      if (status === "healthy" && this.listeners.size) this.ensurePolling();
    });
  }

  private updateState(partial: Partial<BackendHealthState>) {
    const nextStatus = partial.status ?? this.state.status;
    const nextState = {
      ...this.state,
      ...partial,
      status: nextStatus,
      isOnline: nextStatus === "healthy",
    };

    // Only notify listeners if meaningful state changed
    const meaningfulChange =
      this.state.status !== nextState.status ||
      this.state.error !== nextState.error ||
      this.state.message !== nextState.message;

    this.state = nextState;

    if (meaningfulChange) {
      this.listeners.forEach((listener) => listener(this.state));
    }
  }

  private ensurePolling() {
    if (!tauriBackendService.getBackendUrl() || this.intervalId !== null) {
      return;
    }
    document.addEventListener("visibilitychange", this.onVisibility);
    this.onVisibility();
  }

  private onVisibility = () => {
    if (this.intervalId !== null) clearInterval(this.intervalId);
    if (!document.hidden && this.intervalId !== null) void this.pollOnce();
    this.intervalId = setInterval(
      () => {
        void this.pollOnce();
      },
      document.hidden ? 30_000 : this.intervalMs,
    );
  };

  private stopPolling() {
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.intervalId !== null) clearInterval(this.intervalId);
    this.intervalId = null;
  }

  private async pollOnce(): Promise<boolean> {
    try {
      const healthy = await tauriBackendService.checkBackendHealth();
      const status = tauriBackendService.getBackendStatus();
      if (!healthy && (status === "starting" || status === "stopped")) {
        this.updateState({ status, error: null });
        return false;
      }
      if (healthy) {
        this.updateState({
          status: "healthy",
          message: i18n.t("backendHealth.online", "Backend Online"),
          error: null,
        });
      } else {
        this.updateState({
          status: "unhealthy",
          message: i18n.t("backendHealth.offline", "Backend Offline"),
          error: i18n.t("backendHealth.offline", "Backend Offline"),
        });
      }
      return healthy;
    } catch (error) {
      console.error("[BackendHealthMonitor] Health check failed:", error);
      this.updateState({
        status: "unhealthy",
        message: i18n.t("backendHealth.unavailable", "Backend is unavailable"),
        error: i18n.t("backendHealth.offline", "Backend Offline"),
      });
      return false;
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    if (this.listeners.size === 1) {
      this.ensurePolling();
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.stopPolling();
      }
    };
  }

  getSnapshot = (): BackendHealthState => this.state;
  getServerSnapshot = this.getSnapshot;

  async checkNow(): Promise<boolean> {
    return this.pollOnce();
  }
}

export const backendHealthMonitor = new BackendHealthMonitor();
