import { RoutePath } from 'src/data/Routes';
import { GLOB } from 'src/util/Glob';
import { DomUtil } from 'src/util/DomUtil';
import { Log } from 'src/service/log.service';
import { exitFullScreen } from 'src/hook/useFullScreen';
import { create } from 'zustand';
import { AUTOPLAY_INTERVAL_FALLBACK_S } from './autoplayConst';
import { readAutoplayFolderContext, type AutoplayFolderContext } from './autoplayFolderContext';
import type { AutoplayFolderKind, AutoplayQueueItem } from './autoplayQueue';

/** Folder picked in the context menu, waiting for the user to confirm in the start modal. */
export interface AutoplayTarget {
  /** null is the dashboard tree root. */
  folderId: string | null;
  /** Which id space `folderId` belongs to - folder ids and user group ids overlap. */
  folderKind: AutoplayFolderKind;
  folderLabel: string;
}

interface AutoplayState {
  /** Set while the start modal is open. */
  target: AutoplayTarget | null;
  active: boolean;
  queue: AutoplayQueueItem[];
  folderLabel: string;
  index: number;
  intervalS: number;
  /** Interval the session started with, so the control bar can still offer it after a switch. */
  startIntervalS: number;
  /** The user pressed Pause. Survives the tab being hidden and shown again. */
  paused: boolean;
  /** The tab is in the background - the countdown is frozen, but this is not a manual pause. */
  hidden: boolean;
  remainingMs: number;
  /**
   * When both timers stopped because the session is paused or the tab is hidden. Thawing shifts
   * `deadlineAt` and `waitingSince` by the frozen span, so neither expires over a pause.
   */
  frozenAt: number | null;
  /** Wall-clock end of the current countdown; null while waiting for a mount. */
  deadlineAt: number | null;
  /** Set while waiting for the expected dashboard to mount; the countdown has not started yet. */
  waitingSince: number | null;
  /** Successful shows since the loop last wrapped - a whole loop with none stops playback. */
  shownInLoop: number;
  /** Pathname autoplay navigated to last; anything else means someone else navigated. */
  expectedPath: string | null;
  /** Bumped for every navigation autoplay wants, so repeating a position still re-navigates. */
  navSeq: number;
  /** TV mode: the dashboard area is the browser's fullscreen element. */
  tvActive: boolean;
  /** Folder of the dashboard on screen, playing or not - the control bar needs it either way. */
  folder: AutoplayFolderContext | null;
  /** The user opened the control bar from the dashboard toolbar. */
  barOpen: boolean;
}

const INITIAL: AutoplayState = {
  target: null,
  active: false,
  queue: [],
  folderLabel: '',
  index: 0,
  intervalS: AUTOPLAY_INTERVAL_FALLBACK_S,
  startIntervalS: AUTOPLAY_INTERVAL_FALLBACK_S,
  paused: false,
  hidden: false,
  remainingMs: 0,
  frozenAt: null,
  deadlineAt: null,
  waitingSince: null,
  shownInLoop: 0,
  expectedPath: null,
  navSeq: 0,
  tvActive: false,
  folder: null,
  barOpen: false,
};

export const useAutoplayStore = create<AutoplayState>()(() => ({ ...INITIAL }));

/**
 * True between autoplay asking for a dashboard and that dashboard reporting itself mounted.
 * Module state rather than store state: DashboardPart's unmount cleanup reads it during the
 * commit that removes it, before any effect of the incoming dashboard has run.
 */
let navigating = false;

/** Dashboard currently rendered by DashboardPart, if any. */
let mountedDashboardId: string | null = null;

/**
 * The clock both timers are measured against: frozen time while paused or hidden, so a deadline
 * set during a pause still gets its full interval once playback resumes.
 */
function clockNow(state: AutoplayState): number {
  return state.frozenAt ?? Date.now();
}

/** Starts or ends the freeze, moving both timers by however long it lasted. */
function withFreeze(state: AutoplayState, frozen: boolean): Partial<AutoplayState> {
  if (frozen === (state.frozenAt != null)) return {};
  if (frozen) return { frozenAt: Date.now() };

  const shiftMs = Date.now() - state.frozenAt;
  return {
    frozenAt: null,
    deadlineAt: state.deadlineAt == null ? null : state.deadlineAt + shiftMs,
    waitingSince: state.waitingSince == null ? null : state.waitingSince + shiftMs,
  };
}

/** Whether the transition unmounting a dashboard right now was started by autoplay. */
export function isAutoplayNavigating(): boolean {
  return navigating;
}

export function dashboardPath(dashboardId: string): string {
  return RoutePath.DASHBOARD + '/' + dashboardId;
}

export function openAutoplayModal(target: AutoplayTarget): void {
  useAutoplayStore.setState({ target });
}

export function closeAutoplayModal(): void {
  useAutoplayStore.setState({ target: null });
}

/** Starts on the dashboard already open when the queue holds it, otherwise at the top. */
export function startAutoplay(queue: AutoplayQueueItem[], folderLabel: string, intervalS: number): void {
  const openAt = queue.findIndex(item => item.id === mountedDashboardId);

  useAutoplayStore.setState(state => ({
    target: null,
    active: true,
    queue,
    folderLabel,
    index: openAt < 0 ? 0 : openAt,
    intervalS,
    startIntervalS: intervalS,
    paused: false,
    hidden: document.hidden,
    remainingMs: intervalS * 1000,
    frozenAt: document.hidden ? Date.now() : null,
    deadlineAt: null,
    waitingSince: Date.now(),
    shownInLoop: 0,
    expectedPath: null,
    navSeq: state.navSeq + 1,
  }));
}

export function stopAutoplay(message?: string): void {
  if (!useAutoplayStore.getState().active) return;

  // the bar is the only way out of TV mode, so it cannot outlive the session
  exitTvMode();

  const wasNavigating = navigating;
  navigating = false;
  // the folder outlives the session: the bar stays on this dashboard, ready to play again
  useAutoplayStore.setState(state => ({
    ...INITIAL, navSeq: state.navSeq, intervalS: state.intervalS, folder: state.folder, barOpen: state.barOpen,
  }));

  // a mid-transition stop leaves no dashboard mounted to restore the chrome it skipped
  if (wasNavigating) exitFullScreen();

  if (message) Log.warn(message);
}

/**
 * Moves the queue by `step`. A wrap that showed nothing at all means every dashboard failed,
 * which is worth stopping over; stepping by hand is the user's business and never stops.
 */
export function advanceAutoplay(step = 1, byUser = false): void {
  const state = useAutoplayStore.getState();
  if (!state.active || !state.queue.length) return;

  let index = state.index + step;
  let shownInLoop = state.shownInLoop;
  if (index >= state.queue.length) {
    if (!byUser && !shownInLoop) {
      stopAutoplay('None of the dashboards in this folder could be opened. Autoplay stopped.');
      return;
    }
    index = 0;
    shownInLoop = 0;
  } else if (index < 0) {
    index = state.queue.length - 1;
  }

  useAutoplayStore.setState({
    index,
    shownInLoop,
    waitingSince: clockNow(state),
    deadlineAt: null,
    navSeq: state.navSeq + 1,
  });
}

/**
 * The user opened another dashboard of the playing folder by hand: continue the loop from it
 * rather than ending the session. Re-navigating is left to the usual navSeq effect, which finds
 * the dashboard already open and only waits for its mount.
 */
export function resyncAutoplay(index: number): void {
  useAutoplayStore.setState(state => ({
    index,
    waitingSince: clockNow(state),
    deadlineAt: null,
    navSeq: state.navSeq + 1,
  }));
}

/**
 * Puts the dashboard area into browser fullscreen. `tvActive` is left to the fullscreenchange
 * listener: a request the browser refuses must not look like a mode that started.
 */
export async function enterTvMode(): Promise<void> {
  const root = document.getElementById(DomUtil.TV_ROOT_ID);
  if (!root?.requestFullscreen) {
    Log.warn('This browser does not allow fullscreen, TV mode cannot be started.');
    return;
  }

  try {
    await root.requestFullscreen();
  } catch {
    Log.warn('The browser refused fullscreen, TV mode cannot be started.');
  }
}

export function exitTvMode(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
}

/** Closing the bar ends playback - nothing else would be left to control it. */
export function toggleAutoplayBar(): void {
  if (!useAutoplayStore.getState().barOpen) {
    useAutoplayStore.setState({ barOpen: true });
    return;
  }
  stopAutoplay();
  useAutoplayStore.setState({ barOpen: false, target: null });
}

export function setTvActive(tvActive: boolean): void {
  useAutoplayStore.setState({ tvActive });
}

export function toggleAutoplayPause(): void {
  useAutoplayStore.setState(state => {
    const paused = !state.paused;
    return { paused, ...withFreeze(state, paused || state.hidden) };
  });
}

/**
 * The interval both entry points write to: the bar before a session exists, and the start modal
 * when one begins. A new interval restarts the countdown, but never resumes a manual pause.
 */
export function setAutoplayInterval(intervalS: number): void {
  useAutoplayStore.setState(state => !state.active || state.waitingSince != null
    ? { intervalS }
    : { intervalS, remainingMs: intervalS * 1000, deadlineAt: clockNow(state) + intervalS * 1000 });
}

export function setAutoplayHidden(hidden: boolean): void {
  useAutoplayStore.setState(state => ({ hidden, ...withFreeze(state, hidden || state.paused) }));
}

export function setAutoplayNavigating(value: boolean): void {
  navigating = value;
}

export function getMountedDashboardId(): string | null {
  return mountedDashboardId;
}

/** DashboardPart reports itself here; only the dashboard autoplay asked for starts a countdown. */
export function reportDashboardMounted(dashboardId: string | undefined): void {
  if (!dashboardId) return;
  mountedDashboardId = dashboardId;
  refreshAutoplayFolder();

  const state = useAutoplayStore.getState();
  if (!state.active || state.waitingSince == null || state.queue[state.index]?.id !== dashboardId) return;

  navigating = false;
  useAutoplayStore.setState({
    waitingSince: null,
    remainingMs: state.intervalS * 1000,
    deadlineAt: clockNow(state) + state.intervalS * 1000,
    shownInLoop: state.shownInLoop + 1,
  });
}

export function reportDashboardUnmounted(dashboardId: string | undefined): void {
  if (mountedDashboardId === dashboardId) mountedDashboardId = null;
}

/** Re-read on navigation and on menu changes - either can move the folder or its count. */
export function refreshAutoplayFolder(): void {
  const folder = readAutoplayFolderContext(GLOB.selectedItem?.itemId ?? null);
  const current = useAutoplayStore.getState().folder;
  const same = current?.folderId === folder?.folderId && current?.folderKind === folder?.folderKind
    && current?.dashboardCount === folder?.dashboardCount && current?.folderLabel === folder?.folderLabel;
  if (!same) useAutoplayStore.setState({ folder });
}
