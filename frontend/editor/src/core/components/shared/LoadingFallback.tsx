import { useEffect, useState } from "react";
import "@app/components/shared/LoadingFallback.css";

// The outer Suspense boundary can render before translations are ready.
export function LoadingFallback({ label = "Loading..." }: { label?: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 180);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;

  return (
    <div className="page-loading-status" role="status">
      {label}
    </div>
  );
}
