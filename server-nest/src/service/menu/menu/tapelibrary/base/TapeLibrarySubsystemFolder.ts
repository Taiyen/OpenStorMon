import { TapeLibraryFolder } from './TapeLibraryFolder';
import { Request } from 'express';

export class TapeLibrarySubsystemFolder extends TapeLibraryFolder {
  public subsystem: string = '';
  protected parentId?: string;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    const parentFromQuery = request?.query?.parent_id;
    this.parentId = typeof parentFromQuery === 'string' ? parentFromQuery : undefined;
  }
}
