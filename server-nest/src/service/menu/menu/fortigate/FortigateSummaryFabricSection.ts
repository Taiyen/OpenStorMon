import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { SummaryBox, SummaryBoxConfigurationSection } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { HealthStatus as HealthStatusEntity } from '@xormon/entity/healthStatus.entity';
import { In } from 'typeorm';
import { HealthStatus } from '../HealthStatus';
import { URL } from '../URL';

function connectedLabel(total: number, down: number): string {
  if (down > 0) {
    return `${total} connected (${down} down)`;
  }
  return `${total} connected`;
}

/** Link only when a single target item exists — folder *-items URLs redirect to the first child. */
function optionalItemUrl(
  hwType: string,
  pageType: string,
  itemId: string,
  groupId?: string,
): string[] | undefined {
  const url = URL.generate(hwType, pageType, itemId, undefined, undefined, groupId);
  return url ? [url] : undefined;
}

async function countNonOkHealth(itemIds: string[]): Promise<number> {
  if (!itemIds.length) {
    return 0;
  }
  const hsEntities = await getDataSource().getRepository(HealthStatusEntity).find({
    where: { item_id: In(itemIds) },
  });
  let down = 0;
  for (const hs of hsEntities) {
    if (HealthStatus.transformEntityStatus(hs.status) !== STATUS.OK) {
      down++;
    }
  }
  return down;
}

export class FortigateSummaryFabricSection {
  static async build(
    deviceItemId: string,
    groupId?: string,
  ): Promise<SummaryBoxConfigurationSection | null> {
    const relations = await getDataSource().getRepository(ItemRelation).find({
      relations: { _child: true },
      where: { parent: deviceItemId },
    });

    const switches = relations
      .map(r => r._child)
      .filter((item): item is ObjectItem =>
        Boolean(item && item.hw_type === HwTypeKey.FORTISWITCH && item.subsystem === 'device'),
      );
    const apItems = relations
      .map(r => r._child)
      .filter((item): item is ObjectItem => Boolean(item && item.subsystem === 'managedap'));

    if (!switches.length && !apItems.length) {
      return null;
    }

    const data: SummaryBoxConfigurationSection['data'] = [];

    if (switches.length) {
      const switchDown = await countNonOkHealth(switches.map(sw => sw.item_id));
      const row: SummaryBoxConfigurationSection['data'][number] = {
        label: 'FortiSwitch',
        value: [connectedLabel(switches.length, switchDown)],
      };
      if (switches.length === 1) {
        row.url = optionalItemUrl(HwTypeKey.FORTISWITCH, 'device', switches[0].item_id, groupId);
      }
      data.push(row);
    }

    if (apItems.length) {
      const apDown = await countNonOkHealth(apItems.map(ap => ap.item_id));
      const row: SummaryBoxConfigurationSection['data'][number] = {
        label: 'FortiAP',
        value: [connectedLabel(apItems.length, apDown)],
      };
      if (apItems.length === 1) {
        row.url = optionalItemUrl(HwTypeKey.FORTIGATE, 'managedap', apItems[0].item_id, groupId);
      }
      data.push(row);
    }

    return {
      section: 'Security Fabric',
      data,
    };
  }

  /** Insert after Management, otherwise before Capabilities / Health Status. */
  static insertInto(summaryBox: SummaryBox, section: SummaryBoxConfigurationSection): void {
    const afterSection = 'Management';
    const managementIdx = summaryBox.sections.findIndex(s => s.section === afterSection);
    if (managementIdx >= 0) {
      summaryBox.sections.splice(managementIdx + 1, 0, section);
      return;
    }

    const insertBefore = ['Capabilities', 'Health Status'];
    for (const name of insertBefore) {
      const idx = summaryBox.sections.findIndex(s => s.section === name);
      if (idx >= 0) {
        summaryBox.sections.splice(idx, 0, section);
        return;
      }
    }

    summaryBox.sections.push(section);
  }
}
