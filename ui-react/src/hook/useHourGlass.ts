import { useCallback, useEffect, useRef, useState } from "react";

const useHourGlass = (deps: React.DependencyList, timeout?: number): [boolean, () => void] => {
  const [timeIsUp, setTimeIsUp] = useState(true);
  const timer = useRef<number>(undefined);
  const loaded = useRef(false);

  const resetTimer = useCallback(() => {
    if (!timer.current)
      return;

    clearTimeout(timer.current);
    setTimeIsUp(true);
  }, []);

  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      return;
    }

    setTimeIsUp(false);
    if (timer.current)
      clearTimeout(timer.current)

    timer.current = window.setTimeout(() => {
      setTimeIsUp(true);
    }, timeout);

    return () => clearTimeout(timer.current);
  }, [deps, timeout]);

  return [timeIsUp, resetTimer];
};

export default useHourGlass;