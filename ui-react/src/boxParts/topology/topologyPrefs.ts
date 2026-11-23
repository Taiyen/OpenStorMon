import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useAppGlobStore } from "src/appGlobalStore";
import { MenuNode } from "src/model/MenuNode";
import { DomUtil } from "src/util/DomUtil";
import { SummaryPosition } from "./component/NodeSummaryPanel";

interface TopologyLayoutPrefs {
  summaryOpen: boolean;
  summaryPosition: SummaryPosition;
  summarySize?: number;
  sideMenuWidth: number;
}

const SUMMARY_SIZE = {
  vertical: { min: 200, default: 300 },
  horizontal: { min: 230, default: 360 },
};

const isVerticalPosition = (position: SummaryPosition): boolean => position === 'top' || position === 'bottom';

interface TopologyPrefsState {
  layout: TopologyLayoutPrefs;
  setLayout: (prefs: Partial<TopologyLayoutPrefs>) => void;
  lastTopology?: string; // Menu node key of the topology the user opened last, from the Settings > Tools > Topology
  setLastTopology: (topology: string) => void;
  reset: () => void;
}

const STORAGE_KEY = "xm-topology";
const initialState: Pick<TopologyPrefsState, "layout"> = {
  layout: {
    summaryOpen: true,
    summaryPosition: "right",
    sideMenuWidth: 288,
  },
};

const usePrefsStore = create<TopologyPrefsState>()(
  persist(
    (set) => ({
      ...initialState,
      setLayout: (prefs) =>
        set((state) => ({
          layout: { ...state.layout, ...prefs },
        })),
      setLastTopology: (lastTopology) => set({ lastTopology }),
      reset: () => {
        set(initialState);
        void usePrefsStore.persist.clearStorage();
      },
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      merge: (persisted, current) => {
        const stored = persisted as Partial<TopologyPrefsState> | undefined;
        return {
          ...current,
          ...stored,
          layout: { ...current.layout, ...stored?.layout },
        };
      },
    }
  )
);

if (globalThis.window !== undefined) {
  globalThis.window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      void usePrefsStore.persist.rehydrate();
    }
  });
}

export interface TopologyLayout {
  isSummaryOpen: boolean;
  setIsSummaryOpen: (open: boolean) => void;
  summaryPos: SummaryPosition;
  setSummaryPos: (position: SummaryPosition) => void;
  summaryVertical: boolean;
  summaryFirst: boolean;
  summarySize: number;
  summaryMinSize: number;
  onSummaryResize: (sizes: number[]) => void;
  sideMenuWidth: number;
  onSideMenuResize: (sizes: number[]) => void;
}

export const useTopologyLayout = (): TopologyLayout => {
  const summaryOpen = usePrefsStore(state => state.layout.summaryOpen);
  const summaryPosition = usePrefsStore(state => state.layout.summaryPosition);
  const setLayout = usePrefsStore(state => state.setLayout);
  const { summarySize: storedSummarySize, sideMenuWidth } = usePrefsStore.getState().layout;

  const summaryVertical = isVerticalPosition(summaryPosition);
  const summaryFirst = summaryPosition === 'left' || summaryPosition === 'top';
  const summarySizeLimits = SUMMARY_SIZE[summaryVertical ? 'vertical' : 'horizontal'];

  return {
    isSummaryOpen: summaryOpen,
    setIsSummaryOpen: open => {
      DomUtil.animateMenu();
      setLayout({ summaryOpen: open });
    },
    summaryPos: summaryPosition,
    setSummaryPos: position => setLayout(isVerticalPosition(position) === summaryVertical
      ? { summaryPosition: position }
      : { summaryPosition: position, summarySize: undefined }),
    summaryVertical,
    summaryFirst,
    summarySize: Math.max(summarySizeLimits.min, storedSummarySize ?? summarySizeLimits.default),
    summaryMinSize: summarySizeLimits.min,
    onSummaryResize: sizes => {
      const px = Math.round(sizes[summaryFirst ? 0 : 1]);
      if (px)
        setLayout({ summarySize: px });
    },
    sideMenuWidth,
    onSideMenuResize: sizes => setLayout({ sideMenuWidth: Math.round(sizes[0]) }),
  };
};

export const getLastTopology = (): string | undefined => usePrefsStore.getState().lastTopology;

/** Leaf of the Topology menu the user opened last, undefined when there is none or it is gone. */
export const findLastTopologyNode = (children: MenuNode[]): MenuNode => {
  const key = getLastTopology();
  if (!key)
    return undefined;

  const find = (nodes: MenuNode[]): MenuNode => {
    for (const node of nodes ?? []) {
      if (node.isLeaf && node.key === key)
        return node;

      const found = find(node.children);
      if (found)
        return found;
    }

    return undefined;
  };

  return find(children);
};

export const rememberTopologyNode = (node: MenuNode): void => {
  if (node?.isLeaf && isTopologyNode(node))
    usePrefsStore.getState().setLastTopology(node.key as string);
};

const isTopologyNode = (node: MenuNode): boolean => {
  const search = (nodes: MenuNode[]): boolean =>
    !!nodes?.some(topology => topology.key === node.key || search(topology.children));

  return search(useAppGlobStore.getState().topologyMenu);
};
