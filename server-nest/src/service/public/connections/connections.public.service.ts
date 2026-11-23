import { Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import type { PublicConnectionDeviceDTO, PublicConnectionRowDTO, PublicConnectionsQueryDTO } from './connections.public.dto';
import { getDataSource } from '../../../config/dataSource';
import { Class } from '../../../entity/class.entity';
import { HealthStatusHistory } from '../../../entity/healthStatusHistory.entity';
import { HostCfg } from '../../../entity/hostcfg.entity';
import { HostcfgRelation } from '../../../entity/hostcfgRelation.entity';
import { ACLCheck } from '../../acl/ACLCheck';
import { HealthStatusService } from '../../health_status/healthStatus.service';
import { isRootSubsystem } from '../../metrics/Definitions';
import { matchesName, parseNameSearch } from '../architecture/name-search';
import type { PublicCaller } from '../common/public-caller';

// the admin group sees every connection, as NG's own status screens do
const ADMIN_GROUP = 1;
const DEVICES_LISTED = 20;

// data is selected only because HostCfg's load subscriber needs it; nothing from it is ever returned
const HOSTCFG_SELECT = {
  hostcfg_id: true,
  label: true,
  hw_type: true,
  disabled: true,
  data_updated_at: true,
  data: true,
  ignore_health_status: true,
  ignore_health_status_reason: true,
  hw_type_entity: { hw_type: true, class: true, label: true },
  status: { hostcfg_id: true, connection: true, data: true, message: true, lastData: true, updatedAt: true },
};

type RelatedItem = { item_id: string; label: string; hw_type: string; subsystem: string };

@Injectable()
export class ConnectionsPublicService {
  constructor(private readonly healthStatusService: HealthStatusService) {}

  /** The configured connections the caller may see, with what NG knows of their state; never their configuration. */
  async list(caller: PublicCaller, query: PublicConnectionsQueryDTO = {}): Promise<PublicConnectionRowDTO[]> {
    const byName = query.name ? parseNameSearch({ search: query.name, name_op: query.name_op ?? 'eq' }) : undefined;
    const dataSource = getDataSource();
    const loaded = await dataSource.getRepository(HostCfg).find({
      select: HOSTCFG_SELECT,
      relations: { hw_type_entity: true, status: true },
      where: {
        ...(query.hw_type ? { hw_type: query.hw_type.toLowerCase() } : {}),
        ...(query.class ? { hw_type_entity: { class: query.class.toLowerCase() } } : {}),
      },
      order: { label: 'ASC' },
    });
    // the load subscriber leaves the credentials decrypted in data, so it goes before anything else reads the row
    loaded.forEach((hostcfg) => delete hostcfg.data);
    const hostcfgs = loaded.filter((hostcfg) => !byName || matchesName(hostcfg.label, byName));
    if (!hostcfgs.length) {
      return [];
    }

    const ids = hostcfgs.map((hostcfg) => hostcfg.hostcfg_id);
    const [relations, problems, classes] = await Promise.all([
      dataSource.getRepository(HostcfgRelation).find({
        // alias is selected because ObjectItem's load subscriber puts it over label and blanks label without it
        select: { hostcfg_id: true, item_id: true, _item: { item_id: true, label: true, alias: true, hw_type: true, subsystem: true } },
        relations: { _item: true },
        where: { hostcfg_id: In(ids) },
      }),
      // NG keeps a connection's own problems under its hostcfg id
      dataSource.getRepository(HealthStatusHistory).find({
        where: { item_id: In(ids), endedAt: IsNull(), silent: false },
        order: { createdAt: 'ASC' },
      }),
      dataSource.getRepository(Class).find({ select: { _class: true, label: true } }),
    ]);

    const itemsOf = new Map<string, RelatedItem[]>();
    for (const relation of relations) {
      if (!relation._item) {
        continue;
      }
      if (!itemsOf.has(relation.hostcfg_id)) {
        itemsOf.set(relation.hostcfg_id, []);
      }
      itemsOf.get(relation.hostcfg_id).push(relation._item as RelatedItem);
    }
    const admin = caller.group_ids.includes(ADMIN_GROUP);
    const itemIds = [...new Set([...itemsOf.values()].flat().map((item) => item.item_id))];
    const visible = new Set(admin ? itemIds : itemIds.length ? await ACLCheck.filterItems(caller.group_ids, itemIds) : []);
    const classLabels = new Map<string, string>(classes.map((one): [string, string] => [one._class, one.label]));

    const rows: PublicConnectionRowDTO[] = [];
    for (const hostcfg of hostcfgs) {
      const own = itemsOf.get(hostcfg.hostcfg_id) ?? [];
      const seen = own.filter((item) => visible.has(item.item_id));
      if (!admin && !seen.length) {
        // a connection without objects is seen by who may see its platform
        if (own.length || await ACLCheck.getHwTypeStatus(caller.group_ids, hostcfg.hw_type, true) !== ITEM_STATUS.granted) {
          continue;
        }
      }
      const className = hostcfg.hw_type_entity?.class ?? null;
      rows.push({
        connection_id: hostcfg.hostcfg_id,
        name: hostcfg.label,
        platform: hostcfg.hw_type,
        platform_label: hostcfg.hw_type_entity?.label ?? null,
        class: className,
        class_label: className ? classLabels.get(className) ?? null : null,
        enabled: !hostcfg.disabled,
        last_data_at: isoOf(hostcfg.data_updated_at),
        status: this.statusOf(hostcfg),
        open_problems: problems.filter((problem) => problem.item_id === hostcfg.hostcfg_id).map((problem) => ({
          type: problem.type,
          status: problem.status,
          reason: problem.reason ?? null,
          since: isoOf(problem.createdAt),
        })),
        objects: { count: seen.length, devices: devicesOf(seen) },
      });
    }
    return rows;
  }

  // NG's own reading of hostcfg_status; nothing recorded is null, never a guessed state
  private statusOf(hostcfg: HostCfg): PublicConnectionRowDTO['status'] {
    if (!hostcfg.status) {
      return null;
    }
    const entity = { ...hostcfg, hw_type_entity: hostcfg.hw_type_entity ?? { hw_type: hostcfg.hw_type, class: null, label: hostcfg.hw_type } } as HostCfg;
    return {
      data: this.healthStatusService.getStatus(entity, 'data').status,
      connection: this.healthStatusService.getStatus(entity, 'connection').status,
    };
  }
}

function devicesOf(items: RelatedItem[]): PublicConnectionDeviceDTO[] {
  return items
    .filter((item) => isRootSubsystem(item.hw_type, item.subsystem))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))
    .slice(0, DEVICES_LISTED)
    .map((item) => ({ item_id: item.item_id, label: item.label }));
}

function isoOf(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
