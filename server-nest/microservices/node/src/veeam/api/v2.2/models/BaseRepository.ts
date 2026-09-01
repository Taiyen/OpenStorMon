import { IRepository } from "../../../Types";

export abstract class BaseRepository implements IRepository {
  name: string;
  capacityBytes: number;
  freeSpaceBytes: number;
  state: string;
  type: string;
  backupServerId: number;

  protected constructor(data: Partial<BaseRepository>) {
    Object.assign(this, data);
  }

  abstract getId(): number;

  abstract getUId(): string;
}
