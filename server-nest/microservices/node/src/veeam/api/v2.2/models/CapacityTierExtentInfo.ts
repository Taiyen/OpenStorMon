import { BaseTierExtent } from "./BaseTierExtent";

export class CapacityTierExtentInfo extends BaseTierExtent {
  immutabilityIntervalDays: number | null;

  constructor(data: Partial<CapacityTierExtentInfo>) {
    super(data);
    Object.assign(this, data);
  }
}
