import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import {
  Box,
  TextBox,
} from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { Subsystem } from '@xormon/entity/subsystem.entity';
import { PerformanceTable, PTGroup } from '../PerformanceTable';
import { isFortigateGraphTrafficPort } from './FortigateSummarySupport';

const WAN_METRICS = ['bits_data_in', 'bits_data_out', 'error_in', 'error_out'] as const;

export class FortigateSummaryWanTable {
  static async build(deviceItemId: string): Promise<Box[]> {
    const relations = await getDataSource().getRepository(ItemRelation).find({
      relations: { _child: { properties: true } },
      where: {
        parent: deviceItemId,
        _child: { hw_type: HwTypeKey.FORTIGATE, subsystem: 'physical' },
      },
    });

    const wanItems = relations
      .map(r => r._child)
      .filter((item): item is ObjectItem => Boolean(item && isFortigateGraphTrafficPort(item)));

    if (!wanItems.length) {
      return [];
    }

    const metrics = (await MetricsWrapper.getMetrics(HwTypeKey.FORTIGATE, 'physical'))
      .filter(m => WAN_METRICS.includes(m.metric as typeof WAN_METRICS[number]))
      .map(metric => ({
        label: metric.longLabel ?? metric.label,
        metric: metric.metric,
        metricType: metricTypes[metric.metricType] ?? null,
      }));

    const groups: PTGroup[] = [];
    for (const key of WAN_METRICS) {
      const metricDefinition = metrics.find(m => m.metric === key);
      if (metricDefinition) {
        groups.push({
          group: metricDefinition.label,
          id: metricDefinition.metric,
          metric: metricDefinition.metric,
          metricType: metricDefinition.metricType,
        });
      }
    }

    const now = new Date();
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);

    const subsysDef = await getDataSource().getRepository(Subsystem).findOneBy({
      hw_type: HwTypeKey.FORTIGATE,
      subsystem: 'physical',
    });

    const perfTable = new PerformanceTable(
      groups,
      { start: yesterday.getTime() / 1000, end: now.getTime() / 1000 },
      subsysDef?.label || 'Interface',
    );
    perfTable.addItemIds(wanItems.map(i => i.item_id));
    perfTable.setStretch();
    perfTable.setVisibleRows(12);

    return [
      {
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: 'WAN links',
      } as TextBox,
      await perfTable.genTable(),
    ];
  }
}
