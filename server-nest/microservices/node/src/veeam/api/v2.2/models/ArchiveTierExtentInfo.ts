import { BaseTierExtent } from "./BaseTierExtent";

export class ArchiveTierExtentInfo extends BaseTierExtent {
  deepArchive: boolean;

  constructor(data: Partial<ArchiveTierExtentInfo>) {
    super(data);
    Object.assign(this, data);
  }
}
