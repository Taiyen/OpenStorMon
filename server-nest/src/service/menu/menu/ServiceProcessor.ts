import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { getDataSource } from '../../../config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Page, Tab } from '@xormon/common/pageResponse.dto';
import { In } from 'typeorm';
import { GraphBuilder } from './GraphBuilder';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { CHART_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';
import { ConfigurationTable } from './ConfigurationTable';
import { Request } from 'express';
import { Serversp } from "@xormon/service/metrics/class/ServerSP";

import { makeHWInventory } from './Redfish';

export class ServiceProcessor {
  private type: string = 'hpeilo';
  private checked: boolean = false;
  private deviceItemId: string;

  constructor(
    private request: Request,
    private serial: string
  ) { }

  async check(): Promise<boolean> {
    const serial = await getDataSource()
      .getRepository(ItemProperty)
      .find({
        where: {
          property_name: In(['serial', 'serialnumber']),
          property_value: this.serial,
        },
        relations: {
          _item: true,
        },
      });

    const hwtypes = Object.keys(Serversp.technology);
    const candidates = serial.filter(
      (s) => (hwtypes.includes(s?._item?.hw_type) && (s?._item?.subsystem === 'device'))
    ).map((s) => ({
      hw_type: s?._item?.hw_type,
      item_id: s.item_id,
    })).sort((a, b) => {
      const lowPrio = ['hpeoneview']; // generally less perfs
      if (lowPrio.includes(a.hw_type)) {
        return 1;
      }
      if (lowPrio.includes(b.hw_type)) {
        return -1;
      }
      return a.hw_type.localeCompare(b.hw_type);
    });
    const check = candidates[0];
    if (check !== undefined) {
      this.type = check.hw_type;
      this.checked = true;
      this.deviceItemId = check.item_id;
      return true;
    }

    return false;
  }

  async genPage() {
    if (!this.checked) {
      const check = await this.check();
      if (!check) {
        throw new Error('ServiceProcessor not found');
      }
    }

    return await this.genRedfishPage();
  }

  async genRedfishPage(): Promise<Page> {
    let tabs: Tab[] = [];

    const items = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: In(['system', 'manager', 'chassis', 'powersupply', 'temperature']),
          parents: {
            parent: this.deviceItemId,
          },
        },
        relations: {
          parents: true,
        },
      });

    tabs.push({
      title: 'Power Consumption',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.HPEILO, 'chassis')
          .addItems(items.filter((i) => i.subsystem === 'chassis').map((i) => i.item_id))
          .addMetric('average_consumed_watts', CHART_TYPE.line, false, 0, Color.metric.primary)
          .setLabel('Power Consumption')
          .generateGraph(),
      ],
    });

    tabs.push({
      title: 'Power Supply',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.HPEILO, 'powersupply')
          .addItems(items.filter((i) => i.subsystem === 'powersupply').map((i) => i.item_id))
          .addMetric('average_power_output_watts', CHART_TYPE.area, true)
          .setAggregated()
          .setLabel('Power Supply')
          .generateGraph(),
      ],
    });

    tabs.push({
      title: 'Temperature',
      content: [
        new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.HPEILO, 'temperature')
          .addItems(items.filter((i) => i.subsystem === 'temperature').map((i) => i.item_id))
          .addMetric('reading_celsius', CHART_TYPE.line, false)
          .setAggregated()
          .setLabel('Temperature')
          .generateGraph(),
      ],
    });

    const systemTable = new ConfigurationTable(
      items.filter((i) => i.subsystem === 'system').map((i) => i.item_id),
      ['model', 'serialnumber', 'processorfamily', 'biosversion', 'sku', 'totalsystemmemory']
    );
    systemTable.setItemLabel('System');
    systemTable.setAcl(this.request);

    tabs.push({
      title: 'System',
      content: [await systemTable.generate()],
    });

    const chassisTable = new ConfigurationTable(
      items.filter((i) => i.subsystem === 'chassis').map((i) => i.item_id),
      ['model', 'serialnumber', 'chassistype', 'manufacturer', 'sku', 'powercapacitywatts']
    );
    chassisTable.setItemLabel('Chassis');
    chassisTable.setAcl(this.request);

    tabs.push({
      title: 'Chassis',
      content: [await chassisTable.generate()],
    });

    const hwinv = await makeHWInventory(this.deviceItemId, this.type);
    if (hwinv !== null) {
      tabs.push(hwinv);
    }

    return new Page("Service Processor", tabs);
  }
}
