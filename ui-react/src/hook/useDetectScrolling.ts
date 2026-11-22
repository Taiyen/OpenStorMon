import { useEffect, useRef, useState } from "react";
import { DomUtil } from "src/util/DomUtil";

const useDetectScrolling = (duration: number, scrolledObject = DomUtil.MAIN_SCROLL_ID) => {
  const [durationInit] = useState(duration);
  const [isScrolled, setIsScrolled] = useState(false);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setIsScrolled(false);
      }, durationInit);
    };

    document.getElementById(scrolledObject)?.addEventListener('scroll', handleScroll);

    return () => {
      clearTimeout(timer.current);
      document.getElementById(scrolledObject)?.removeEventListener('scroll', handleScroll);
    }
  }, [durationInit, scrolledObject]);

  return isScrolled;
};

export default useDetectScrolling;