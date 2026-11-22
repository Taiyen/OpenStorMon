import { Any } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { AdminGroup } from '@entity/adminGroup.entity';
import { User as UserEntity } from '@entity/user.entity';
import { RULE_TYPE } from '@const/adminGroups.constants';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';

/**
 * Delegated administration: group 1 administers everything, any other group only the
 * classes and hw types granted to it in admin_groups. Readonly users administer nothing.
 * @param user must be loaded with its groups
 */
export async function mayAdminister(user: UserEntity, classValue?: string, hwTypeValue?: string): Promise<boolean> {
  if (!user || user.readonly) {
    return false;
  }

  const groupIds = user.groups.map(group => group.group_id);
  if (ACLCheck.isEverythingGranted(groupIds)) {
    return true;
  }

  const filtered = await ACLCheck.filter(groupIds, [{ class: classValue }, { hw_type: hwTypeValue }], undefined, true);
  return (filtered.length > 0);
}
