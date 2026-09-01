import { useEffect } from "react";
import { reloadPage } from "src/menu/left/SideNavBar";

const activeReloads: number[] = [];
let interval = 0;
/**
 * Reloads current page after reload timeout, on multiple calls reloads after shortest timeout only
 * @param reload reload interval in minutes
 */
export const useReloadPage = (reload: number) => {
  useEffect(() => {
    if (!reload) return;
    const min = Math.min(...activeReloads);
    activeReloads.push(reload);
    if (reload < min) {
      window.clearInterval(interval);
      interval = window.setInterval(() => {
        reloadPage();
      }, reload * 60 * 1000);
    }
    return () => {
      // each reload destroys components, would need just data reload to keep them
      activeReloads.splice(activeReloads.findIndex(r => r === reload), 1);
      if (!activeReloads.length) {
        window.clearInterval(interval);
      } else {
        const min = Math.min(...activeReloads);
        if (min > reload) {
          window.clearInterval(interval);
          interval = window.setInterval(() => reloadPage(), min * 60 * 1000);
        }
      }
    }
  }, [reload]);
}