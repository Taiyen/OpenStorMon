
import { BaseInfrastructureObject } from "./BaseInfrastructureObject";

export class VbrObjectRelationsInfo extends BaseInfrastructureObject {

  constructor(data: Partial<VbrObjectRelationsInfo> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getObjectId(): number {
    return this.objectId;
  }
}
