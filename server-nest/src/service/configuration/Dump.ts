import { createDataSource, databaseConfiguration, getDataSource } from "@xormon/config/dataSource";
import { App } from "./App";
import { Version } from "@entity/version.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { ItemRelation } from "@entity/itemRelation.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { Heatmap } from "@entity/heatmap.entity";
import { MicroserviceJobStatus } from "@entity/microserviceJobsStatus.entity";
import { Setting } from "@entity/setting.entity";
import { Backend } from "@entity/backend.entity";
import { HostCfg } from "@entity/hostcfg.entity";
import { Crypto } from './Crypto';
import { HealthStatus } from "@entity/healthStatus.entity";
import * as zlib from "zlib";
import * as fs from "fs";
import { Ldap } from "@entity/ldap.entity";
import { LdapGroup } from "@entity/ldapGroup.entity";
import { ACL } from "@entity/acl.entity";
import { StorageMapping } from "@entity/storageMapping.entity";
import { Audit } from "@entity/audit.entity";
import { getSelfMonitoringAgent } from "../menu/menu/Linux";
import { Reporter } from "../reporter/Reporter";
import { HostcfgRelation } from "@entity/hostcfgRelation.entity";
import { StorageGroup } from "@entity/storageGroup.entity";
import { StorageGroupDevice } from "@entity/storageGroupDevice.entity";
import { AgentMapping } from "@entity/agentMapping.entity";
import { CustomGroup } from "@entity/customGroup.entity";
import { trimLogs } from "@xormon/tasks-server/log.task";
import { TaskQueue } from "@entity/taskQueue.entity";
import { initializeTransactionalContext } from "typeorm-transactional";
import { HwEventDeviceGroup } from "@entity/deviceGroupHwAlerting.entity";
import { HealthStatusHistory } from "@entity/healthStatusHistory.entity";
import { MailGroup } from "@entity/mailGroup.entity";
import { ItemGroup } from "@entity/itemGroup.entity";
import { ItemGroupItem } from "@entity/itemGroupItem.entity";
import { Alerting } from "@entity/alerting.entity";
import { AlertingGroup } from "@entity/alertingGroup.entity";
import { Top } from "@entity/top.entity";
import { HealthStatusMirror } from "@entity/healthStatusMirror.entity";
import { ConsistencyGroup } from "@entity/consistencyGroup.entity";
import { HealthStatusMirrorRel } from "@entity/healthStatusMirrorRel.entity";
import { Group } from "@entity/group.entity";
import { GroupLdapGroup } from "@entity/groupLdapGroup.entity";
import { TargetDestination } from "@entity/targetDestination.entity";
import { TargetDestinationHostcfg } from "@entity/targetDestinationHostcfg.entity";
import { LogRequest } from "@dto/log.dto";
import { ClientDiagnostics } from "@dto/selftest.dto";
import { collectServerDiagnostics, ServerDiagnostics } from "@xormon/service/selftest/serverDiagnostics";
import { diagnosticsVerdict } from "@xormon/service/selftest/diagnosticsVerdict";
import { GrafanaItem } from "@entity/grafanaItem.entity";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { PROTO } from "@common/hostcfgs/hostcfgData.types";
import { Grafana } from "../dashboard/Grafana";
import { ApiKey } from "../public/ApiKey";
import { Dashboard } from "@entity/dashboard.entity";
import { Export } from "@entity/export.entity";
import { Tag } from "@entity/tag.entity";
import { Report } from "@entity/report.entity";
import { IsNull, MoreThanOrEqual, Not, Raw } from "typeorm";
import { MicroserviceVariables } from "@entity/microserviceVariables.entity";
import { RecentlySearched } from "@entity/recentlySearched.entity";
import { AlertingIntegration } from "@entity/alertingIntegrations.entity";
import { ReportItem } from "@entity/reportItem.entity";
import { JsonToCsvToJsonConverter } from "../confporter/jsonToCsvToJsonConvertor";
import { promisify } from "node:util";
import { MicroserviceData } from "@entity/microserviceData.entity";
import { PlainReportItem } from "../../common/reportItem.dto";
import { TableGenerator } from "../metrics/TableGenerator";
import { HwEventDeviceGroupIntegration } from "@entity/deviceGroupHwAlertingIntegration.entity";
import { HwEventDeviceGroupZabbixIntegration } from "../../entity/deviceGroupHwAlertingZabbixIntegration.entity";
import { ProxySync } from "../../entity/proxySync.entity";
import { ServerGroup } from "../../entity/serverGroup.entity";
import { ServerGroupItems } from "../../entity/serverGroupItems.entity";
import { Request } from 'express';
import { CustomTable } from "../../entity/customTable.entity";
import { ProcessSnapshot } from "../../entity/processSnapshot.entity";
import { ItemInterface } from "@entity/itemInterface.entity";
import { OtelDestination } from "@entity/otelDestination.entity";
import { OtelExportSelection } from "@entity/otelExportSelection.entity";
import { OtelExportCursor } from "@entity/otelExportCursor.entity";

async function dumpCSVWithPagination(entity, path, limit = 5000, mapFn?) {
    const primaryColumns = getDataSource().getRepository(entity).metadata.primaryColumns;

    const out = fs.createWriteStream(path, { flags: "w" });
    const write = promisify(out.write).bind(out);

    let last = null;
    // let savedRecords = 0;
    while (true) {
        const order: Record<string, any> = {};
        const where: Record<string, any> = {};

        if (primaryColumns.length === 1) {
            const idColumn = getDataSource().getRepository(entity).metadata.primaryColumns[0].propertyName;
            order[idColumn] = "ASC";
            if (last !== null) {
                where[idColumn] = MoreThanOrEqual(last[idColumn]);
            }
        } else {
            const idColumns = primaryColumns.map(x => x.propertyName);
            for (const column of idColumns) {
                order[column] = "ASC";
            }
            if (last !== null) {
                where[primaryColumns[0].propertyName] = Raw(
                    (alias) => `(${idColumns.join(",")}) >= (${idColumns.map((c) => ":" + c).join(",")})`,
                    last
                );
            }
        }

        let data = await getDataSource().getRepository(entity).find({
            order,
            ...((last === null)
                    ? {}
                    : {where}
            ),
            take: limit + 1,
        });

        if (data.length === 0) {
            break;
        }

        const includeHeader = (last === null);
        last = data[data.length - 1];
        if (data.length > limit) {
            data = data.slice(0, limit);
        }

        if (mapFn) {
            data = mapFn(data);
        }

        const csv = JsonToCsvToJsonConverter.convertJsonToCsv(data, ";", includeHeader);

        await write(csv);

        // savedRecords += data.length;

        if (data.length < limit) {
            break;
        }
    }

    // const totalRows = await getDataSource().getRepository(entity)
    //     .createQueryBuilder("whatever")
    //     .getCount();
    // console.dir({
    //     [path]: {
    //         savedRecords,
    //         totalRows,
    //     },
    // });
    // if (totalRows !== savedRecords) {
    //     console.dir({toJeTotalneSpatne: path});
    // }

    await (promisify(out.close).bind(out)());
}

export class Dump {
    private ROOT_PATH = App.ROOT_PATH;
    private LOGS_PATH = App.LOGS_PATH;
    private TMP_PATH = this.ROOT_PATH + "/server-nest/files/tmp";
    private TMP_FILE_PATH = App.TMP_FILES_PATH;
    private DESTINATION_PATH = this.TMP_PATH + "/xormon-logs";
    private SQL_OUTPUT = null;
    private filesToDelete: string[] = [];
    private clientDiagnostics?: ClientDiagnostics;
    private serverDiagnostics?: ServerDiagnostics;

    private fs = require('fs');

    private static readonly COMPACT_EXCLUDED_TABLES = new Set([
        'item_properties',
        'item_relations',
        'hostcfg_relations',
        'heatmaps',
        'tops',
        'health_status_history',
    ]);

    constructor(public cli: boolean = false, public compact: boolean = false, private request?: Request) { }

    public async sql(sql: string): Promise<void> {
        let output: string = "";
        try {
            const forbidden = ['DELETE', 'UPDATE', 'DROP', 'INSERT', 'CREATE', 'ALTER', 'TRUNCATE', 'SET'];
            const regex = new RegExp(forbidden.join("|"), "i");
            if (regex.test(sql)) {
                console.error("[Dump] [SQL] An illegal character was entered when generating the log");
                output = "An illegal character was entered when generating the log. SQL query: " + sql;
            } else {
                output = JSON.stringify(
                    await getDataSource().query(sql), null, 2
                );
            }
        } catch (e) {
            console.error("[Dump] [SQL] Error: " + e);
            output = e.toString();
        }
        this.SQL_OUTPUT = output;
    }

    async tryDump(config) {
        const { label, fns } = config;
        try {
            const fullpaths = [];
            for (const fn of fns) {
                const fullpath = await fn.bind(this)();
                if (fullpath && fs.existsSync(fullpath)) {
                    this.filesToDelete.push(fullpath);
                    fullpaths.push(fullpath);
                }
            }
            if (fullpaths.length > 0) {
                this.log(`[${label}] saved to ${fullpaths.join(" && ")}`);
            } else {
                this.log(`[${label}]: skipped (no files created)`, true);
            }
        } catch (e) {
            this.log(`[${label}]: skipped, error: ` + e, true);
        }
    }

    async tryDumpMultiple(configs) {
        for (const config of configs) {
            await this.tryDump(config);
        }
    }

    public async generate() {
        if (this.cli) {
            await createDataSource();
            initializeTransactionalContext();
        }

        if (await this.fs.existsSync(this.LOGS_PATH + "/logs.tar.gz")) {
            await this.fs.rmSync(this.LOGS_PATH + "/logs.tar.gz", { recursive: true, force: true });
        }

        try {
            await this.trimLogs();
            this.log("[Logs]: trimming logs");
        } catch (error) {
            this.log("[Logs]: failed at trimming logs, error: " + error);
        }

        await this.tryDumpMultiple([{
            label: "MigrationTable",
            fns: [
                this.dumpMigrationTable,
            ],
        }, {
            label: "DatabaseConfTable",
            fns: [
                this.dumpDbConf,
            ],
            }, {
            label: "HostcfgTable",
            fns: [
                this.dumpHostcfgTable,
            ],
            }, {
            label: "TaskQueueTable",
            fns: [
                this.dumpTaskQueueTable,
            ],
            }, {
                label: "PG Query Stats",
                fns: [
                    this.pgQueryStats,
                ],
            }, {
                label: "OIstats",
                fns: [
                    this.oiStats,
                ],
            }, {
                label: "ItemPropertiesRowStats",
                fns: [
                    this.propertiesRowStats,
                ],
        }]);

        try {
            await this.dumpAlertingIntegrations();
            this.filesToDelete.push(this.LOGS_PATH + "/alerting_integrations.json");
            this.log("[AlertingIntegrations] saved to " + this.LOGS_PATH + "/alerting_integrations.json");
        } catch (e) {
            this.log("[AlertingIntegrations] error: " + e, true);
        }

        // other tables
        for (const table of this.getTables()) {
            try {
                const mapFns = {
                    ldaps: (data) => Crypto.hidePasswords(data),
                    audits: (data) => data.map(row => { return { ...row, ip: null }; }),
                    otel_destinations: (data: OtelDestination[]) => data.map(row => ({
                        ...row,
                        api_token: row.api_token ? "hidden" : row.api_token,
                        headers: row.headers ? Object.fromEntries(Object.keys(row.headers).map(key => [key, "hidden"])) : row.headers,
                    })),
                };

                const path = this.LOGS_PATH + "/db_" + table.tablename + ".csv";
                await dumpCSVWithPagination(table.entity, path, 5000, mapFns[table.tablename]);

                this.filesToDelete.push(path);
                this.log("[" + table.tablename + "]: saved to " + path);
            } catch (e) {
                this.log("[" + table.tablename + "]: skipped, error: " + e, true);
            }
        }

        await this.tryDumpMultiple([{
            label: "ProcessManager",
            fns: [
                this.dumpProcessManagerList,
                this.dumpProcessManagerConfig,
            ],
        },{
            label: "Tasks & Jobs",
            fns: [
                this.dumpTasks,
                this.dumpJobs,
            ],
        },{
            label: "License",
            fns: [
                this.dumpLicense,
            ],
        }]);

        try {
            await this.dumpSysLog();
            this.filesToDelete.push(this.LOGS_PATH + "/sys.json");
            this.filesToDelete.push(this.LOGS_PATH + "/ps.txt");
            this.filesToDelete.push(this.LOGS_PATH + "/ps_aux.txt");
            this.log("[Sys]: saved to " + this.LOGS_PATH + "/sys.json");
            this.log("[Ps]: saved to " + this.LOGS_PATH + "/ps.txt");
        } catch (e) {
            this.log("[Sys & Ps]: skipped, error: " + e, true);
        }

        await this.tryDumpMultiple([{
            label: "PostgresConf",
            fns: [
                this.dumpPostgresConf,
            ],
        },{
            label: "Report",
            fns: [
                this.generateReport,
            ],
        },{
            label: "GrafanaItems",
            fns: [
                this.dumpGrafanaItems,
            ],
        },{
                label: "MetricsBaseTables",
                fns: [
                    this.dumpMetricsBaseTables,
                ],
            }, {
            label: "Statistics",
            fns: [
                this.generateStatistics,
            ],
        }]);

        if (this.SQL_OUTPUT) {
            await this.fs.writeFileSync(this.LOGS_PATH + "/sql.txt", this.SQL_OUTPUT);
            this.filesToDelete.push(this.LOGS_PATH + "/sys.json");
        }

        if (this.request) {
            // the browser's connection check gets its own file instead of bloating the request copy
            const { diagnostics, ...body } = (this.request.body ?? {}) as LogRequest;
            try {
                await this.fs.writeFileSync(this.LOGS_PATH + "/request.json", JSON.stringify({
                    method: this.request.method,
                    url: this.request.url,
                    path: this.request.path,
                    headers: this.request.headers,
                    query: this.request.query,
                    params: this.request.params,
                    body,
                    ip: this.request.ip,
                    hostname: this.request.hostname,
                }, null, 2));
                this.filesToDelete.push(this.LOGS_PATH + "/request.json");
                this.log("[Request]: saved to " + this.LOGS_PATH + "/request.json");
            } catch (e) {
                this.log("[Request]: skipped, error: " + e, true);
            }
            this.clientDiagnostics = diagnostics;
        }

        await this.tryDump({ label: "Diagnostics", fns: [this.dumpClientDiagnostics, this.dumpServerDiagnostics, this.dumpVerdict] });

        const tar = require('tar');

        if (!fs.existsSync(this.TMP_FILE_PATH)) {
            fs.mkdirSync(this.TMP_FILE_PATH);
        }
        if (this.cli) {
            try {
                await tar.create({
                    gzip: true,
                    file: this.TMP_FILE_PATH + "/logs.tar.gz",
                    cwd: this.LOGS_PATH,
                }, fs.readdirSync(this.LOGS_PATH));

                this.filesToDelete.forEach(file => {
                    if (fs.existsSync(file)) {
                        fs.rmSync(file)
                    }
                });

            } catch (error) {
                console.log(error);
            }
        }
    }

    public async gzip(): Promise<string> {
        const tar = require('tar');

        try {

            fs.cpSync(this.LOGS_PATH, this.DESTINATION_PATH, { preserveTimestamps: true, recursive: true });

            if (this.SQL_OUTPUT) {
                await this.fs.writeFileSync(this.DESTINATION_PATH + "/sql.txt", this.SQL_OUTPUT);
                this.filesToDelete.push(this.LOGS_PATH + "/sys.json");
            }

            if (fs.existsSync(this.TMP_PATH + "/logs.tar.gz")) {
                fs.rmSync(this.TMP_PATH + "/logs.tar.gz");
            }

            await tar.create({
                gzip: true,
                file: this.TMP_PATH + "/logs.tar.gz",
                cwd: this.TMP_PATH,
            }, ["xormon-logs"]);

            fs.rmSync(this.DESTINATION_PATH, { recursive: true });

            this.filesToDelete.forEach(file => {
                if (fs.existsSync(file)) {
                    console.log(file);
                    fs.rmSync(file);
                }
            });

        } catch (error) {
            console.log(error);
        }

        return this.TMP_PATH + "/logs.tar.gz";
    }

    private log(message: string, error: boolean = false): void {
        if (error) {
            console.error("[Dump] " + message);
        } else if (this.cli) {
            console.log("[Dump] " + message);
        }
    }

    private async trimLogs() {
        const msVariables = await getDataSource().getRepository(MicroserviceVariables).find({
            where: {
                key: "debug",
                hw_type: Not(IsNull()),
                value: Not("0")
            }
        })
        await trimLogs(App.LOGS_PATH, 0, msVariables.map(msVar => msVar.hw_type));
    }

    private async dumpClientDiagnostics(): Promise<string | undefined> {
        if (!this.clientDiagnostics) return;
        const path = this.LOGS_PATH + "/client-diagnostics.json";
        await this.fs.writeFileSync(path, JSON.stringify(this.clientDiagnostics, null, 2));
        return path;
    }

    private async dumpServerDiagnostics(): Promise<string> {
        const path = this.LOGS_PATH + "/server-diagnostics.json";
        const port = process.env['APP_PORT'] ? +process.env['APP_PORT'] : 8443;
        this.serverDiagnostics = await collectServerDiagnostics(port, this.request?.socket.remoteAddress);
        await this.fs.writeFileSync(path, JSON.stringify(this.serverDiagnostics, null, 2));
        return path;
    }

    private async dumpVerdict(): Promise<string | undefined> {
        if (!this.serverDiagnostics) return;
        const path = this.LOGS_PATH + "/diagnostics-verdict.txt";
        await this.fs.writeFileSync(path, diagnosticsVerdict(this.serverDiagnostics, this.clientDiagnostics));
        return path;
    }

    private async dumpMigrationTable(): Promise<string> {
        const path = this.LOGS_PATH + "/db_migrations.csv";
        const data = await getDataSource().query("SELECT * FROM public.migrations");
        await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        return path;
    }

    private async dumpDbConf(): Promise<string> {
        const path = this.LOGS_PATH + "/db_databaseconf.json";
        const data = await getDataSource().query("SELECT * FROM public.item_properties WHERE item_id = 'selfmonitdb'");
        await this.fs.writeFileSync(path, JSON.stringify(data, null, 2));
        return path;
    }
    private async pgQueryStats(): Promise<string> {
        const path = this.LOGS_PATH + "/db_query_stats.csv";
        const data = await getDataSource().query(`select pid, leader_pid, usename, wait_event_type, wait_event, round(extract(epoch FROM now() - query_start)) AS runtime, query, backend_start, xact_start, query_start, state_change, state from pg_stat_activity where (now()-query_start) IS NOT NULL order by runtime DESC;`);
        await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        return path;
    }
    private async oiStats(): Promise<string> {
        const path = this.LOGS_PATH + "/object_items_stats.csv";
        const data = await getDataSource().query(`select hw_type, subsystem, count(item_id) as total, count(deleted_at) as deleted from object_items group by hw_type, subsystem order by hw_type, subsystem;`);
        await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        return path;
    }
    private async propertiesRowStats(): Promise<string> {
        const path = this.LOGS_PATH + "/properties_row_stats.csv";
        const data = await getDataSource().query(`select item_id, property_name, pg_column_size(ip.*) AS row_size_bytes FROM item_properties ip ORDER BY row_size_bytes desc LIMIT 100;`);
        await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        return path;
    }

    private async dumpHostcfgTable(): Promise<string> {
        const path = this.LOGS_PATH + "/db_hostcfg.csv";
        await dumpCSVWithPagination(HostCfg, path, 5000, (data) => {
            for (const cfg of data) {
                // hide pass
                cfg.data = Crypto.hidePasswords(cfg.data);

                // hide props
                cfg.data = this.findAndHide(cfg.data);
            }
            return data;
        });
        return path;
    }

    private async dumpTaskQueueTable(): Promise<string> {
        const path = this.LOGS_PATH + "/db_task_queue.csv";
        await dumpCSVWithPagination(TaskQueue, path)
        return path;
    }

    private async dumpAlertingIntegrations(): Promise<void> {
        const alertingIntegrations = await getDataSource().getRepository(AlertingIntegration).find();
        const authKeys = ['Authorization', 'authorization', 'X-Auth-Token', 'x-auth-token', 'X-API-Key', 'x-api-key', 'X-Api-Key', 'x-api-key', 'X-API-KEY', 'x-api-key', 'X-Api-Key'];
        for (const integration of alertingIntegrations) {
            // hide pass
            if (integration.headers) {
                for (const key of authKeys) {
                    if (integration.headers[key]) {
                        integration.headers[key] = "hidden";
                    }
                }
            }
        }
        await this.fs.writeFileSync(this.LOGS_PATH + "/alerting_integrations.json", JSON.stringify(alertingIntegrations, null, 2));
    }

    private async dumpProcessManagerConfig(): Promise<string> {
        const stateFile = this.ROOT_PATH + "/server-nest/files/xormon-state.json";
        const outPath = this.LOGS_PATH + "/manager_state.json";
        if (this.fs.existsSync(stateFile)) {
            await this.fs.copyFileSync(stateFile, outPath);
        }
        return outPath;
    }

    private async dumpLicense(): Promise<string> {
        const path = this.LOGS_PATH + "/license.json";
        if (this.fs.existsSync(this.ROOT_PATH + "/server-nest/files/license/xormon.lic")) {
            await this.fs.copyFileSync(this.ROOT_PATH + "/server-nest/files/license/xormon.lic", path);
        }
        return path;
    }

    private async dumpProcessManagerList(): Promise<string> {
        const { promisify } = require('util');
        const exec = promisify(require('child_process').exec);
        const outPath = this.LOGS_PATH + "/manager_status.txt";
        try {
            const result = await exec(`node ${this.ROOT_PATH}/server-nest/dist/process-manager/cli.js status`);
            await this.fs.writeFileSync(outPath, result.stdout);
        } catch (e: any) {
            await this.fs.writeFileSync(outPath, String(e?.message ?? e));
        }
        return outPath;
    }

    private execStdout() {
        const { promisify } = require('util');
        const exec = promisify(require('child_process').exec);

        return async function e(command: string) {
            try {
                return (await exec(command)).stdout;
            } catch (error) {
                if (error.code === 1) return error.stdout;
                return "command failed"
            }
        };

    }

    private async dumpPostgresConf(): Promise<string> {
        const { promisify } = require('util');
        const exec = promisify(require('child_process').exec);
        const query = await getDataSource().query("SHOW config_file;");
        const command = (await exec('cat ' + query[0].config_file)).stdout;

        const path = this.LOGS_PATH + "/postgres.conf";
        await this.fs.writeFileSync(path, command);
        return path;
    }

    private async dumpSysLog(): Promise<void> {
        const exec = this.execStdout();
        const command = await exec('df -h');
        const os = require('os');
        const systemRelease = await exec("cat /etc/system-release");
        const osRelease = await exec("cat /etc/os-release");

        let filesystem = [];
        const rows = command.split("\n");
        let isHeader = true;
        let header = [];
        for (const row of rows) {
            const columns = row.split(" ");
            let i = 0;
            let filesystemRow = {};
            for (const column of columns) {
                if (column == "") {
                    continue;
                }
                if (isHeader) {
                    header.push(column);
                } else {
                    filesystemRow[header[i]] = column;
                }
                i++;
            }
            filesystem.push(filesystemRow);
            if (isHeader) {
                isHeader = false;
            }
        }
        const id = (await exec("id")).trimEnd();
        const microservices = (await exec("ls -lR " + App.ROOT_PATH + "/server-nest/microservices" + " | grep '\\.pm\\|\\.pl\\|-service\\.ts\\|Job\\.ts' | grep -v Xormon")).split("\n");
        const perlVersion = (await exec("perl --version")).match(/[a-zA-Z]{1}\d{1,2}\.\d{1,2}\.\d{1,3}/);
        const opensslVersion = await exec("openssl version");
        const memory_stats = await exec("free -h");
        const homeDir = this.ROOT_PATH;

        let moduleVersions = await exec("dpkg --list liblwp-protocol-https-perl libcrypt-ssleay-perl libio-socket-ssl-perl libmozilla-ldap-perl");
        if (moduleVersions === "command failed") {
            moduleVersions = await exec("rpm -q perl-LWP-Protocol-https perl-Crypt-SSLeay perl-Mozilla-CA perl-libwww-perl");
        }

        let awsVersion = await exec("aws --version");
        const awsPath = awsVersion ? await exec("which aws") : "No path to AWS executable";
        awsVersion = awsVersion ? awsVersion : "AWS not installed";
        let gcloudVersion = await exec("gcloud version");
        const gcloudPath = awsVersion ? await exec("which gcloud") : "No path to GCloud executable";
        gcloudVersion = gcloudVersion ? gcloudVersion : "Gcloud not installed";

        const perlModules = moduleVersions.split("\n").filter(v => v !== "");

        const dbConf = await databaseConfiguration();

        let data = {
            arch: os.arch(),
            platform: os.platform(),
            cpu: os.cpus().map(cpu => {
                return {
                    model: cpu.model,
                    speedInMhz: cpu.speed
                }
            }),
            mem_total: os.totalmem(),
            mem_free: os.freemem(),
            uptime: this.parseUptime(os.uptime()),
            date: new Date(Date.now()),
            version: os.version(),
            systemRelease: (systemRelease === "command failed" ? "unknown" : systemRelease),
            osRelease: (osRelease === "command failed" ? "unknown" : osRelease),
            filesystem: filesystem,
            memoryStats: memory_stats.split("\n").filter(v => v !== ""),
            homeDir: homeDir,
            microservices: microservices,
            node: process.version.match(/^v(\d+\.\d+)/)[1],
            user: os.userInfo().username,
            id: id,
            database: {
                server: dbConf.host,
                port: dbConf.port,
                database: dbConf.database,
                version: await App.getTimescaleVersion(),
            },
            perl: (perlVersion ? perlVersion[0] : "No perl version found"),
            perlModules: perlModules,
            openssl: opensslVersion.trimEnd(),
            gcloudVersion: gcloudVersion,
            gcloudPath: gcloudPath,
            awsVersion: awsVersion,
            awsPath: awsPath,
            ng_version: App.getVersion(),
            port: process.env['APP_PORT'],
            hostname: os.hostname(),
            networkInterfaces: os.networkInterfaces(),
            docker: App.isDockerVersion(),
        };

        await this.fs.writeFileSync(this.LOGS_PATH + "/sys.json", JSON.stringify(data, null, 2));

        const ps = await exec('ps uxf');
        await this.fs.writeFileSync(this.LOGS_PATH + "/ps.txt", ps);

        try {
            const aux = await exec('ps auxf');
            await this.fs.writeFileSync(this.LOGS_PATH + "/ps_aux.txt", aux);
        } catch (e) {
            this.log("[Ps aux]: skipped, error: " + e, true);
        }
    }

    private parseUptime(seconds: number) {
        const ut_seconds = Math.floor(seconds % 60);
        let ut_minutes = Math.floor(seconds / 60);
        let ut_hours = Math.floor(ut_minutes / 60);
        const ut_days = Math.floor(ut_hours / 24);

        ut_minutes %= 60;
        ut_hours %= 24;

        return `Uptime: ${ut_days} days, ${ut_hours} hours, ${ut_minutes} minutes, ${ut_seconds} seconds`;

    }

    private async dumpTasks(): Promise<string> {
        const path = this.LOGS_PATH + "/db_tasks.csv";
        const data = await getDataSource().query(`select * from metrics.metrics_application_task where "time" > '${new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()}'`);
        await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        return path;
    }

    private async dumpJobs(): Promise<string> {
        const path = this.LOGS_PATH + "/db_jobs.csv";
        const data = await getDataSource().query(`SELECT ca.view_name, ca.view_definition, j.proc_name, j.schedule_interval, j.config, j.next_start, js.last_run_duration, js.total_runs, js.total_successes, js.total_failures  FROM timescaledb_information.continuous_aggregates ca INNER JOIN timescaledb_information.jobs j ON ca.materialization_hypertable_name = j.hypertable_name INNER JOIN timescaledb_information.job_stats js on j.job_id = js.job_id order by ca.view_name`);
        await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        return path;
    }

    private async dumpGrafanaItems(): Promise<string> {
        const path = this.LOGS_PATH + "/grafana_items.csv";
        const integration = await Grafana.getIntegration();
        if (integration) {
            const apiKey = (await ApiKey.generateApiKey(integration.user_id ?? 1, (Date.now() / 1000) + 5 * 60, "GrafanaDump", true)).api_key;
            let data: { url: string, tab: string, subtab: string, interval: string, data: {} }[] = [];
            const graphs = await getDataSource().getRepository(GrafanaItem).find();
            for (const graph of graphs) {
                try {
                    const dashboard = JSON.parse((await RequestBuilder.simpleRequest({
                        protocol: integration.protocol === 'https' ? PROTO.HTTPS : PROTO.HTTP,
                        headers: {
                            "Content-Type": "application/json",
                            "Authorization": `Bearer ${integration.token}`
                        },
                        url: `${integration.protocol}://${integration.host}:${integration.port}/api/dashboards/uid/${graph.grafana_dashboard_uid}`,
                        timeout: 20000,
                        method: RequestMethod.GET
                    }, true)).body);

                    if (!dashboard) {
                        continue;
                    }

                    for (const panel of dashboard.dashboard.panels) {
                        const body = JSON.parse(panel.targets[0]?.url_options?.data);
                        const url = panel.targets[0]?.url;
                        if (body && url && ((body.dashboard_graph_id === graph.grafana_item_uid) || (body.url === graph.url && body.tab === body.tab && body.interval === graph.interval))) {

                            const response = (await RequestBuilder.simpleRequest({
                                protocol: PROTO.HTTPS,
                                headers: {
                                    'apiKey': apiKey,
                                    'content-type': 'application/json',
                                },
                                url: url,
                                timeout: 20000,
                                method: RequestMethod.POST,
                                body: JSON.stringify(body),
                            }, true));

                            data.push({
                                ...graph,
                                data: response
                            })
                        }
                    }
                } catch (e) {
                    console.error("[DumpGrafana] Error: " + JSON.stringify(e, null, 2));
                }
            }

            await this.fs.writeFileSync(path, JsonToCsvToJsonConverter.convertJsonToCsv(data));
        }
        return path;
    }


    private async dumpMetricsBaseTables(): Promise<string> {
        const path = this.LOGS_PATH + "/db_metrics_tables.csv";

        // Get intervals dynamically from TableGenerator
        const basicIntervals = TableGenerator['aggrIntervals']; // ['1m', '5m', '1h', '6h', '1d']
        const separateIntervals = TableGenerator['separeteIntervals'].map(i => i.label); // ['20m']
        const allIntervals = [...basicIntervals, ...separateIntervals];

        // Build WHERE conditions dynamically
        const whereConditions = allIntervals
            .map(interval => `AND table_name NOT LIKE '%_${interval}'`)
            .join(' ');

        // Query to get all base metrics tables (excluding interval views/continuous aggregates)
        const query = `
            SELECT
                table_name,
                string_agg(column_name, ';' ORDER BY ordinal_position) as columns
            FROM information_schema.columns
            WHERE table_schema = 'metrics'
            ${whereConditions}
            GROUP BY table_name
            ORDER BY table_name
        `;

        const data = await getDataSource().query(query);

        // Format as CSV: table_name;column1;column2;...
        const rows = data.map(row => `${row.table_name};${row.columns}`);
        const csv = rows.join('\n');

        await this.fs.writeFileSync(path, csv);
        return path;
    }

    private findAndHide(data: {}): {} {
        const propertiesToHide = ['host', 'apiHost', 'sshHost', 'managementUrl', 'private_key'];
        for (const key in data) {
            if (typeof data[key] === 'object') {
                data[key] = this.findAndHide(data[key]);
            } else {
                if (propertiesToHide.includes(key) || this.isValidIp(data[key])) {
                    data[key] = null;
                }
            }
        }
        return data;
    }

    private isValidIp(ip: string): boolean {
        const regexExp = /^(([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$/gi;
        return regexExp.test(ip);
    }

    private async generateReport(): Promise<string> {
        const item = await getSelfMonitoringAgent();
        if (!item) {
            return;
        }

        let jobs = [];
        //await getDataSource().getRepository(ObjectItem).find({
        //    where: {
        //        hw_type: 'linux',
        //        subsystem: 'job',
        //        parents: {
        //            parent: item.item_id
        //        }
        //    },
        //    relations: {
        //        parents: true
        //    }
        //});


        let filesystems = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'linux',
                subsystem: 'fs',
                parents: {
                    parent: item.item_id
                }
            },
            relations: {
                parents: true
            }
        });

        const hwTypes = await getDataSource().getRepository(ObjectItem).find({
            where: {
                hw_type: 'timescaledb',
                subsystem: 'hw_type'
            }
        });
        let offset = 0;
        const reportItemsLinuxDaily = this.getSelfmonLinuxReportItems("day", { item, filesystems, jobs });
        const linuxItemsLength = reportItemsLinuxDaily.length + 1;
        const reportItemsDbDaily = this.getSelfmonDBReportItems("day", { hwTypes }, offset = offset + linuxItemsLength);
        const dbItemsLength = reportItemsDbDaily.length + 1;
        const report = await Reporter.generateReport({
            label: "OpenStorMon VM",
            report_items:
                [
                    ...reportItemsLinuxDaily,
                    ...reportItemsDbDaily,
                    ...this.getSelfmonLinuxReportItems("week", { item, filesystems, jobs }, offset = offset + dbItemsLength),
                    ...this.getSelfmonDBReportItems("week", { hwTypes }, offset = offset + linuxItemsLength),
                    //...this.getSelfmonLinuxReportItems("month", { item, filesystems, jobs }, offset = offset + dbItemsLength),
                    //...this.getSelfmonDBReportItems("month", { hwTypes }, offset = offset + linuxItemsLength)
                ]
        });

        const path = this.LOGS_PATH + "/report.pdf";
        if (report.relative_path) {
            await this.fs.copyFileSync(App.ROOT_PATH + "/server-nest/files/reporter/" + report.relative_path, path);
            await this.fs.unlinkSync(App.ROOT_PATH + "/server-nest/files/reporter/" + report.relative_path);
        }

        return this.LOGS_PATH + "/report.pdf";
    }

    getSelfmonDBReportItems(interval: 'day' | 'week' | 'month' | 'year', items: { hwTypes: ObjectItem[]; }, offset?: number): PlainReportItem[] {
        let i = offset ?? 0;
        return [
            {
                item_index: i++,
                format: 'text',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    text: "Database " + interval,
                    style: "h2"
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['numbackends', 'deadlocks_max', 'tempbytes', 'totalfailures', 'deadtuples', 'vacuumsrunning', 'invalidindexes', 'checksumfailures', 'size'],
                    item_ids: ["selfmonitdb"],
                    stacked: false,
                    interval: interval
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'hw_type',
                data: {
                    metrics: ['size'],
                    item_ids: items?.hwTypes.map(hwType => hwType.item_id),
                    stacked: true,
                    interval: interval
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['diskused', 'diskfree'],
                    item_ids: ["selfmonitdb"],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['relation', 'extend', 'page', 'tuple', 'object', 'userlock'],
                    item_ids: ["selfmonitdb"],
                    stacked: false,
                    interval: interval
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['active', 'idle', 'idleintransaction'],
                    item_ids: ["selfmonitdb"],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['sessions', 'sessionsabandoned', 'sessionsfatal', 'sessionskilled'],
                    item_ids: ["selfmonitdb"],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['checkpointwritetime', 'checkpointsynctime'],
                    item_ids: ["selfmonitdb"],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['maxqueryage_max', 'maxtxnage_max', 'maxidletxnage_max'],
                    item_ids: ["selfmonitdb"],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'timescaledb',
                subsystem: 'db',
                data: {
                    metrics: ['failedjobs', 'runningjobs'],
                    item_ids: ["selfmonitdb"],
                    stacked: true,
                    interval: interval
                }
            },
        ];
    }
    getSelfmonLinuxReportItems(interval: 'day' | 'week' | 'month' | 'year', items: { item: ObjectItem, filesystems: ObjectItem[], jobs: ObjectItem[]; }, offset?: number): PlainReportItem[] {
        let i = offset ?? 0;
        return [
            {
                item_index: i++,
                format: 'text',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    text: "Server " + interval,
                    style: "h2"
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    metrics: ['cpu_sys', 'cpu_usr', 'cpu_wait'],
                    item_ids: [items.item.item_id],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    metrics: ['mem_free', 'mem_used', 'mem_fs_cache'],
                    item_ids: [items.item.item_id],
                    stacked: true,
                    interval: interval,
                    maxItems: 100
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'fs',
                data: {
                    metrics: ['fs_usage'],
                    item_ids: items.filesystems.map(filesystem => filesystem.item_id),
                    stacked: true,
                    interval: interval
                }
            },
            //{
            //    item_index: i++,
            //    format: 'graph',
            //    type: 'metric',
            //    class: 'pdf_export',
            //    hw_type: 'application',
            //    subsystem: 'task',
            //    data: {
            //        metrics: ['time_difference', 'rss'],
            //        item_ids: items.jobs.map(job => job.item_id),
            //        stacked: true,
            //        interval: interval
            //    }
            //},
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    metrics: ['read_iops', 'write_iops'],
                    item_ids: [items.item.item_id],
                    stacked: false,
                    interval: interval
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    metrics: ['read_data', 'write_data'],
                    item_ids: [items.item.item_id],
                    stacked: false,
                    interval: interval
                }
            },
            {
                item_index: i++,
                format: 'graph',
                type: 'multi_metric',
                class: 'pdf_export',
                hw_type: 'linux',
                subsystem: 'server',
                data: {
                    metrics: ['read_latency', 'write_latency'],
                    item_ids: [items.item.item_id],
                    stacked: false,
                    interval: interval
                }
            }
        ]
    }

    private async generateStatistics(): Promise<string> {
        // we must provide selection conditions in order to find a single row
        const data = {
            'custom_groups': await getDataSource().getRepository(CustomGroup).findOneBy({
                custom_group_id: Not(IsNull())
            }) !== null,
            'alerting': await getDataSource().getRepository(AlertingGroup).findOneBy({
                alerting_group_id: Not(IsNull())
            }) !== null,
            'ldap': await getDataSource().getRepository(Ldap).findOneBy({
                ldap_id: Not(IsNull())
            }) !== null,
            'acl': await getDataSource().getRepository(ACL).findOneBy({
                rule_id: Not(IsNull())
            }) !== null,
            'dashboards': await getDataSource().getRepository(Dashboard).findOneBy({
                dashboard_id: Not(IsNull())
            }) !== null,
            'exports': await getDataSource().getRepository(Export).findOneBy({
                export_id: Not(IsNull())
            }) !== null,
            'grafana_items': await getDataSource().getRepository(GrafanaItem).findOneBy({
                grafana_item_uid: Not(IsNull())
            }) !== null,
            'reports': await getDataSource().getRepository(Report).findOneBy({
                report_id: Not(IsNull())
            }) !== null,
            'proxy': await getDataSource().getRepository(TargetDestination).findOneBy({
                target_destination_id: Not(IsNull())
            }) !== null,
            'storage_groups': await getDataSource().getRepository(StorageGroup).findOneBy({
                storage_group_id: Not(IsNull())
            }) !== null,
            'tags': await getDataSource().getRepository(Tag).findOneBy({
                tag_id: Not(IsNull())
            }) !== null,
        };

        const path = this.LOGS_PATH + "/statistics.json";
        await this.fs.writeFileSync(path, JSON.stringify(data, null, 2));
        return path;
    }

    private getTables(): { entity: any; tablename: string; }[] {
        const tables = [
            {
                "entity": Version,
                "tablename": "versions"
            },
            {
                "entity": ObjectItem,
                "tablename": "object_items"
            },
            {
                "entity": ItemRelation,
                "tablename": "item_relations"
            },
            {
                "entity": ItemProperty,
                "tablename": "item_properties"
            },
            {
                "entity": Heatmap,
                "tablename": "heatmaps"
            },
            {
                "entity": MicroserviceJobStatus,
                "tablename": "microservice_job_status"
            },
            {
                "entity": MicroserviceData,
                "tablename": "microservice_data"
            },
            {
                "entity": Setting,
                "tablename": "settings"
            },
            {
                "entity": HealthStatus,
                "tablename": "health_status"
            },
            {
                "entity": HealthStatusHistory,
                "tablename": "health_status_history"
            },
            {
                "entity": HealthStatusMirror,
                "tablename": "health_status_mirror"
            },
            {
                "entity": ConsistencyGroup,
                "tablename": "consistency_groups"
            },
            {
                "entity": HealthStatusMirrorRel,
                "tablename": "health_status_mirror_rel"
            },
            {
                "entity": HwEventDeviceGroup,
                "tablename": "device_group_hw_alerting"
            },
            {
                "entity": ItemGroup,
                "tablename": "item_groups"
            },
            {
                "entity": ItemGroupItem,
                "tablename": "item_group_items"
            },
            {
                "entity": MailGroup,
                "tablename": "mail_groups"
            },
            {
                "entity": Backend,
                "tablename": "backend"
            },
            {
                "entity": Ldap,
                "tablename": "ldaps"
            },
            {
                "entity": LdapGroup,
                "tablename": "ldap_groups"
            },
            {
                "entity": Group,
                "tablename": "groups"
            },
            {
                "entity": GroupLdapGroup,
                "tablename": "group_ldap_groups"
            },
            {
                "entity": ACL,
                "tablename": "acl"
            },
            {
                "entity": StorageMapping,
                "tablename": "storage_mappings"
            },
            {
                "entity": StorageGroup,
                "tablename": "storage_groups"
            },
            {
                "entity": StorageGroupDevice,
                "tablename": "storage_group_devices"
            },
            {
                "entity": Audit,
                "tablename": "audits"
            },
            {
                "entity": HostcfgRelation,
                "tablename": "hostcfg_relations"
            },
            {
                "entity": AgentMapping,
                "tablename": "agent_mappings"
            },
            {
                "entity": CustomGroup,
                "tablename": "custom_groups"
            },
            {
                "entity": AlertingGroup,
                "tablename": "alerting_groups"
            },
            {
                "entity": Alerting,
                "tablename": "alerting"
            },
            {
                "entity": Top,
                "tablename": "tops"
            },
            {
                "entity": TargetDestination,
                "tablename": "target_destinations"
            },
            {
                "entity": TargetDestinationHostcfg,
                "tablename": "target_destination_hostcfgs"
            },
            {
                "entity": RecentlySearched,
                "tablename": "recently_searched"
            },
            {
                "entity": Report,
                "tablename": "report"
            },
            {
                "entity": ReportItem,
                "tablename": "report_items"
            },
            {
                "entity": HwEventDeviceGroupIntegration,
                "tablename": "device_group_hw_alerting_integrations"
            },
            {
                "entity": HwEventDeviceGroupZabbixIntegration,
                "tablename": "device_group_hw_alerting_zabbix_integrations"
            },
            {
                "entity": ProxySync,
                "tablename": "proxy_sync"
            },
            {
                "entity": ServerGroup,
                "tablename": "server_group"
            },
            {
                "entity": ServerGroupItems,
                "tablename": "server_group_items"
            },
            {
                "entity": CustomTable,
                "tablename": "custom_table"
            },
            {
                "entity": ProcessSnapshot,
                "tablename": "process_snapshots"
            },
            {
                "entity": ItemInterface,
                "tablename": "item_interfaces"
            },
            {
                "entity": OtelDestination,
                "tablename": "otel_destinations"
            },
            {
                "entity": OtelExportSelection,
                "tablename": "otel_export_selections"
            },
            {
                "entity": OtelExportCursor,
                "tablename": "otel_export_cursors"
            }
        ];
        if (this.compact) {
            return tables.filter(t => !Dump.COMPACT_EXCLUDED_TABLES.has(t.tablename));
        }
        return tables;
    }
}
