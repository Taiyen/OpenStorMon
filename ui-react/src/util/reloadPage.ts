import { NavigateFunction } from "react-router";
import { RoutePath } from "src/data/Routes";
import { GLOB } from "src/util/Glob";

let nav: NavigateFunction;

/** SideNavBar registers the router's navigate function here so reloadPage works from anywhere. */
export function setReloadNavigate(navigate: NavigateFunction) {
  nav = navigate;
}

/** Set while the round trip through the reload route is in flight. */
let reloadTarget: string;

/**
 * Remounts the current page by navigating through the reload route and back. Calls arriving while
 * that is in flight are absorbed - taking the reload route for the current page would strand the
 * app on it, which renders nothing.
 */
export function reloadPage() {
  const currentLocation = decodeURIComponent(GLOB.location.pathname);
  if (reloadTarget || currentLocation === RoutePath.RELOAD) return;

  reloadTarget = currentLocation + GLOB.location.search + GLOB.location.hash;
  nav(RoutePath.RELOAD, { replace: true });
  setTimeout(() => {
    const target = reloadTarget;
    reloadTarget = null;
    nav(target, { replace: true });
  });
}
