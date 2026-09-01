import { ObjectItem } from '@xormon/entity/objectItem.entity';

export interface IVeeamRepository {
  findByParentId(parentId: string): Promise<ObjectItem[]>;
  findById(id: string): Promise<ObjectItem | null>;
  findBySubsystem(subsystem: string, parentId: string): Promise<ObjectItem[]>;
  findBySubsystems(subsystems: string[], parentId: string): Promise<ObjectItem[]>;
}