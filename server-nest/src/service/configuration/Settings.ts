import { SettingsItem } from '@dto/settings.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { Setting as SettingsEntity } from '@entity/setting.entity';
import { DataSource, In, Like } from 'typeorm';
import { Crypto } from './Crypto';
import { GLOBAL_MODULE_METADATA } from '@nestjs/common/constants';

interface SettingsGetArguments {
  keys?: (keyof SettingsItem)[];
  prefix?: string;
}

export class Settings {

  static protected = ['GLOB_TOKEN_EXPIRATION', 'PYXBOT_TRIAL_START'];
  static hided = ['SMTP_PASS', 'GRAFANA_TOKEN', 'LLM_API_KEY'];

  static async get(args: SettingsGetArguments, dataSource?: DataSource) : Promise<SettingsItem> {
    let items:SettingsItem = {};

    let queryParams = [];
    if (args.keys) {
      queryParams.push({
        key: In(args.keys)
      })
    }
    if (args.prefix) {
      queryParams.push({
        key: Like(`${args.prefix}_%`)
      })
    }

    const dataSourceToUse = dataSource || getDataSource();

    const settings = await dataSourceToUse.getRepository(SettingsEntity).findBy(queryParams);
    for (const setting of settings) {
      items[setting.key] = setting.value;
    }

    return items;
  }

  static async getWithTime(args: SettingsGetArguments) : Promise<{[key: string]: {value: string, updated: string}}> {
    let items:{[key: string]: {value: string, updated: string}} = {};

    let queryParams = [];
    if (args.keys) {
      queryParams.push({
        key: In(args.keys)
      })
    }
    if (args.prefix) {
      queryParams.push({
        key: Like(`${args.prefix}_%`)
      })
    }

    const settings = await getDataSource().getRepository(SettingsEntity).findBy(queryParams);
    for (const setting of settings) {
      items[setting.key] = {
        value: setting.value,
        updated: setting.updatedAt.toISOString()
      }
    }
    return items;
  }

  static async all() : Promise<SettingsItem> {
    let items:SettingsItem = {};
    const settings = await getDataSource().getRepository(SettingsEntity).find();
    for (const setting of settings) {
      items[setting.key] = setting.value;
    }
    return items;
  }

  static async save(items: SettingsItem) : Promise<boolean> {
    let settings:SettingsEntity[] = [];
    for (const key in items) {
      settings.push({
        key: key,
        value: items[key]
      })
    }
    const save = await getDataSource().getRepository(SettingsEntity).save(settings);
    return save.length === Object.keys(items).length;
  }

  /** Saves the value only if the key has no row yet, so concurrent first writes don't fail; the first one wins. */
  static async saveIfAbsent(key: keyof SettingsItem, value: string): Promise<void> {
    await getDataSource().createQueryBuilder().insert().into(SettingsEntity).values({ key, value }).orIgnore().execute();
  }

  static async delete(keys: string[]) : Promise<boolean> {
    const filtered = keys.filter(key => !this.protected.includes(key));
    const deleted = await getDataSource().getRepository(SettingsEntity).delete({key: In(filtered)});
    return deleted.affected === keys.length;
  }

  static async generateLKey(): Promise<string> {
    const text = `{"technology": "*","expirationDate": "${new Date(Date.now() + 3 * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]}","maxDeviceCount": -1,"publicAPI": true}`;
    return await Crypto.encrypt(text);
  }
}
