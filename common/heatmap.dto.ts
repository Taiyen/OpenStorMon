import { BasicResponseDTO } from './basicResponse.dto';

export class Device {
  label: string;
  pools: Pool[];
}

export class Pool {
  label: string;
  item_id: string;
  heatmap_tier_id?: string;
}

export class Interval {
  color: string;
  limit: number;
}

export class ReadWriteIntervals {
  read_intervals: Interval[];
  write_intervals: Interval[];
}

export class TierBase extends ReadWriteIntervals {
  label: string;
  limit_pool: number;
  limit_volume: number;
}

export class Tier extends TierBase {
  heatmap_tier_id: string;
}

export class HeatmapTierItem {
  item_id: string;
  heatmap_tier_id: string;
}

export class DevicesResponseDTO extends BasicResponseDTO {
  data: Device[];
}

export class TiersResponseDTO extends BasicResponseDTO {
  data: Tier[];
}

export class TierResponseDTO extends BasicResponseDTO {
  data: Tier;
}
