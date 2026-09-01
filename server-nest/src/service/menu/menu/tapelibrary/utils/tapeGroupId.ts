/**
 * Tape menu URL helpers for server-group uniqueness.
 * Devices inside a group folder carry group_id; root-level devices do not.
 */

import { Request } from 'express';
import { In } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { User } from '@xormon/service/users/User';

/** Appends `&group_id=` when group context is present (no-op when undefined). */
export function tapeGroupQuery(group_id?: string): string {
  return group_id ? `&group_id=${group_id}` : '';
}

/** SAN-style embedded id for item_id/ids query values. */
export function tapeGroupedItemId(itemId: string, group_id?: string): string {
  return group_id ? `${itemId}&group_id=${group_id}` : itemId;
}

/**
 * Resolve the device item_ids belonging to a tape server group.
 * Scoped to the requesting user or their usergroups, mirroring the access
 * check used by TapeGroupFolder. Returns null when no group context is given,
 * signaling callers to fall back to all devices.
 */
export async function getTapeGroupDeviceItemIds(group_id?: string, request?: Request): Promise<string[] | null> {
  if (!group_id) {
    return null;
  }

  const user = request ? await User.getUserByRequest(request, true) : null;
  const groupIds = user?.groups?.map((group) => group.group_id) || [];

  const sGroup = await getDataSource().getRepository(ServerGroup).findOne({
    where: [{
      server_group_id: group_id,
      server_group_items: { isPrimary: true },
      user_id: user?.user_id
    }, {
      server_group_id: group_id,
      server_group_items: { isPrimary: true },
      group_id: In(groupIds)
    }],
    relations: {
      server_group_items: true
    }
  });

  if (!sGroup) {
    return [];
  }

  return sGroup.server_group_items.map((sgi) => sgi.item_id);
}
