import { IObjectRelation, VbrObjectType } from "../../../Types";

export abstract class BaseInfrastructureObject implements IObjectRelation {
  objectId: number;
  objectName: string;
  objectType: VbrObjectType;
  parentId: number | null;
  parentName: string | null;
  parentType: VbrObjectType | null;

  protected constructor(data: Partial<BaseInfrastructureObject> = {}) {
    Object.assign(this, data);
  }

  abstract getObjectId(): number;
}