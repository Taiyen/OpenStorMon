import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { FourGraphBox, Page, Tab } from '@dto/pageResponse.dto';
import type { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Lan } from '@xormon/service/metrics/Classes';
import { metricTypes } from '@xormon/service/metrics/Definitions';
import { In } from 'typeorm';
import { PaloaltoBasePage, PALOALTO_SECTIONS, PaloaltoSection } from '../base/PaloaltoPageBase';

type PaloaltoSensorCategory = 'temperature' | 'fan' | 'power' | 'voltage' | 'other';

const sensorCategory = (item: ObjectItem): PaloaltoSensorCategory => {
  const properties = Object.fromEntries(
    (item.properties || []).map(property => [property.property_name, property.property_value?.toLowerCase() || ''])
  );
  // `sensor_type` is set by the collector; the rest covers items saved before it.
  if (['temperature', 'fan', 'power', 'voltage', 'other'].includes(properties.sensor_type)) {
    return properties.sensor_type as PaloaltoSensorCategory;
  }
  const raw = [properties.type, properties.name, item.label].filter(Boolean).join(' ').toLowerCase();
  if (raw.includes('temp') || raw.includes('thermal') || ['c', '°c', 'celsius'].includes(properties.unit)) return 'temperature';
  if (raw.includes('fan')) return 'fan';
  if (raw.includes('power') || raw.includes('psu')) return 'power';
  if (raw.includes('volt')) return 'voltage';
  return 'other';
};

export abstract class PaloaltoInventoryPage extends PaloaltoBasePage {
  protected abstract readonly section: PaloaltoSection;

  async getPage(): Promise<Page> {
    const items = await this.loadScope(this.section.subsystem);
    if (!items.length) {
      this.page = this.emptyPage(this.section.title, `No Palo Alto ${this.section.itemLabel} objects were found.`);
      return this.page;
    }

    const tabs: Tab[] = [];
    const configuration = await this.configurationTab(this.section, items);
    const health = await this.healthTab(this.section, items);
    if (configuration) tabs.push({ ...configuration, title: 'Configuration' });
    if (health) tabs.push({ ...health, title: 'Health Status' });

    this.page = new Page(this.section.title, tabs);
    return this.page;
  }
}

abstract class PaloaltoMetricInventoryPage extends PaloaltoBasePage {
  protected abstract readonly section: PaloaltoSection;

  private graph(metrics: any[], items: ObjectItem[]): FourGraphBox {
    return {
      type: BOX_TYPE.FourGraphBox,
      metrics,
      uuids: items.map(item => item.item_id),
      aggregated: false,
      skipNull: true,
    } as FourGraphBox;
  }

  private sensorMetric(metric: any, items: ObjectItem[]): any {
    if (this.section.subsystem !== 'sensor' || items.length !== 1) return metric;
    const properties = this.propertyMap(items[0]);
    const category = sensorCategory(items[0]);
    const typed = category === 'temperature'
      ? { ...metricTypes.temperature, label: 'Temperature' }
      : category === 'fan'
        ? { ...metricTypes.rpm, label: 'Fan Speed' }
        : category === 'power'
          ? { ...metricTypes.power, label: 'Power' }
          : category === 'voltage'
            ? { ...metricTypes.voltage, label: 'Voltage' }
            : { unitLabel: properties.unit || metric.unitLabel, label: 'Reading' };
    return { ...metric, ...typed, metric: metric.metric, type: metric.type, stacked: metric.stacked, order: metric.order };
  }

  async getPage(): Promise<Page> {
    let items = await this.loadScope(this.section.subsystem);
    if (!items.length) {
      this.page = this.emptyPage(this.section.title, `No Palo Alto ${this.section.itemLabel} objects were found.`);
      return this.page;
    }
    if (this.section.subsystem === 'sensor') {
      items = await this.objectItemsRepository.find({
        where: { item_id: In(items.map(item => item.item_id)) },
        relations: { properties: true },
        order: { label: 'ASC' },
      });
    }

    const tabs: Tab[] = [];
    const definitions = (Lan.technology[HwTypeKey.PALOALTO]?.subsystems?.[this.section.subsystem]?.single || {}) as Record<string, any>;
    // A single sensor shows only the tab of its own kind (power readings are stored as voltage).
    const sensorTab = this.section.subsystem === 'sensor' && items.length === 1
      ? (category => category === 'power' ? 'voltage' : category)(sensorCategory(items[0]))
      : undefined;
    for (const [key, definition] of Object.entries(definitions)) {
      if (sensorTab && sensorTab in definitions && key !== sensorTab) continue;
      if (definition.subTabs?.length) {
        const subTabs = definition.subTabs
          .filter((subTab: any) => subTab.metrics?.length)
          .map((subTab: any) => ({
            title: subTab.label,
            tabId: subTab.tabId || `paloalto-${this.section.subsystem}-${key}-${subTab.label}`,
            content: [this.graph(subTab.metrics.map((metric: any) => this.sensorMetric(metric, items)), items)],
          }));
        if (subTabs.length) {
          tabs.push({
            title: definition.label || key,
            tabId: `paloalto-${this.section.subsystem}-${key}`,
            content: [],
            subTabs,
          });
        }
        continue;
      }
      if (!definition.metrics?.length) continue;
      tabs.push({
        title: definition.label || key,
        tabId: `paloalto-${this.section.subsystem}-${key}`,
        content: [this.graph(definition.metrics.map((metric: any) => this.sensorMetric(metric, items)), items)],
      });
    }

    const title = items.length === 1 ? items[0].label : this.section.title;
    this.page = tabs.length
      ? new Page(title, tabs)
      : this.emptyPage(title, `No performance metrics are available for this ${this.section.itemLabel}.`);
    return this.page;
  }
}

export class PaloaltoRoutingpeerPage extends PaloaltoMetricInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'routingpeer')!; }
export class PaloaltoNatpoolPage extends PaloaltoMetricInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'natpool')!; }
export class PaloaltoGpgatewayPage extends PaloaltoMetricInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'gpgateway')!; }
export class PaloaltoSensorPage extends PaloaltoMetricInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'sensor')!; }
export class PaloaltoDataplanePage extends PaloaltoMetricInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'dataplane')!; }
export class PaloaltoLicensePage extends PaloaltoInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'license')!; }
export class PaloaltoCertificatePage extends PaloaltoInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'certificate')!; }
export class PaloaltoPolicyPage extends PaloaltoMetricInventoryPage { protected readonly section = PALOALTO_SECTIONS.find(item => item.subsystem === 'policy')!; }
