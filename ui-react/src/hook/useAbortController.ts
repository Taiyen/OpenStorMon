import { useEffect, useMemo } from "react";

/**
 * Aborted on unmount
 */
export function useAbortController() {
  const controller = useMemo(() => new AbortController(), []);

  useEffect(() => {
    return () => controller.abort();
  }, [controller]);

  return controller;
}