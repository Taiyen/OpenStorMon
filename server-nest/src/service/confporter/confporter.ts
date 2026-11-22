import { ConfPorterDTO } from "@dto/confporter.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ACL } from "@entity/acl.entity";
import { CustomGroup } from "@entity/customGroup.entity";
import { CustomGroupFolder } from "@entity/customGroupFolder.entity";
import { HwEventDeviceGroup } from "@entity/deviceGroupHwAlerting.entity";
import { HostCfg } from "@entity/hostcfg.entity";
import { HostcfgRelation } from "@entity/hostcfgRelation.entity";
import { ItemGroup } from "@entity/itemGroup.entity";
import { ItemGroupItem } from "@entity/itemGroupItem.entity";
import { ItemRelation } from "@entity/itemRelation.entity";
import { Ldap } from "@entity/ldap.entity";
import { LdapGroup } from "@entity/ldapGroup.entity";
import { MailGroup } from "@entity/mailGroup.entity";
import { MicroserviceVariables } from "@entity/microserviceVariables.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { ServerGroup } from "@entity/serverGroup.entity";
import { Setting } from "@entity/setting.entity";
import { StorageGroup } from "@entity/storageGroup.entity";
import { StorageGroupDevice } from "@entity/storageGroupDevice.entity";
import { Version } from "@entity/version.entity";
import * as fs from "fs";
import { App } from "../configuration/App";
import { User } from "@entity/user.entity";
import { Export } from "@entity/export.entity";
import { Report } from "@entity/report.entity";
import { Group } from "@entity/group.entity";
import { ReportItem } from "@entity/reportItem.entity";
import { UserGroups } from "@entity/userGroups.entity";
import { JsonToCsvToJsonConverter } from "./jsonToCsvToJsonConvertor";
import { spawnSync } from "child_process";
import * as tar from 'tar';
import * as readline from 'readline';
import { GroupLdapGroup } from "@entity/groupLdapGroup.entity";
import { ServerGroupItems } from "@entity/serverGroupItems.entity";
import { HeatmapTier } from "@entity/heatmapTier.entity";
import { HeatmapTierItem } from "@entity/heatmapTierItem.entity";
import { Alerting } from "@entity/alerting.entity";
import { AlertingGroup } from "@entity/alertingGroup.entity";
import { AdminGroup } from "@entity/adminGroup.entity";
import { FindOptionsWhere, FindOptionsWhereProperty, In, IsNull, Not, Repository } from "typeorm";
import { ReportMailGroup } from "@entity/reportMailgroup.entity";
import { XormonException } from "@xormon/exception/xormon.exception";
import { HttpStatus } from "@nestjs/common";
import { ColumnMetadata } from "typeorm/metadata/ColumnMetadata";
import { StorageGroupRegex } from "@entity/storageGroupRegex.entity";
import { Dashboard } from "@entity/dashboard.entity";
import { DashboardFolder } from "@entity/dashboardFolder.entity";
import { DashboardGroup } from "@entity/dashboardGroup.entity";
import { DashboardItem } from "@entity/dashboardItem.entity";
import { Microservice } from "../microservices/Microservice";
import { MetricsTableService } from "../metrics/metricsTable.service";
import { AlertingMailGroup } from "@entity/alertingMailGroup.entity";
import { TableGenerator } from "../metrics/TableGenerator";
import { Tag } from "@entity/tag.entity";
import { TagValue } from "@entity/tagValue.entity";
import { TagValueItem } from "@entity/tagValueItem.entity";
import { ItemGroupRegexParent } from "@entity/itemGroupRegexParent.entity";
import { ItemGroupParent } from "@entity/itemGroupParent.entity";
import { ItemGroupTag } from "@entity/itemGroupTag.entity";
import { ItemGroupParentTag } from "@entity/itemGroupParentTag.entity";
import { GroupFolder } from "@entity/groupFolder.entity";
import { GrafanaItem } from "@entity/grafanaItem.entity";
import { UserApiKey } from "../../entity/userApiKey.entity";

/*export type ConfTypes = HostCfg | Setting | ObjectItem | ItemRelation | ItemProperty | ObjectItem | MicroserviceVariables | ServerGroup | StorageGroup | ItemRelation | ItemProperty;
type ExtractTypeNames<T> = T extends { constructor: Function & { name: infer N } } ? N : never;
type ConfTypeNames = ExtractTypeNames<ConfTypes>;*/

/** Minimal progress-reporting contract for import() — satisfied by a socket.io Socket
 *  or by cli-confporter.ts's plain stand-in for running the import from the CLI. */
export interface ConfPorterProgressReporter {
  emit(event: 'message', data: unknown): void;
}

export interface ConfigNode {
  entity: any;
  entityName: string;
  tablename: string;
  priority: number; //priority is used for sorting imported tables, so that tables with dependencies are imported first
  includeTables?: string[];
  sequence?: string;
  sequenceIdKey?: string;
  findWhereOptions?: FindOptionsWhere<any>;
  keepOnImport?: boolean; //table is not cleared before import
  upsertConflictPaths?: string[]; //columns used as conflict target, rows are upserted instead of inserted
  skipRowOnImport?: (row: any) => boolean; //rows matching this are never imported
}

export type DependencyMap = {
  [key: string]: {
    config: ConfigNode;
    parents: Set<string>; // IDs of parent nodes
    children: Set<string>; // IDs of child nodes
  };
};

export type EntityTableMap = { [key: string]: ConfigNode };

const insertQueryBuilder = (repo: Repository<any>, data: any[]) => {
  return repo.createQueryBuilder().insert().values(data).execute();
}

export const entityTableMap: EntityTableMap = {
  versions: {
    entity: Version,
    entityName: Version.name,
    tablename: "versions",
    priority: 100
  },
  settings: {
    entity: Setting,
    entityName: Setting.name,
    tablename: "settings",
    priority: 100,
    includeTables: ["microservice_variables"],
    findWhereOptions: { key: Not(In(['ALERTING_XORMON_URL'])) } as FindOptionsWhere<Setting>,
    keepOnImport: true,
    upsertConflictPaths: ["key"],
    skipRowOnImport: (row: Setting) => row.key === "GLOB_LKEY"
  },
  ldaps: {
    entity: Ldap,
    entityName: Ldap.name,
    tablename: "ldaps",
    priority: 100
    , includeTables: ["ldap_groups", "group_ldap_groups"]
  },
  hostcfg: {
    entity: HostCfg,
    entityName: HostCfg.name,
    tablename: "hostcfg",
    priority: 100
  },
  groups: {
    entity: Group,
    entityName: Group.name,
    tablename: "groups",
    priority: 100,
    includeTables: ["admin_groups"],
    sequence: "groups_group_id_seq",
    sequenceIdKey: "group_id"
  },
  users: {
    entity: User,
    entityName: User.name,
    tablename: "users",
    priority: 99,
    sequence: "users_user_id_seq",
    sequenceIdKey: "user_id",
    includeTables: ["users_groups", "groups", "ldaps", "admin_groups"]
  },
  tags: {
    entity: Tag,
    entityName: Tag.name,
    tablename: "tags",
    priority: 99,
    includeTables: ["tag_values", "tag_value_items"]
  },
  object_items: {
    entity: ObjectItem,
    entityName: ObjectItem.name,
    tablename: "object_items",
    priority: 95,
    includeTables: ["item_relations", "hostcfg_relations"],
    findWhereOptions: {
      hw_type: Not("application")
    }
  },
  tag_values: {
    entity: TagValue,
    entityName: TagValue.name,
    tablename: "tag_values",
    priority: 94
  },
  tag_value_items: {
    entity: TagValueItem,
    entityName: TagValueItem.name,
    tablename: "tag_value_items",
    priority: 94
  },
  mail_groups: {
    entity: MailGroup,
    entityName: MailGroup.name,
    tablename: "mail_groups",
    priority: 90,
    sequence: "mail_groups_mail_group_id_seq",
    sequenceIdKey: "mail_group_id"
  },
  ldap_groups: {
    entity: LdapGroup,
    entityName: LdapGroup.name,
    tablename: "ldap_groups",
    priority: 90
  },
  hostcfg_relations: {
    entity: HostcfgRelation,
    entityName: HostcfgRelation.name,
    tablename: "hostcfg_relations",
    priority: 90
  },
  custom_group_folders: {
    entity: CustomGroupFolder,
    entityName: CustomGroupFolder.name,
    tablename: "custom_group_folders",
    priority: 90
  },
  group_ldap_groups: {
    entity: GroupLdapGroup,
    entityName: GroupLdapGroup.name,
    tablename: "group_ldap_groups",
    priority: 89
  },
  custom_groups: {
    entity: CustomGroup,
    entityName: CustomGroup.name,
    tablename: "custom_groups",
    includeTables: ["custom_group_folders", "object_items", "item_groups"],
    priority: 89
  },
  item_groups: {
    entity: ItemGroup,
    entityName: ItemGroup.name,
    tablename: "item_groups",
    priority: 88,
    includeTables: ["item_group_items", "item_group_parents", "item_group_parent_tags", "item_group_regex_parents", "item_group_tags"]
  },
  alerting_groups: {
    entity: AlertingGroup,
    entityName: AlertingGroup.name,
    tablename: "alerting_groups",
    priority: 85,
    includeTables: ["item_groups", "custom_groups"]
  },
  alerting: {
    entity: Alerting,
    entityName: Alerting.name,
    tablename: "alerting",
    priority: 84,
    includeTables: ["object_items", "alerting_groups", "alerting_mail_groups"]
  },
  alerting_mail_groups: {
    entity: AlertingMailGroup,
    entityName: AlertingMailGroup.name,
    tablename: "alerting_mail_groups",
    priority: 83
  },
  storage_group_folders: {
    entity: GroupFolder,
    entityName: GroupFolder.name,
    tablename: "storage_group_folders",
    priority: 81,
    includeTables: ["users", "groups"]
  },
  item_relations: {
    entity: ItemRelation,
    entityName: ItemRelation.name,
    tablename: "item_relations",
    priority: 80
  },
  item_group_items: {
    entity: ItemGroupItem,
    entityName: ItemGroupItem.name,
    tablename: "item_group_items",
    priority: 80
  },
  item_group_parents: {
    entity: ItemGroupParent,
    entityName: ItemGroupParent.name,
    tablename: "item_group_parents",
    priority: 80
  },
  item_group_parent_tags: {
    entity: ItemGroupParentTag,
    entityName: ItemGroupParentTag.name,
    tablename: "item_group_parent_tags",
    priority: 80
  },
  item_group_regex_parents: {
    entity: ItemGroupRegexParent,
    entityName: ItemGroupRegexParent.name,
    tablename: "item_group_regex_parents",
    priority: 80
  },
  item_group_tags: {
    entity: ItemGroupTag,
    entityName: ItemGroupTag.name,
    tablename: "item_group_tags",
    priority: 80
  },
  microservice_variables: {
    entity: MicroserviceVariables,
    entityName: MicroserviceVariables.name,
    tablename: "microservice_variables",
    priority: 80
  },
  heatmap_tiers: {
    entity: HeatmapTier,
    entityName: HeatmapTier.name,
    tablename: "heatmap_tiers",
    priority: 80,
    includeTables: ["heatmap_tier_items"]
  },
  acl: {
    entity: ACL,
    entityName: ACL.name,
    tablename: "acl",
    includeTables: ["object_items"],
    priority: 80
  },
  /*storage_mappings: {
    entity: StorageMapping,
    entityName: StorageMapping.name,
    tablename: "storage_mappings",
    priority: 80
  },*/
  storage_groups: {
    entity: StorageGroup,
    entityName: StorageGroup.name,
    tablename: "storage_groups",
    includeTables: ["object_items", "storage_group_devices", "storage_group_regex"],
    priority: 80
  },
  exports: {
    entity: Export,
    entityName: Export.name,
    tablename: "exports",
    includeTables: ["object_items", "item_groups", "custom_groups"],
    priority: 80
  },
  reports: {
    entity: Report,
    entityName: Report.name,
    tablename: "reports",
    includeTables: ["object_items", "item_groups", "custom_groups", "report_items", "reports_mail_groups"],
    priority: 80
  },
  admin_groups: {
    entity: AdminGroup,
    entityName: AdminGroup.name,
    tablename: "admin_groups",
    priority: 80
  },
  users_groups: {
    entity: UserGroups,
    entityName: UserGroups.name,
    tablename: "users_groups",
    priority: 80
  },
  server_groups: {
    entity: ServerGroup,
    entityName: ServerGroup.name,
    tablename: "server_groups",
    priority: 80,
    includeTables: ["object_items", "server_group_items"]
  },
  dashboard_folders: {
    entity: DashboardFolder,
    entityName: DashboardFolder.name,
    tablename: "dashboard_folders",
    priority: 80
  },
  dashboards: {
    entity: Dashboard,
    entityName: Dashboard.name,
    tablename: "dashboards",
    priority: 79,
    includeTables: ["object_items", "dashboard_groups", "dashboard_folders", "dashboard_graphs"]
  },
  heatmap_tier_items: {
    entity: HeatmapTierItem,
    entityName: HeatmapTierItem.name,
    tablename: "heatmap_tier_items",
    priority: 79
  },
  dashboard_groups: {
    entity: DashboardGroup,
    entityName: DashboardGroup.name,
    tablename: "dashboard_groups",
    priority: 78
  },
  device_group_hw_alerting: {
    entity: HwEventDeviceGroup,
    entityName: HwEventDeviceGroup.name,
    tablename: "device_group_hw_alerting",
    priority: 78
  },
  dashboard_graphs: {
    entity: DashboardItem,
    entityName: DashboardItem.name,
    tablename: "dashboard_graphs",
    priority: 75
  },
  server_group_items: {
    entity: ServerGroupItems,
    entityName: ServerGroupItems.name,
    tablename: "server_group_items",
    priority: 75
  },
  storage_group_devices: {
    entity: StorageGroupDevice,
    entityName: StorageGroupDevice.name,
    tablename: "storage_group_devices",
    priority: 70
  },
  storage_group_regex: {
    entity: StorageGroupRegex,
    entityName: StorageGroupRegex.name,
    tablename: "storage_group_regex",
    priority: 70
  },
  report_items: {
    entity: ReportItem,
    entityName: ReportItem.name,
    tablename: "report_items",
    priority: 70
  },
  reports_mail_groups: {
    entity: ReportMailGroup,
    entityName: ReportMailGroup.name,
    tablename: "reports_mail_groups",
    priority: 69
  },
  grafana_items: {
    entity: GrafanaItem,
    entityName: GrafanaItem.name,
    tablename: "grafana_items",
    priority: 69
  },
  user_api_keys: {
    entity: UserApiKey,
    entityName: UserApiKey.name,
    tablename: "user_api_keys",
    priority: 69
  }
}

const mTomRelationships = {
  groups: {
    doesIncludeKey: "users",
    ifIncludesUseKey: "users_groups"
  },
  users: {
    doesIncludeKey: "groups",
    ifIncludesUseKey: "users_groups"
  },
  reports: {
    doesIncludeKey: "mail_groups",
    ifIncludesUseKey: "reports_mail_groups"
  },
  mail_groups: {
    doesIncludeKey: "reports",
    ifIncludesUseKey: "reports_mail_groups"
  },
}

const allMtomRelationships = ["users_groups", "reports_mail_groups"];

export type EntityTableTypeMap = { [propertyName: string]: ColumnMetadata };


const setInserter = (set: Set<string>, value: string) => {
  if (!set.has(value)) {
    set.add(value);
    if (value in entityTableMap && entityTableMap[value].includeTables) {
      for (const incKey of entityTableMap[value].includeTables) {
        setInserter(set, incKey);
      }
    }
  }
}
export class ConfPorter {

  static LIMIT = 1000;

  private ROOT_PATH = App.ROOT_PATH;
  private TMP_PATH = this.ROOT_PATH + "/server-nest/files/tmp";
  private CONF_PATH = this.TMP_PATH + "/confporter/"
  private keys: string[] = [];
  private password: string;

  constructor(_export?: ConfPorterDTO) {
    if (_export) {
      let set = new Set<string>(_export.keys);
      set.add("versions");
      if (_export.exportAll) {
        for (const key in entityTableMap) {
          set.add(key);
          if (entityTableMap[key].includeTables) {
            for (const incKey of entityTableMap[key].includeTables) {
              set.add(incKey);
            }
          }
          if (key in mTomRelationships) {
            if (set.has(mTomRelationships[key].doesIncludeKey)) {
              set.add(mTomRelationships[key].ifIncludesUseKey);
            }
          }
        }
      }
      else {
        for (const key of _export.keys) {
          set.add(key);
          if (entityTableMap[key].includeTables) {
            for (const incKey of entityTableMap[key].includeTables) {
              setInserter(set, incKey);
            }
          }
          if (key in mTomRelationships) {
            if (set.has(mTomRelationships[key].doesIncludeKey)) {
              set.add(mTomRelationships[key].ifIncludesUseKey);
            }
          }
        }
      }
      this.keys = [...set];
      this.password = this.sanitize(_export.password);
    }
  }

  addIncludeKeys(key: string, set: Set<string>) {
    if (entityTableMap[key].includeTables) {
      for (const incKey of entityTableMap[key].includeTables) {
        set.add(incKey);
        this.addIncludeKeys(incKey, set);
      }
    }
  }

  private getCols<T>(repository: Repository<T>): (keyof T)[] {
    return (repository.metadata.columns.map(col => col.propertyName) as (keyof T)[]);
  }

  private getColsMapType<T>(repository: Repository<T>): EntityTableTypeMap {
    return repository.metadata.columns.reduce<EntityTableTypeMap>((acc, col) => {
      acc[col.propertyName] = col;
      return acc;
    }, {});
  }

  private async exportTables() {
    if (!fs.existsSync(this.CONF_PATH)) {
      fs.mkdirSync(this.CONF_PATH, { recursive: true });
    } else {
      fs.rmSync(this.CONF_PATH, { recursive: true });
      fs.mkdirSync(this.CONF_PATH);
    }
    if (fs.existsSync(App.ROOT_PATH + "/server-nest/package.json")) {
      fs.cpSync(App.ROOT_PATH + "/server-nest/package.json", this.CONF_PATH + "package.json");
    }
    for (const key of this.keys) {
      const table = entityTableMap[key];
      try {
        let repo = getDataSource().getRepository(table.entity);
        let where: FindOptionsWhereProperty<any, any> = entityTableMap[key].findWhereOptions || {};
        if (table.tablename === "users_groups") {
        } else if (table.tablename === "users" && !this.keys.includes("ldaps")) {
          where = { ldap_id: IsNull() };
        }
        let data = await repo.find({ select: this.getCols(repo), where: where, withDeleted: true });
        if (table.tablename === "users") {
          data = data.map(u => ({ ...u, dashboard_id: null }));
        }
        fs.writeFileSync(this.CONF_PATH + table.tablename + ".csv", JsonToCsvToJsonConverter.convertJsonToCsv(data));
      } catch (e) {
        console.error("Current key" + key);
        console.error("[" + table.tablename + "]: skipped, error: " + e);
      }
    }
  }

  private async gzip(encrypt: boolean = true): Promise<string> {
    let filePath = this.TMP_PATH + "/export_conf.tar.gz";

    try {

      if (fs.existsSync(filePath)) {
        fs.rmSync(filePath);
      }

      await tar.create({
        gzip: true,
        file: filePath,
        cwd: this.TMP_PATH,
      }, ["confporter"]);

      fs.rmSync(this.CONF_PATH, { recursive: true });
    } catch (error) {
      console.log("error while creating tar.gz file", error);
    }
    if (encrypt) {
      if (fs.existsSync(filePath + ".gpg")) {
        fs.rmSync(filePath + ".gpg");
      }
      spawnSync(`gpg --passphrase-fd 0 --batch --ignore-mdc-error -c -o ${filePath}.gpg ${filePath}`, {
        input: this.sanitize(this.password),
        encoding: 'utf-8',
        shell: true
      });
      fs.rmSync(filePath);
      filePath += ".gpg";
    }
    return filePath;
  }

  private sanitize(input: string) {
    if (!input) {
      return "";
    }
    return input.replace(/[^a-zA-Z0-9_\-\.]/g, ''); // Whitelist safe chars only
  }

  public async exportAndGzip() {
    await this.exportTables();
    return await this.gzip();
  }


  private async importObjects(table: string, linesBuffer: string[], repo: Repository<any>, colsMapType: EntityTableTypeMap) {
    const config = entityTableMap[table];
    let objects = JsonToCsvToJsonConverter.convertCsvToJson(linesBuffer.join('\n').trimEnd(), ";", colsMapType);
    if (config.skipRowOnImport) {
      objects = objects.filter(obj => !config.skipRowOnImport(obj));
    }
    if (!objects.length) {
      return;
    }
    console.log("Saving " + objects.length + " objects to " + table);
    if (config.upsertConflictPaths) {
      await repo.upsert(objects, { conflictPaths: config.upsertConflictPaths });
    } else {
      await repo.insert(objects);
    }
    console.log("Saved " + objects.length + " objects to " + table);
  }

  public saveFile(file: any) {
    const filePath = this.TMP_PATH + "/import_conf.tar.gz.gpg";
    fs.writeFileSync(filePath, file.buffer);
  }

  public async import(password: string, client: ConfPorterProgressReporter, metricsTableService: MetricsTableService) {

    if (!fs.existsSync(this.TMP_PATH)) {
      fs.mkdirSync(this.TMP_PATH);
    }

    const filePath = this.TMP_PATH + "/import_conf.tar.gz";
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath);
    }
    const result = spawnSync(`gpg --passphrase-fd 0 --batch --ignore-mdc-error -d -o ${filePath} ${filePath + ".gpg"}`, {
      input: this.sanitize(password),
      encoding: 'utf-8',
      shell: true
    });

    if (result.error || result.status !== 0) {
      const stderr = result.stderr || result.error?.message || "";
      if (stderr.includes("Bad session key")) {
        client.emit('message', {
          label: "Bad session key",
          success: false,
          text: "Bad session key"
        });
      } else {
        console.error("Error decrypting file: " + `gpg --passphrase "PASSWORD_HIDDEN" --batch --ignore-mdc-error -d -o ${filePath} ${filePath + ".gpg"}`);
        client.emit('message', {
          label: "Error decrypting file",
          success: false,
          text: "Error decrypting file"
        });
      }
      fs.rmSync(filePath + ".gpg");
      return;
    }
    fs.rmSync(filePath + ".gpg");

    await tar.x({
      file: filePath,
      sync: true,
      cwd: this.TMP_PATH
    });

    if (fs.existsSync(this.TMP_PATH + "/confporter")) {
      if (!fs.existsSync(this.TMP_PATH + "/confporter/package.json")) {
        throw Error("Package.json is missing in import file");
      } else {
        const version = require(this.TMP_PATH + "/confporter/package.json").version;
        const currentVersion = App.getVersion();

        if (version !== currentVersion) {
          fs.rmSync(this.TMP_PATH + "/confporter", { recursive: true });
          client.emit('message', {
            label: "Version",
            success: false,
            text: "Imported version is not the same as current version. Imported version: " + version + ", Current version: " + currentVersion + ", please update the servers to the same version before importing"
          });
        }
        fs.rmSync(this.TMP_PATH + "/confporter/package.json");
      }
      let files = fs.readdirSync(this.TMP_PATH + "/confporter", { withFileTypes: true }).filter(dirent => dirent.isFile()).map(dirent => dirent.name.split(".")[0]);

      const sortedFiles = files.sort((a, b) => entityTableMap[a].priority - entityTableMap[b].priority).reverse();

      client.emit('message', {
        label: "Length",
        success: true,
        text: sortedFiles.length
      });

      try {
        for (const file of sortedFiles) {
          if (entityTableMap[file].keepOnImport) {
            console.log("Keeping table " + file + ", rows will be upserted");
            continue;
          }
          console.log("Clearing table " + file);
          const entity = entityTableMap[file].entity;
          const repo = getDataSource().getRepository(entity);
          await repo.createQueryBuilder().delete().execute();
          console.log("Cleared table " + file);
        }
      } catch (error) {
        console.error("Error cleaning configuration: ");
        console.error(error);
        client.emit('message', {
          label: "Table Clean",
          success: false,
          text: "Error cleaning configuration"
        });
      }
      for (const file of sortedFiles) {
        const stream = fs.createReadStream(this.TMP_PATH + "/confporter/" + file + ".csv");
        let linesBuffer: string[] = [];
        const entity = entityTableMap[file].entity;
        const repo = getDataSource().getRepository(entity);
        let failed = false;

        const jsonHeaders = this.getColsMapType(repo);

        const readlineMachine = readline.createInterface({
          input: stream,
          crlfDelay: Infinity,
        });

        for await (const line of readlineMachine) {
          linesBuffer.push(line);
          if (linesBuffer.length >= ConfPorter.LIMIT) {
            try {
              if (entityTableMap[file].sequenceIdKey) {
                const objects = JsonToCsvToJsonConverter.convertCsvToJson(linesBuffer.join('\n').trimEnd(), ";", jsonHeaders);
                //await getDataSource().query(`INSERT INTO ${entityTableMap[file].tablename} (${Object.keys(jsonHeaders).map(val => val === "created" || val === "updated" || val === "logged" ? val + "_at" : val).join(",")}) VALUES ${objects.map(obj => {if(jsonHeaders["readonly"]){return {...obj, readonly: obj.readonly ? true: false}}else{return obj}}).map((obj: any) => `(${Object.values(obj).map(val => typeof val === 'string' ? `'${val}'`: val ? typeof val === "object" ? `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb` : typeof val === "boolean" ? val : val || "NULL" : "NULL").join(",")})`).join(",")} ON CONFLICT DO NOTHING`);
                await getDataSource().query(JsonToCsvToJsonConverter.convertJSOnToRawQuery(objects, file, jsonHeaders));
              } else {
                await this.importObjects(file, linesBuffer, repo, jsonHeaders);
              }
              linesBuffer = [linesBuffer[0]]; //keep header
            } catch (error) {
              failed = true;
              console.error("Error saving objects: ");
              console.error(error);
              linesBuffer = [linesBuffer[0]]; //keep header
            }
          }
        }
        if (linesBuffer.length > 0) {
          try {
            if (entityTableMap[file].sequenceIdKey) {
              const objects = JsonToCsvToJsonConverter.convertCsvToJson(linesBuffer.join('\n').trimEnd(), ";", jsonHeaders);
              //await getDataSource().query(`INSERT INTO ${entityTableMap[file].tablename} (${Object.keys(jsonHeaders).map(val => val === "created" || val === "updated" || val === "logged" ? val + "_at" : val).join(",")}) VALUES ${objects.map(obj => {if(jsonHeaders["readonly"]){return {...obj, readonly: obj.readonly ? true: false}}else{return obj}}).map((obj: any) => `(${Object.values(obj).map(val => typeof val === 'string' ? `'${val}'`: val ? typeof val === "object" ? `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb` : typeof val === "boolean" ? val : val || "NULL" : "NULL").join(",")})`).join(",")} ON CONFLICT DO NOTHING`);
              await getDataSource().query(JsonToCsvToJsonConverter.convertJSOnToRawQuery(objects, file, jsonHeaders));

            } else {
              await this.importObjects(file, linesBuffer, repo, jsonHeaders);
            }
            linesBuffer = [];
          } catch (error) {
            failed = true;
            console.error("Error saving objects: " + error);
            console.error(error);
            console.error(linesBuffer);
            linesBuffer = [];
          }
        }
        client.emit('message', {
          label: entityTableMap[file].entityName,
          success: !failed,
          text: `Importing configuration for ${entityTableMap[file].entityName} ${failed ? "failed" : "succeeded"}`,
        });
        readlineMachine.close();
        if (fs.existsSync(this.TMP_PATH + "/confporter/" + file)) {
          fs.rmSync(this.TMP_PATH + "/confporter/" + file);
        }
      }
      for (const file of sortedFiles) {
        try {
          if (entityTableMap[file].sequence) {
            await getDataSource().query(`SELECT setval('${entityTableMap[file].sequence}', (SELECT MAX(${entityTableMap[file].sequenceIdKey}) FROM ${entityTableMap[file].tablename}) + 1)`);
          }
        } catch (error) {
          console.error(error);
        }
      }
    }
    if (fs.existsSync(this.TMP_PATH + "/confporter")) {
      fs.rmSync(this.TMP_PATH + "/confporter", { recursive: true });
    }
    //GLOB_LKEY is never imported (see entityTableMap.settings.skipRowOnImport), the local one is kept as is
    try {
      const hostcfgRepo = getDataSource().getRepository(HostCfg);
      const hostcfgs = await hostcfgRepo.find({ where: { disabled: false } });
      const hw_type_set = new Set<string>(TableGenerator.allowedHwTypes);
      for (const hostcfg of hostcfgs) {
        hw_type_set.add(hostcfg.hw_type);
      }
      for (const hwType of hw_type_set) {
        await Microservice.checkAndStart(hwType);
      }
      await metricsTableService.generate();

    } catch (error) {
      console.error("Error starting microservices: " + error);
    } finally {
      if (fs.existsSync(this.TMP_PATH + "/confporter")) {
        fs.rmSync(this.TMP_PATH + "/confporter", { recursive: true });
      }
    }
  }

  public async importConfiguration(password: string, file: Express.Multer.File) {
    const filePath = this.TMP_PATH + "/import_conf.tar.gz";
    fs.writeFileSync(filePath + ".gpg", file.buffer);
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath);
    }
    try {
      spawnSync(`gpg --passphrase-fd 0 --batch --ignore-mdc-error -d -o ${filePath} ${filePath + ".gpg"}`, {
        input: this.sanitize(password),
        encoding: 'utf-8',
        shell: true
      });

    } catch (error) {
      fs.rmSync(filePath + ".gpg");
      if (error.stack.includes("Bad session key")) {
        throw new XormonException("Bad session key", HttpStatus.I_AM_A_TEAPOT);
      }
      throw new XormonException("Error decrypting file: " + `gpg --passphrase "PASSWORD_HIDDEN" --batch --ignore-mdc-error -d -o ${filePath} ${filePath + ".gpg"}`, HttpStatus.INTERNAL_SERVER_ERROR);
    }
    fs.rmSync(filePath + ".gpg");

    await tar.x({
      file: filePath,
      sync: true,
      cwd: this.TMP_PATH
    });

    if (fs.existsSync(this.TMP_PATH + "/confporter")) {
      if (!fs.existsSync(this.TMP_PATH + "/confporter/package.json")) {
        throw Error("Package.json is missing in import file");
      } else {
        const version = require(this.TMP_PATH + "/confporter/package.json").version;
        const currentVersion = App.getVersion();

        if (version !== currentVersion) {
          fs.rmSync(this.TMP_PATH + "/confporter", { recursive: true });
          throw Error("Imported version is not the same as current version. Imported version: " + version + ", Current version: " + currentVersion + ", please update the servers to the same version before importing");
        }
        fs.rmSync(this.TMP_PATH + "/confporter/package.json");
      }
      let files = fs.readdirSync(this.TMP_PATH + "/confporter", { withFileTypes: true }).filter(dirent => dirent.isFile()).map(dirent => dirent.name.split(".")[0]);

      const sortedFiles = files.sort((a, b) => entityTableMap[a].priority - entityTableMap[b].priority).reverse();
      for (const file of sortedFiles) {
        if (entityTableMap[file].keepOnImport) {
          console.log("Keeping table " + file + ", rows will be upserted");
          continue;
        }
        console.log("Clearing table " + file);
        const entity = entityTableMap[file].entity;
        const repo = getDataSource().getRepository(entity);
        await repo.createQueryBuilder().delete().execute();
        console.log("Cleared table " + file);
      }
      for (const file of sortedFiles) {
        if (file === "ldap_groups") continue;
        const stream = fs.createReadStream(this.TMP_PATH + "/confporter/" + file + ".csv");
        let linesBuffer: string[] = [];
        const entity = entityTableMap[file].entity;
        const repo = getDataSource().getRepository(entity);

        const jsonHeaders = this.getColsMapType(repo);

        const readlineMachine = readline.createInterface({
          input: stream,
          crlfDelay: Infinity,
        });

        for await (const line of readlineMachine) {
          linesBuffer.push(line);
          if (linesBuffer.length >= ConfPorter.LIMIT) {
            try {
              await this.importObjects(file, linesBuffer, repo, jsonHeaders);
              linesBuffer = [linesBuffer[0]]; //keep header
            } catch (error) {
              console.error("Error saving objects: ");
              console.error(error);
              linesBuffer = [linesBuffer[0]]; //keep header
            }
          }
        }
        if (linesBuffer.length > 0) {
          try {
            await this.importObjects(file, linesBuffer, repo, jsonHeaders);
            linesBuffer = [];
          } catch (error) {
            console.error("Error saving objects: " + error);
            console.error(error);
            console.error(linesBuffer);
            linesBuffer = [];
          }
        }
        readlineMachine.close();
        if (fs.existsSync(this.TMP_PATH + "/confporter/" + file)) {
          fs.rmSync(this.TMP_PATH + "/confporter/" + file);
        }
      }
    }
    if (fs.existsSync(this.TMP_PATH + "/confporter")) {
      fs.rmSync(this.TMP_PATH + "/confporter", { recursive: true });
    }
  }

}
