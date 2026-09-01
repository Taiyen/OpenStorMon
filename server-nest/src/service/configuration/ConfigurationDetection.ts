import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { IConfiguration, IDefaultSubsystem, ITechnology } from '../metrics/Classes';
import { getClassDefinitions } from '../metrics/Definitions';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemPropertyChange } from '@xormon/entity/itemPropertyChange.entity';
import { Tab, TextBox, ConfigurationChangesBox, HtmlTextBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE } from '@xormon/common/constants/pageResponse.constants';
import { MetricsWrapper } from '../metrics/MetricsWrapper';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { ITableColumn, Table } from '../menu/menu/Table';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';

export interface ConfigurationDetectionArchitecture {
  [hwType: string]: {
    [subsystem: string]: string[];
  };
}

export interface PropertyArchitecture {
  [hwType: string]: {
    [subsystem: string]: IConfiguration;
  };
}

export class ConfigurationDetection {
  static getArchitecture(): ConfigurationDetectionArchitecture {
    let architecture: ConfigurationDetectionArchitecture = {};

    const classes = getClassDefinitions();
    const classKeys: string[] = Object.keys(classes);

    for (const classKey in classKeys) {
      const classKeyLabel = classKeys[classKey];
      const _class = classes[classKeyLabel]['technology'] as ITechnology<IDefaultSubsystem>;
      for (const hwTypeKey in _class) {
        for (const subsystemKey in _class[hwTypeKey]['subsystems']) {
          const subsystem = _class[hwTypeKey]['subsystems'][subsystemKey] as IDefaultSubsystem;
          if (subsystem.configuration) {
            for (const configurationKey in subsystem.configuration) {
              if (subsystem.configuration[configurationKey]?.detection) {
                if (!architecture[hwTypeKey] || architecture[hwTypeKey][subsystemKey] === undefined) {
                  architecture = this.init(architecture, hwTypeKey, subsystemKey);
                }
                architecture[hwTypeKey][subsystemKey].push(configurationKey);
              }
            }
          }
        }
      }
    }

    return architecture;
  }

  static getProperties(): PropertyArchitecture {
    let architecture: PropertyArchitecture = {};

    const classes = getClassDefinitions();
    const classKeys: string[] = Object.keys(classes);

    for (const classKey in classKeys) {
      const classKeyLabel = classKeys[classKey];
      const _class = classes[classKeyLabel]['technology'] as ITechnology<IDefaultSubsystem>;
      for (const hwTypeKey in _class) {
        for (const subsystemKey in _class[hwTypeKey]['subsystems']) {
          const subsystem = _class[hwTypeKey]['subsystems'][subsystemKey] as IDefaultSubsystem;
          if (subsystem.configuration) {
            for (const configurationKey in subsystem.configuration) {
              if (subsystem.configuration[configurationKey]?.detection) {
                if (!architecture[hwTypeKey]) {
                  architecture[hwTypeKey] = {};
                }
                if (architecture[hwTypeKey][subsystemKey] === undefined) {
                  architecture[hwTypeKey][subsystemKey] = {
                    [configurationKey]: subsystem.configuration[configurationKey],
                  };
                } else {
                  architecture[hwTypeKey][subsystemKey][configurationKey] = subsystem.configuration[configurationKey];
                }
              }
            }
          }
        }
      }
    }

    return architecture;
  }

  static init(architecture: ConfigurationDetectionArchitecture, hwType: string, subsystem: string): ConfigurationDetectionArchitecture {
    if (!architecture[hwType]) {
      architecture[hwType] = {
        [subsystem]: [],
      };
    } else if (!architecture[hwType][subsystem]) {
      architecture[hwType][subsystem] = [];
    }

    return architecture;
  }

  static async checkItemsBeforeSoftDelete(items: ObjectItem[]): Promise<void> {
    const architecture = this.getArchitecture();
    const itemsToDetect = items.filter(
      (item) =>
        architecture[item.hw_type] && architecture[item.hw_type][item.subsystem] && architecture[item.hw_type][item.subsystem].length >= 1
    );
    await getDataSource()
      .getRepository(ItemPropertyChange)
      .insert(
        itemsToDetect.map((item) => {
          return {
            item_id: item.item_id,
            property_name: 'Item Deleted',
            old_value: '',
            new_value: '',
          };
        })
      );
  }

  static async genConfigurationDetectionTab(itemId: string): Promise<Tab> {
    const itemWithProperties = await getDataSource()
      .getRepository(ObjectItem)
      .findOne({
        relations: {
          properties: true,
          hw_type_entity: true,
        },
        where: {
          item_id: itemId,
        },
      });

    if (!itemWithProperties) {
      return {
        title: 'Configuration',
        content: [
          {
            type: BOX_TYPE.TextBox,
            text: 'No configuration data found.',
          } as TextBox,
        ],
      };
    }

    const configurationDefinitions = await MetricsWrapper.getConfiguration(
      itemWithProperties.hw_type_entity.class as ClassKey,
      itemWithProperties.hw_type,
      itemWithProperties.subsystem
    );

    const dict: { [key: string]: string } = {};
    for (const itemProperty of itemWithProperties.properties) {
      dict[itemProperty.property_name] = itemProperty.property_value;
    }

    let table = new Table();

    for (const key in configurationDefinitions) {
      table.addHeader({
        value: configurationDefinitions[key].label ? configurationDefinitions[key].label : key,
        unit: configurationDefinitions[key].unit ? configurationDefinitions[key].unit : undefined,
        number: configurationDefinitions[key].unit ? true : false,
        prefix: configurationDefinitions[key].defaultPrefix ? configurationDefinitions[key].defaultPrefix : undefined,
        decimal: configurationDefinitions[key].decimal ? configurationDefinitions[key].decimal : undefined,
      });
    }

    let i = 0;
    let tableColumns: ITableColumn[] = [];
    for (const key in configurationDefinitions) {
      tableColumns.push({ order: i, value: dict[key] ? dict[key] : ' ' });
      i++;
    }
    table.addRow(tableColumns);

    return {
      title: 'Configuration',
      content: [
        table.generatePivotBox(),
        this.genConfigurationChangesTitle(),
        this.genConfigurationChangesBox(undefined, undefined, [itemId]),
      ],
    };
  }

  static genConfigurationChangesBox(hwType?: string, subsystem?: string, itemIds?: string[]): ConfigurationChangesBox {
    return {
      type: BOX_TYPE.ConfigurationChangesBox,
      hw_type: hwType,
      subsystem: subsystem,
      item_ids: itemIds,
    };
  }

  static genConfigurationChangesContent(hwType?: string, subsystem?: string, itemIds?: string[]): [HtmlTextBox, ConfigurationChangesBox] {
    return [this.genConfigurationChangesTitle(), this.genConfigurationChangesBox(hwType, subsystem, itemIds)];
  }

  static genConfigurationChangesTitle(): HtmlTextBox {
    return {
      type: BOX_TYPE.HtmlTextBox,
      html: `<h3 style="margin: 0.5em 0 0 0">Configuration changes (<a href="https://xormon.com/CFG-Tracker.php"  target="_blank">Change Tracker</a>)</h3>`,
    } as HtmlTextBox;
  }
}
