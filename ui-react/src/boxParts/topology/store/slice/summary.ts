import { SyncBoxSlice } from "src/appGlobalStore";
import { DEFAULT_GRAPH_CONTROLS } from "src/component/graph/XmGraphControls";
import { Slice } from "../store";

export interface SummarySlice {
  /** Kept here, not in the panel: moving the panel remounts it, see TopologyScreen. */
  summaryGraphControls: SyncBoxSlice;
  setSummaryGraphControls: (value: SyncBoxSlice) => void;
}

export const summarySlice: Slice<SummarySlice> = set => ({
  summaryGraphControls: DEFAULT_GRAPH_CONTROLS,
  setSummaryGraphControls: summaryGraphControls => set({ summaryGraphControls }),
});
