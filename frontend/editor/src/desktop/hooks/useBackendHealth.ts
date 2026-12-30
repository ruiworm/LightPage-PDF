import { useEffect, useState, useCallback } from "react";
import { backendHealthMonitor } from "@app/services/backendHealthMonitor";
export function useBackendHealth() {
  const [health, setHealth] = useState(backendHealthMonitor.getSnapshot);
  useEffect(() => backendHealthMonitor.subscribe(setHealth), []);
  const checkHealth = useCallback(() => backendHealthMonitor.checkNow(), []);
  return {
    ...health,
    canStart: health.status === "stopped" || health.status === "unhealthy",
    checkHealth,
  };
}
