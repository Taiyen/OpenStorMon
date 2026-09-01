import { StateTimelineStateConfig as StateConfig } from "@dto/pageResponse.dto";
import { ItemDefinition, Span } from "dnd-timeline";

// Re-export StateConfig from DTO for backward compatibility
export type { StateConfig };

export interface SpanState<TState extends string | number> extends Span {
  state: TState;
  tooltipValue?: string; // Additional value for tooltip display (e.g., Cartridge name, Job name)
  mergedCount?: number; // When set, this block is a coalesced run of N items (zoomed-out view)
}

export interface ItemStateDefinition<TState extends string | number> extends ItemDefinition {
  span: SpanState<TState>;
}