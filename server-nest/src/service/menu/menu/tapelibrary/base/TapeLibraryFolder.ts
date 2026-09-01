import { UniversalGroupAbstractFolder } from '../../AbstractMenu';
import { tapeGroupQuery } from '../utils/tapeGroupId';
import { Request } from 'express';

export class TapeLibraryFolder extends UniversalGroupAbstractFolder {
  /**
   * Subsystem folders are constructed without an explicit hwType after the
   * group_id decentralization refactor. Default it from the route hw_type so
   * menu URLs don't render an empty segment (e.g. `hw_type//frame?ids=...`).
   * Subclasses that set hwType via a field initializer override this after super().
   */
  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
    if (!this.hwType) {
      const routeHwType = request?.params?.hw_type;
      this.hwType = typeof routeHwType === 'string' ? routeHwType : '';
    }
  }

  /** Append `&group_id=` to menu URLs when this folder is inside a server group. */
  protected groupQuery(): string {
    return tapeGroupQuery(this.group_id);
  }
}
