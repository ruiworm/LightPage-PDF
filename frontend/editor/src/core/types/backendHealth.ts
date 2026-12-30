export type BackendStatus = "stopped" | "starting" | "healthy" | "unhealthy";

export interface BackendHealthState {
  status: BackendStatus;
  message?: string | null;
  error: string | null;
  isOnline: boolean;
  /** A desktop operation may start or retry the bundled process on demand. */
  canStart?: boolean;
}
