import { BOX_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { Status } from '@xormon/common/healthStatus.dto';
import { Box, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { HealthStatus as HealthStatusEntity } from '@xormon/entity/healthStatus.entity';
import { In } from 'typeorm';
import { HealthStatus } from '../HealthStatus';
import { Table } from '../Table';
import { URL } from '../URL';
import { Request } from 'express';
import {
  FortigateStatusRow,
  bgpSeverity,
  compareStatusRows,
  haRoleLabel,
  isFortigateSslVpnItem,
  linkSeverity,
  ospfSeverity,
  propsMap,
  sdwanSeverity,
  severitySortOrder,
  vpnSeverity,
} from './FortigateSummarySupport';

function statusFromSeverity(severity: FortigateStatusRow['severity']): Status {
  if (severity === 'error') return STATUS.CRITICAL;
  if (severity === 'warning') return STATUS.WARNING;
  return STATUS.OK;
}

function itemUrl(item: ObjectItem | undefined, groupId?: string): string | undefined {
  if (!item) return undefined;
  const url = new URL();
  return url.generateFromObject(item, undefined, groupId) || undefined;
}

export class FortigateSummaryStatusTable {
  static async build(deviceItemId: string, request: Request, groupId?: string): Promise<Box[]> {
    const device = await getDataSource().getRepository(ObjectItem).findOne({
      where: { item_id: deviceItemId },
      relations: { properties: true },
    });
    const deviceProps = propsMap(device?.properties);

    const relations = await getDataSource().getRepository(ItemRelation).find({
      relations: { _child: { properties: true } },
      where: {
        parent: deviceItemId,
        _child: { hw_type: HwTypeKey.FORTIGATE },
      },
    });

    const rows: FortigateStatusRow[] = [];

    for (const rel of relations) {
      const item = rel._child;
      if (!item) continue;
      const props = propsMap(item.properties);

      switch (item.subsystem) {
        case 'sdwanmember': {
          const severity = sdwanSeverity(props.member_status);
          rows.push({
            area: 'SD-WAN',
            name: item.label,
            state: props.member_status || 'unknown',
            detail: [props.interface, props.sla].filter(Boolean).join(' / '),
            severity,
            sortOrder: severitySortOrder(severity),
            item,
          });
          break;
        }
        case 'vpntunnel': {
          if (isFortigateSslVpnItem(item)) continue;
          const severity = vpnSeverity(props.tunnel_status);
          rows.push({
            area: 'VPN',
            name: props.name || item.label,
            state: props.tunnel_status || 'unknown',
            detail: [props.type, props.remote_gateway].filter(Boolean).join(' / '),
            severity,
            sortOrder: severitySortOrder(severity),
            item,
          });
          break;
        }
        case 'linkmonitor': {
          const severity = linkSeverity(props.probe_status);
          rows.push({
            area: 'Link',
            name: item.label,
            state: props.probe_status || 'unknown',
            detail: [props.monitor, props.link].filter(Boolean).join(' / '),
            severity,
            sortOrder: severitySortOrder(severity),
            item,
          });
          break;
        }
        case 'hamember': {
          const role = haRoleLabel(props);
          const severity: FortigateStatusRow['severity'] =
            role === 'PRIMARY' ? 'ok' : 'warning';
          rows.push({
            area: 'HA',
            name: props.hostname || item.label,
            state: role,
            detail: [
              props.priority ? `priority ${props.priority}` : '',
              props.serial ? `SN ${props.serial}` : '',
            ].filter(Boolean).join(', '),
            severity,
            sortOrder: severitySortOrder(severity),
            item,
          });
          break;
        }
        case 'bgpneighbor': {
          const severity = bgpSeverity(props.state);
          rows.push({
            area: 'BGP',
            name: item.label,
            state: props.state || 'unknown',
            detail: [
              props.remote_as ? `AS${props.remote_as}` : '',
              props.paths ? `${props.paths} paths` : '',
            ].filter(Boolean).join(', '),
            severity,
            sortOrder: severitySortOrder(severity),
            item,
          });
          break;
        }
        case 'ospfneighbor': {
          const severity = ospfSeverity(props.state);
          rows.push({
            area: 'OSPF',
            name: props.neighbor_ip || item.label,
            state: props.state || 'unknown',
            detail: props.router_id ? `router-id ${props.router_id}` : '',
            severity,
            sortOrder: severitySortOrder(severity),
            item,
          });
          break;
        }
        default:
          break;
      }
    }

    const alarmCount = Number.parseInt(deviceProps.sensor_alarms || '0', 10);
    if (alarmCount > 0) {
      rows.push({
        area: 'Sensors',
        name: `${alarmCount} alarm${alarmCount === 1 ? '' : 's'}`,
        state: 'ALARM',
        detail: 'See Sensors folder',
        severity: 'error',
        sortOrder: severitySortOrder('error'),
      });
    }

    const apItems = relations
      .map(r => r._child)
      .filter((i): i is ObjectItem => Boolean(i && i.subsystem === 'managedap'));
    if (apItems.length) {
      const hsEntities = await getDataSource().getRepository(HealthStatusEntity).find({
        where: { item_id: In(apItems.map(i => i.item_id)) },
      });
      let down = 0;
      for (const hs of hsEntities) {
        const st = HealthStatus.transformEntityStatus(hs.status);
        if (st !== STATUS.OK) {
          down++;
        }
      }
      const severity: FortigateStatusRow['severity'] = down > 0 ? 'warning' : 'ok';
      rows.push({
        area: 'FortiAP',
        name: `${apItems.length} AP${apItems.length === 1 ? '' : 's'}`,
        state: down > 0 ? `${down} down` : 'OK',
        detail: down > 0 ? 'See FortiAP folder' : 'All connected',
        severity,
        sortOrder: severitySortOrder(severity),
      });
    }

    rows.sort(compareStatusRows);

    const boxes: Box[] = [];

    if (!rows.length) {
      boxes.push({
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: 'Status',
      } as TextBox);
      boxes.push({
        type: BOX_TYPE.TextBox,
        text: 'No connectivity subsystems configured on this device.',
      } as TextBox);
      return boxes;
    }

    const problemCount = rows.filter(r => r.severity !== 'ok').length;
    boxes.push({
      type: BOX_TYPE.TextBox,
      styleClass: TEXT_STYLE_CLASS.h2,
      text: 'Status',
    } as TextBox);
    if (problemCount === 0) {
      boxes.push({
        type: BOX_TYPE.TextBox,
        text: `All checks passed (${rows.length} monitored items).`,
      } as TextBox);
    } else {
      boxes.push({
        type: BOX_TYPE.TextBox,
        text: `${problemCount} item${problemCount === 1 ? '' : 's'} need attention.`,
      } as TextBox);
    }

    const table = new Table()
      .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Area' })
      .addHeader({ value: 'Name' })
      .addHeader({ value: 'State' })
      .addHeader({ value: 'Detail' });

    for (const row of rows) {
      const bgStatus = statusFromSeverity(row.severity);
      table.addRow([
        { order: 0, value: bgStatus, bgStatus },
        { order: 1, value: row.area },
        {
          order: 2,
          value: row.name,
          url: itemUrl(row.item, groupId),
        },
        { order: 3, value: row.state },
        { order: 4, value: row.detail || ' ' },
      ]);
    }

    table.setStretch();
    boxes.push(table.generateBox());
    return boxes;
  }
}
