import { getDataSource } from '@xormon/config/dataSource';
import { User as UserEntity } from '@entity/user.entity';
import { ACLCheck } from '../../acl/ACLCheck';
import { ArchitectureService } from '../../architecture/architecture.service';
import { deviceLevelItems } from '../../public/architecture/device-level.public';
import { XbotDeviceCounter } from './pyxbot-agent.types';

// NG's own count of the devices a user sees, as the public device list counts them (items.public.service: devices).
// Registered in the module only, so the bridge's service and its tests never load NG's data source.
export function deviceCounterOf(architecture: ArchitectureService): XbotDeviceCounter {
  return async (userId: number) => {
    // the groups the chat's key reads NG with (ApiKey.getUserByApiKey), not a session's: they differ for LDAP and SSO
    const user = await getDataSource().getRepository(UserEntity).findOne({ where: { user_id: userId }, relations: { groups: true } });
    const groups = (user?.groups ?? []).map((group) => group.group_id);
    const ids = [...new Set((await deviceLevelItems(architecture)).map((item) => item.item_id))];
    return ids.length ? (await ACLCheck.filterItems(groups, ids)).length : 0;
  };
}
