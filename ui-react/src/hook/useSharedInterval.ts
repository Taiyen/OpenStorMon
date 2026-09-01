import { useEffect, useRef } from "react";
import { Const } from "src/data/Const";
import { DataService } from "src/service/data.service";

/**
 * Invokes callback on the shared interval timer, see {@link DataService.invokeOnSharedInterval}
 * @param callback function to execute after interval
 * @param timeout default {@link Const.TIMEOUT_SHORT}
 */
const useSharedInterval = (callback: () => void, timeout = Const.TIMEOUT_SHORT) => {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => DataService.invokeOnSharedInterval(() => cbRef.current(), timeout), []);
};

export default useSharedInterval;
