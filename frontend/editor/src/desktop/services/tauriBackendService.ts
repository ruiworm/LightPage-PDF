import { invoke } from "@tauri-apps/api/core";
import { fetch } from "@tauri-apps/plugin-http";
import { alert } from "@app/components/toast";
import i18n from "i18next";

export type BackendStatus = "stopped" | "starting" | "healthy" | "unhealthy";

export class TauriBackendService {
  private static instance: TauriBackendService;
  private backendStatus: BackendStatus = "stopped";
  private backendPort: number | null = null;
  private healthRequest: Promise<boolean> | null = null;
  private startPromise: Promise<void> | null = null;
  private lifecycle = new AbortController();
  private statusListeners = new Set<(status: BackendStatus) => void>();
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  private restartAttempts = 0;
  private static readonly MAX_RESTART_ATTEMPTS = 3;
  private static readonly STARTUP_TIMEOUT_MS = 120_000;

  static getInstance(): TauriBackendService {
    if (!TauriBackendService.instance) {
      TauriBackendService.instance = new TauriBackendService();
    }
    return TauriBackendService.instance;
  }

  getBackendStatus(): BackendStatus {
    return this.backendStatus;
  }

  get isOnline(): boolean {
    return this.backendStatus === "healthy";
  }

  getBackendPort(): number | null {
    return this.backendPort;
  }

  getBackendUrl(): string | null {
    // Use the IPv4 loopback literal, not "localhost": on macOS (and some Linux)
    // "localhost" can resolve to IPv6 ::1 first, but the bundled backend binds
    // the IPv4 wildcard, so a ::1 connection is refused and every tool shows
    // "backend offline" even though the backend is up.
    return this.backendPort ? `http://127.0.0.1:${this.backendPort}` : null;
  }

  subscribeToStatus(listener: (status: BackendStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private setStatus(status: BackendStatus) {
    if (this.backendStatus === status) {
      return;
    }
    this.backendStatus = status;
    this.statusListeners.forEach((listener) => listener(status));

    if (status === "healthy") this.restartAttempts = 0;
  }

  /** Resolves only when the native process has a port and Spring has loaded its dependencies. */
  startBackend(): Promise<void> {
    if (this.startPromise) return this.startPromise;
    if (this.isOnline) return Promise.resolve();
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = null;
    this.lifecycle.abort();
    this.lifecycle = new AbortController();
    const controller = this.lifecycle;
    this.backendPort = null;
    this.healthRequest = null;
    const timeout = setTimeout(
      () => controller.abort(new Error("Backend startup timed out")),
      TauriBackendService.STARTUP_TIMEOUT_MS,
    );
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        "abort",
        () => reject(controller.signal.reason),
        { once: true },
      );
    });
    const pending = Promise.race([this.launch(controller.signal), aborted])
      .catch((error) => {
        if (this.lifecycle === controller) {
          this.backendPort = null;
          this.setStatus("unhealthy");
        }
        throw error;
      })
      .finally(() => {
        clearTimeout(timeout);
        if (this.startPromise === pending) this.startPromise = null;
      });
    this.startPromise = pending;
    this.setStatus("starting");
    return pending;
  }

  private async launch(signal: AbortSignal) {
    await invoke("start_backend");
    while (!signal.aborted) {
      const port = await invoke<number | null>("get_backend_port");
      signal.throwIfAborted();
      if (port && (await this.ready(port, signal))) {
        signal.throwIfAborted();
        this.backendPort = port;
        this.setStatus("healthy");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, port ? 500 : 250));
    }
    signal.throwIfAborted();
  }

  private async ready(port: number, signal: AbortSignal): Promise<boolean> {
    // Native fetch keeps abort handlers on its signal after the response.
    // Detach the per-probe signal so a long session can release old responses.
    const probe = new AbortController();
    const cancel = () => probe.abort();
    signal.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(cancel, 5000);
    try {
      const response = await fetch(
        `http://127.0.0.1:${port}/api/v1/config/app-config`,
        {
          method: "GET",
          connectTimeout: 5000,
          signal: probe.signal,
        },
      );
      return response.ok && (await response.json()).dependenciesReady === true;
    } catch {
      signal.throwIfAborted();
      return false;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  }

  /** Background checks are passive. Only an operation can start an idle backend. */
  checkBackendHealth(): Promise<boolean> {
    if (this.startPromise)
      return this.startPromise.then(
        () => true,
        () => false,
      );
    if (!this.backendPort) return Promise.resolve(false);
    if (this.healthRequest) return this.healthRequest;
    const { signal } = this.lifecycle;
    const request = this.ready(this.backendPort, signal)
      .then((healthy) => {
        if (signal.aborted) return false;
        this.setStatus(healthy ? "healthy" : "unhealthy");
        if (!healthy) this.scheduleRecovery();
        return healthy;
      })
      .catch(() => false)
      .finally(() => {
        if (this.healthRequest === request) this.healthRequest = null;
      });
    this.healthRequest = request;
    return request;
  }

  private scheduleRecovery() {
    if (
      this.recoveryTimer ||
      this.restartAttempts >= TauriBackendService.MAX_RESTART_ATTEMPTS
    )
      return;
    const { signal } = this.lifecycle;
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = null;
      if (signal.aborted || this.backendStatus !== "unhealthy") return;
      this.restartAttempts++;
      const pending = this.startBackend();
      const attempt = this.lifecycle;
      void pending.catch(() => {
        if (this.lifecycle !== attempt) return;
        if (this.restartAttempts < TauriBackendService.MAX_RESTART_ATTEMPTS) {
          this.scheduleRecovery();
          return;
        }
        alert({
          alertType: "error",
          title: i18n.t(
            "backendHealth.restart.failedTitle",
            "Backend failed to restart",
          ),
          body: i18n.t("backendHealth.offline", "Backend Offline"),
          isPersistentPopup: true,
        });
      });
    }, 2000);
  }

  /** Invalidate stale replies when a window switches connection mode. */
  reset(): void {
    this.lifecycle.abort();
    this.lifecycle = new AbortController();
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = null;
    this.restartAttempts = 0;
    this.startPromise = null;
    this.healthRequest = null;
    this.backendPort = null;
    this.setStatus("stopped");
  }
}

export const tauriBackendService = TauriBackendService.getInstance();
