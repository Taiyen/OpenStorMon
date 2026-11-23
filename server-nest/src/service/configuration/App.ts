import { getDataSource } from "@xormon/config/dataSource";
import { Backend, backendType } from "@entity/backend.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { resolve } from "path";
import { v5 as uuidv5 } from 'uuid';
import { License } from "@xormon/config/License";
import { MicroserviceVariables } from "@entity/microserviceVariables.entity";
import { IsNull, Not } from "typeorm";
import { Settings } from "./Settings";
import { Audit } from "@entity/audit.entity";
import { auditEventId } from "@entity/auditEvent.entity";
import { Version } from "@entity/version.entity";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { isNewerVersion } from "@common/publicUrl";
import { X509Certificate } from "crypto";
import { Setting } from "@entity/setting.entity";
import { SettingKey, SettingsItem, WelcomeMessageSettings } from "@dto/settings.dto";
import { Tape as TapeConfig } from "@xormon/service/metrics/class/Tape";
import { MANAGER_LOG_FILE } from "../../process-manager/config";

require('dotenv').config({ quiet: true });
const fs = require('fs');

export class App {
    static ROOT_PATH = resolve('../');
    static APPLIANCE_LOGS_PATH = '/var/log/xormon';
    static LOGS_PATH = fs.existsSync(this.APPLIANCE_LOGS_PATH) ? this.APPLIANCE_LOGS_PATH : this.ROOT_PATH + "/server-nest/logs";
    static CUSTOM_SCRIPT_PATH = resolve('../server-nest/dist/custom');
    static TMP_FILES_PATH = resolve('./files/tmp');
    static CERT_FILES_PATH = resolve('./files/cert');
    static LDAP_CERT_FILES_PATH = resolve('./files/ldap');
    static TS_NODE_PATH = resolve('./node_modules/.bin/ts-node');
    static TSCONFIG_PATH = this.ROOT_PATH + "/server-nest/tsconfig.json";
    static DEFAULT_APP_SECRET = "5514eb3d2bcc2720a116c91687739ff6";
    static DEFAULT_NAMESPACE = "47bf86ed-9639-44b8-b648-06915b2ab68b";

    static isDemo(): boolean {
        return this.checkEnv('APP_DEMO', "true");
    }
    static isProduction(): boolean {
        return this.checkEnv('NODE_ENV', "production");
    }
    /** Cross-site cookies are needed only in development, where the UI runs on another origin than the API. */
    static cookieSameSite(): 'lax' | 'none' {
        return this.isProduction() ? 'lax' : 'none';
    }
    static async getDevelopVersion(): Promise<string> {
        if (!fs.existsSync(this.ROOT_PATH + "/server-nest/.develop")) {
            return null;
        }
        return await fs.readFileSync(this.ROOT_PATH + "/server-nest/.develop", { encoding: 'utf8', flag: 'r' });
    }
    static async isDebug(): Promise<boolean> {
        const msVarCheckValue = await this.checkGlobalMsVariables("APP_DEBUG");
        if (msVarCheckValue === "1") {
            return true;
        } else if (msVarCheckValue === "0") {
            return false;
        }
        const envCheck = this.checkEnv('APP_DEBUG', "1");
        if (envCheck !== undefined) {
            return envCheck;
        }
        return false;
    }
    static isDockerVersion(): boolean {
        return this.checkEnv('DOCKER', "1");
    }
    static async isFree(): Promise<boolean> {
        return !(await License.hasAnyValid());
    }
    static async isMaster(): Promise<boolean> {
        return await getDataSource().getRepository(Backend).findOneBy({ type: backendType.MASTER, uuid: this.getId() }) !== null;
    }
    static async isExistsMaster(): Promise<boolean> {
        return await getDataSource().getRepository(Backend).findOneBy({ type: backendType.MASTER }) !== null;
    }
    static async isFirstLogin(): Promise<boolean> {
        return await getDataSource().getRepository(Audit).findOneBy({ user_id: 1, event: auditEventId.LOGIN }) === null;
    }
    static async isSSO(): Promise<boolean> {
        return (await getDataSource().getRepository(Setting).findOneBy({ key: SettingKey.SSO.get('ENABLED') }))?.value === 'true';
    }
    static async setMaster(): Promise<void> {
        const version = this.getVersion();

        // switch old master to slave
        const master = await getDataSource().getRepository(Backend).findOneBy({ type: backendType.MASTER });
        if (master) {
            if (isNewerVersion(version, master.version)) {
                console.error("[SetMaster] error: version of this node is lower than master node " + master.ip);
                return;
            }
            await getDataSource().getRepository(Backend).save({
                ...master,
                type: backendType.SLAVE
            });
        }

        // set this node to master
        console.log("[SetMaster]: switch master node");
        const node = await getDataSource().getRepository(Backend).findOneBy({ uuid: this.getId() });
        if (node) {
            await getDataSource().getRepository(Backend).save({
                ...node,
                type: backendType.MASTER
            });
        } else {
            await getDataSource().getRepository(Backend).save({
                uuid: this.getId(),
                started: Math.floor(Date.now() / 1000),
                echoed: Math.floor(Date.now() / 1000),
                ip: this.getIp(),
                version: version,
                type: backendType.MASTER
            });
        }

        console.log("[SetMaster]: restarting...");
        this.restart();
    }
    /**
     * Restarts the whole application (xormon-manager and all workers) via `xormon.sh restart`.
     * A full restart is needed e.g. after a certificate change - restarting only the backend worker
     * would keep the old certificate in the env of the linux microservice registered in the manager.
     */
    static async restart(): Promise<void> {
        // let the caller finish its HTTP response before xormon.sh stops the manager (and this worker)
        setTimeout(() => {
            const { spawn } = require("child_process");
            let out: number | undefined;
            try {
                // The script must not inherit our stdout/stderr: they are pipes read by xormon-manager, which the
                // script stops first - its next write would then kill it with SIGPIPE before the new manager starts.
                out = fs.openSync(MANAGER_LOG_FILE, 'a');
                const child = spawn('./xormon.sh', ['restart'], {
                    cwd: App.ROOT_PATH,
                    detached: true, // own session, so stopping the worker's process group doesn't kill the script
                    stdio: ['ignore', out, out]
                });
                child.on('error', (error: Error) => {
                    console.error('[App] Error occurred while restarting: ', error);
                });
                child.unref();
                console.log('[App] Restart started, see ' + MANAGER_LOG_FILE);
            } catch (error) {
                console.error('[App] Error occurred while restarting: ', error);
            } finally {
                if (out !== undefined) {
                    fs.closeSync(out);
                }
            }
        }, 2000);
    }
    static async registerNode(): Promise<void> {
        const node = await getDataSource().getRepository(Backend).findOneBy({ uuid: this.getId() });
        if (!node) {
            let type = backendType.SLAVE;

            // cleanup
            const master = await getDataSource().getRepository(Backend).findOneBy({ type: backendType.MASTER });
            if (master) {
                if (!await App.isDebug()) {
                    if (isNewerVersion(master.version, this.getVersion())) {
                        console.log("[RegisterNode]: found older version " + master.ip);
                        await getDataSource().getRepository(Backend).update(master.uuid, {
                            ...master,
                            type: backendType.SLAVE
                        });
                        type = backendType.MASTER;
                    }
                }
            } else {
                type = backendType.MASTER;
            }

            await getDataSource().getRepository(Backend).save({
                uuid: this.getId(),
                started: Math.floor(Date.now() / 1000),
                echoed: Math.floor(Date.now() / 1000),
                ip: this.getIp(),
                version: this.getVersion(),
                type: type
            });
        }
    }
    static getSecret(): string {
        const secret = process.env['APP_SECRET'];
        if (secret == undefined) {
            return this.DEFAULT_APP_SECRET;
        } else {
            return secret;
        }
    }
    static getIp(): string {
        const interfaces = require('os').networkInterfaces();
        for (const devName in interfaces) {
            const iface = interfaces[devName];

            for (let i = 0; i < iface.length; i++) {
                const alias = iface[i];
                if (alias.family === 'IPv4' && alias.address !== '127.0.0.1' && !alias.internal)
                    return alias.address;
            }
        }
        return '0.0.0.0';
    }
    static getHostname(): string {
        const os = require('os');
        return os.hostname();
    }
    static getId(): string {
        return uuidv5(this.getIp(), this.DEFAULT_NAMESPACE);
        //return uuidv5(this.getHostname(), this.DEFAULT_NAMESPACE);
    }
    static getVersion(): string {
        try {
            const packageJson = require(this.ROOT_PATH + '/server-nest/package.json');
            return packageJson.version;
        } catch (e) {
            console.error(e);
            return "?";
        }
    }
    static async checkVersionInDatabase(): Promise<void> {
        const version = this.getVersion();
        if (version !== "?") {
            const versionInDatabase = await getDataSource().getRepository(Version).findOne({
                where: {
                    version: Not(IsNull())
                },
                order: {
                    upgraded: 'DESC'
                }
            });
            if (!versionInDatabase || version !== versionInDatabase.version) {
                await getDataSource().getRepository(Version).insert({
                    version: version
                });
            }
        }
    }
    static async getTimescaleVersion(): Promise<string> {
        const version = await getDataSource().query(
            "SELECT default_version, installed_version FROM pg_available_extensions where name = 'timescaledb';"
        );
        return version[0]['installed_version'];
    }
    static async getTimescaledbEdition(): Promise<string> {
        const edition = await getDataSource().query(
            "show timescaledb.license;"
        );
        return edition[0]['timescaledb.license'];
    }
    static async getPostgresVersion(): Promise<string> {
        const version = await getDataSource().query(
            "show server_version;"
        );
        return version[0]['server_version'];
    }
    static allowedHwTypes(): HwTypeKey[] {
        return [
            HwTypeKey.CUSTOMIP,
            HwTypeKey.VMWARE, HwTypeKey.PROXMOX, HwTypeKey.NUTANIX, HwTypeKey.POWER, HwTypeKey.POSTGRES, HwTypeKey.SQLSERVER,
            HwTypeKey._3PAR, HwTypeKey.COMPELLENT, HwTypeKey.DATADOMAIN, HwTypeKey.DOTHILL, HwTypeKey.ESERIES, HwTypeKey.IBMCOSS,
            HwTypeKey.ISILON, HwTypeKey.POWERFLEX, HwTypeKey.RUBRIK, HwTypeKey.STOREONCE, HwTypeKey.SWIZ, HwTypeKey.QNAP,
            HwTypeKey.ORACLEZFS, HwTypeKey.SANBRCD, HwTypeKey.SANCISCO, HwTypeKey.KUBERNETES, HwTypeKey.ORACLEDB, HwTypeKey.VMAX,
            HwTypeKey.PURE, HwTypeKey.XIV, HwTypeKey.DB2, HwTypeKey.NIMBLE, HwTypeKey.NETAPP, HwTypeKey.STORAGEGRID, HwTypeKey.INFINIBOX,
            HwTypeKey.VSPG, HwTypeKey.COHESITY, HwTypeKey.OCEANSTOR, HwTypeKey.XTREMIO, HwTypeKey.POWERSTORE, HwTypeKey.ECS,
            HwTypeKey.AWS, HwTypeKey.AZURE, HwTypeKey.GCLOUD, HwTypeKey.LINUX, HwTypeKey.ORACLEVM, HwTypeKey.OVIRT, HwTypeKey.WINDOWS,
            HwTypeKey.DOCKER, HwTypeKey.OPENSHIFT, HwTypeKey.HCP, HwTypeKey.DDNINTELLIFLASH, HwTypeKey.LANCISCO, HwTypeKey.LANOTHERS, HwTypeKey.FORTIGATE, HwTypeKey.FORTISWITCH, HwTypeKey.PALOALTO, HwTypeKey.F5LOADBALANCER,
            HwTypeKey.OCEANSTORPACIFIC, HwTypeKey.OCEANSTORPACIFICNAS, HwTypeKey.OCEANSTORNAS, HwTypeKey.SANNAV, HwTypeKey.UNITY,
            HwTypeKey.SYNOLOGY, HwTypeKey.SOLARIS, HwTypeKey.DATACORE, HwTypeKey.IBMTSM, HwTypeKey.DS8K, HwTypeKey.CEPH, HwTypeKey.CLOUDIAN, HwTypeKey.IBMCLOUD, HwTypeKey.VEEAM, HwTypeKey.VEEAMBR,
            HwTypeKey.AS400, HwTypeKey.MAINFRAME, HwTypeKey.MORPHEUS, HwTypeKey.FUSIONCOMPUTE, HwTypeKey.NETBACKUP, HwTypeKey.COMMVAULT, HwTypeKey.EXAGRID, HwTypeKey.ETERNUS,
            HwTypeKey.TRUENAS, HwTypeKey.TRUENAS_SCALE, HwTypeKey.SKYTAP, HwTypeKey.PUREBLADE, HwTypeKey.HPEILO, HwTypeKey.DIDRAC, HwTypeKey.LXCLARITY, HwTypeKey.SUPERMICRO, HwTypeKey.CUCSMANAGER, HwTypeKey.TANZU, HwTypeKey.GPFS,
            HwTypeKey.QUMULO, HwTypeKey.SCALITYRING, HwTypeKey.SANBRCDRESTAPI, HwTypeKey.HNAS, HwTypeKey.SWIZFLASH,
            ...TapeConfig.supportedHwTypes, HwTypeKey.MONGODB, HwTypeKey.GPU, HwTypeKey.HPEONEVIEW, HwTypeKey.XENSERVER, HwTypeKey.VPLEX, HwTypeKey.METRONODE,
            HwTypeKey.FIREWALLCISCO, HwTypeKey.DELLOME, HwTypeKey.JUNIPER
        ];
    }
    static async getApplianceVersion(): Promise<string> {
        const xorux_version_file = '/etc/xorux_version';
        try {
            if (fs.existsSync(xorux_version_file)) {
                const versionFile = await fs.readFileSync(xorux_version_file, { encoding: 'utf8', flag: 'r' });
                const lines = versionFile.trim().split('\n');
                const version = lines[lines.length - 1];
                return version;
            }
        } catch (e) {
            console.error(e);
        }
        return null;
    }
    static async getActiveHwTypes(): Promise<string[]> {
        return (await getDataSource()
            .getRepository(ObjectItem)
            .createQueryBuilder()
            .select(['hw_type'])
            .distinct()
            .getRawMany())
            .map(item => item.hw_type);
    }

    static checkEnv(env: string, value: string): boolean | undefined {
        const envValue = process.env[env];
        if (envValue == undefined) {
            return undefined;
        } else {
            return process.env[env] === value;
        }
    }

    static async checkGlobalMsVariables(key: string, hw_type: string = null, hostcfg_id: string = null) {
        return (await getDataSource()
            .getRepository(MicroserviceVariables)
            .findOneBy({ key: key, hw_type: hw_type ? hw_type : IsNull(), hostcfg_id: hostcfg_id ? hostcfg_id : IsNull() })
        )?.value;
    }

    static async getCert(): Promise<{
        crt: string;
        key: string;
        validTo?: string;
    }> {
        let certInfo: { crt: string; key: string; validTo?: string; };
        const settings = await Settings.get({
            prefix: 'CERT'
        });
        if (settings['CERT_KEY'] && settings['CERT_KEY'].length >= 1) {
            certInfo = {
                crt: settings['CERT_CRT'],
                key: settings['CERT_KEY']
            };
        } else {
            certInfo = {
                crt: this.ROOT_PATH + "/server-nest/ssl/xormon.crt",
                key: this.ROOT_PATH + "/server-nest/ssl/xormon.key"
            };
        }

        const fs = require('fs');
        if (fs.existsSync(certInfo.crt)) {
            const cert = new X509Certificate(fs.readFileSync(certInfo.crt));
            certInfo.validTo = new Date(cert.validTo).toISOString();
        }

        return certInfo;
    }

    static async sleep(ms: number) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    static async getInstanceLabel(): Promise<string> {
        const settings = await Settings.get({ keys: ['GLOB_INSTANCE_LABEL'] });
        return settings.GLOB_INSTANCE_LABEL ?? '';
    }

    static async getWelcomeMessage(): Promise<WelcomeMessageSettings> {
        const settings = await Settings.get({
            keys: [
                'GLOB_WELCOME_MESSAGE',
                'GLOB_WELCOME_MESSAGE_POSITION',
                'GLOB_WELCOME_MESSAGE_ENABLED',
            ],
        });

        return {
            GLOB_WELCOME_MESSAGE: settings.GLOB_WELCOME_MESSAGE ?? null,
            GLOB_WELCOME_MESSAGE_POSITION:
                settings.GLOB_WELCOME_MESSAGE_POSITION ?? 'left',
            GLOB_WELCOME_MESSAGE_ENABLED:
                settings.GLOB_WELCOME_MESSAGE_ENABLED === 'true',
        };
    }

}
