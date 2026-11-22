import { getPublicUrl, getVersionCategories, isNewerVersion, setPublicUrlToSourceMaps, setPublicUrlToUI } from "@common/publicUrl";
import { getDataSource } from "@xormon/config/dataSource";
import { Version } from "@entity/version.entity";
import { auditEventId } from "@entity/auditEvent.entity";
import { UpgradeHistoryItem } from "@dto/upgrade.dto";
import { Audit } from "./Audit";
import path, { resolve } from "path";
import { App } from "./App";
import { readdirSync, existsSync } from "fs";
import { LoggerFactory } from "../log/WinstonLogger";
import { PM } from "./PM";
import { WorkerInfo } from '../../process-manager/types';

interface UpgradeMessage {
    success: boolean;
    message: string;
}

export class Upgrade {

    static ROOT_PATH = resolve('../');
    static FILES_PATH = resolve('./files');
    static TMP_PATH = resolve('./files/tmp');
    static UPGRADE_TMP_PATH = resolve('./files/tmp/upgrade');
    static MIGRATION_PATH = resolve('./dist/migration')
    static LOGS_PATH = resolve('./logs');

    private static fs = require('fs');
    private static fse = require('fs-extra');
    static logsToKeep = [
        'alerting.log',
        'upgrade.log',
        'upgrade-error.log',
        'metrics-table.log',
        'cleanup.log',
        'cleanup-error.log',
    ];

    static async install(file:string, allowDowngrade:boolean = false, rollback:boolean = false, forced: boolean = false, cli: boolean = false) : Promise<UpgradeMessage> {

        const logger = LoggerFactory('upgrade');
        const util = require('util');
        const exec = util.promisify(require('child_process').exec);

        const preUpgradeScriptPath = this.UPGRADE_TMP_PATH + '/server-nest/dist/pre-upgrade.js';
        const postUpgradeScriptPath = this.UPGRADE_TMP_PATH + '/server-nest/dist/post-upgrade.js';


        if (rollback) {
            logger.log("info", "---------- ROLLBACK ----------");
        } else {
            logger.log("info", "---------- UPGRADE ----------");
            if (cli) {
                logger.log("info", "Upgrade initiated via CLI");
            }
        }

        try {
            if (!this.fs.existsSync(this.TMP_PATH)){
                await this.fs.mkdirSync(this.TMP_PATH);
            }

            const tarFile = file.startsWith("/")
                ? file // full path
                : this.TMP_PATH + '/' + file; // only filename

            await this.cleanUpgradeDir();

            if (tarFile.endsWith('.tar.gz')) {
                await this.fse.copySync(tarFile, this.UPGRADE_TMP_PATH + '/pre-installed.tar.gz', { overwrite: true });
                // Use system tar command instead of Node.js tar package to preserve symlinks in .bin
                try {
                    const { execSync } = require('child_process');
                    execSync(`tar -xzf "${tarFile}" -C "${this.UPGRADE_TMP_PATH}"`, { stdio: 'pipe' });
                } catch (error) {
                    console.error(`[Upgrade] Error extracting tar.gz: ${error}`);
                    logger.log("error", `Error extracting tar.gz: ${error}`);
                    return {
                        success: false,
                        message: `Failed to extract the archive. Please check the logs for more details.`
                    };
                }
            } else if (tarFile.endsWith('.tar')) {
                await this.fse.copySync(tarFile, this.UPGRADE_TMP_PATH + '/pre-installed.tar', { overwrite: true });
                // Use system tar command instead of Node.js tar package to preserve symlinks in .bin
                try {
                    const { execSync } = require('child_process');
                    execSync(`tar -xf "${tarFile}" -C "${this.UPGRADE_TMP_PATH}"`, { stdio: 'pipe' });
                } catch (error) {
                    console.error(`[Upgrade] Error extracting tar: ${error}`);
                    logger.log("error", `Error extracting tar: ${error}`);
                    return {
                        success: false,
                        message: `Failed to extract the archive. Please check the logs for more details.`
                    };
                }
            } else {
                await this.fs.copySync(tarFile, this.UPGRADE_TMP_PATH + '/' + 'pre-installed-' + path.basename(tarFile), { overwrite: true });

                console.error(`[Upgrade] Unsupported file extension: ${tarFile}`);
                logger.log("error", `Unsupported file extension: ${tarFile}`);
                return {
                    success: false,
                    message: `The file ${tarFile} has an unsupported extension. Please upload a file with a supported extension.`
                };
            }

            // check if archive contains package.json
            if (!existsSync(this.UPGRADE_TMP_PATH + '/server-nest/package.json')) {
                console.error("[Upgrade] package.json not found in the archive. It's possible that an incorrect archive has been uploaded.");
                logger.log("error", "package.json not found in the archive");

                return {
                    success: false,
                    message: "The archive does not contain a package.json file. Please ensure you're uploading the correct archive."
                };
            }

            // check if archive contains compiled files
            const distPath = this.UPGRADE_TMP_PATH + '/server-nest/dist';
            if (!(existsSync(distPath) && this.fs.statSync(distPath).isDirectory())) {
                console.error("[Upgrade] dist not found in the archive. It's possible that a source archive has been uploaded.");
                logger.log("error", "dist not found in the archive");

                return {
                    success: false,
                    message: "The archive does not contain a dist directory. Please ensure you're uploading the correct archive (not source)."
                };
            }

            // pre-upgrade script
            if (this.fs.existsSync(preUpgradeScriptPath)) {
                try {
                    console.log("Running pre-upgrade script...");
                    logger.log("info", "Running pre-upgrade script...");
                    const { stdout } = await exec(`node ${preUpgradeScriptPath}`);
                    if (stdout.trim()) {
                        console.log(`Pre-upgrade script output: ${stdout}`);
                        logger.log("info", `Pre-upgrade script output: ${stdout}`);
                    }
                } catch (error) {
                    console.error(`Error running pre-upgrade script: ${error}`);
                    logger.log("error", `Error running pre-upgrade script: ${error}`);
                    return {
                        success: false,
                        message: `${error}. Please check the logs for more details.`
                    };
                }
            }


            // version check
            const packageJson = JSON.parse(
                this.fs.readFileSync(this.ROOT_PATH + '/server-nest/package.json', 'utf8')
            );
            const version = packageJson.version;

            const upgradePackageJson = JSON.parse(
                this.fs.readFileSync(this.UPGRADE_TMP_PATH + '/server-nest/package.json', 'utf8')
            );
            const upgradeVersion = upgradePackageJson.version;

            // dev version check
            let developVersion: boolean = false;
            let actualDevelopVersion: boolean = false;
            if (this.fs.existsSync(this.UPGRADE_TMP_PATH + '/server-nest/.develop')) {
                developVersion = true;
            }
            if (this.fs.existsSync(this.ROOT_PATH + '/server-nest/.develop')) {
                actualDevelopVersion = true;
            }

            console.log("[Upgrade] current version: " + version + ", version to upgrade: " + upgradeVersion);
            logger.log("info", "Current version: " + version + ", version to upgrade: " + upgradeVersion);

            let downgrade:boolean = false;
            if ((!isNewerVersion(version, upgradeVersion)) && (!(developVersion && version === upgradeVersion))) {
                if (allowDowngrade || rollback) {
                    downgrade = true;
                } else {
                    // remove upgrade archive & data
                    this.fs.rmSync(this.UPGRADE_TMP_PATH, { recursive: true, force: true });
                    this.fs.rmSync(this.TMP_PATH + '/' + file + '.tar.gz', { recursive: true, force: true });

                    logger.log("info", "The same or newer version is already installed");

                    return {
                        success: false,
                        message: "the same or newer version is already installed"
                    };
                }
            }

            if ((!rollback || rollback && cli) && (downgrade || (actualDevelopVersion && !developVersion))) {
                // reverse migrations
                if (actualDevelopVersion && !developVersion) {
                    console.log("Change from develop to master version...");
                    logger.log("info", "Change from develop to master version...");
                } else {
                    console.log("Downgrade to a lower version...");
                    logger.log("info", "Downgrade to a lower version...");
                }

                const downgradedVersionSplit = upgradeVersion.split(".");
                const downgradedVersionFolder = downgradedVersionSplit[0] + "." + downgradedVersionSplit[1];

                const migrationFolders = readdirSync(this.MIGRATION_PATH , { withFileTypes: true })
                    .filter(item => item.isDirectory() && +item.name >= +downgradedVersionFolder)
                    .map(item => item.name)
                    .sort((a,b) => { return +b - +a })

                for (const migrationFolder of migrationFolders) {
                    const migrationFiles = readdirSync(this.MIGRATION_PATH + "/" + migrationFolder, { withFileTypes: true })
                        .filter(item =>
                            !item.isDirectory() &&
                            (item.name.includes(".migration.js") && (!item.name.includes(".js.map"))) &&
                            (!this.fs.existsSync(this.UPGRADE_TMP_PATH + '/server-nest/dist/migration/' + migrationFolder + "/" + item.name)))
                        .map(item => item.name)
                        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));

                    try {
                        for (const migrationFile of migrationFiles) {
                            console.log("[Revert] " + migrationFile);
                            logger.log("info", "[Revert] " + migrationFile);
                            await getDataSource().undoLastMigration({transaction: 'each'});
                        }
                    } catch(error) {
                        console.error("[Migration Error]: " + error);
                        console.log("Initiating rollback and reapplying migrations...");

                        logger.log("error", "[Migration Error]: " + error);
                        logger.log("info", "Initiating rollback and reapplying migrations...");

                        await getDataSource().runMigrations();

                        return {
                            success: false,
                            message: 'An error occurred during the database migration process. The system is now rolling back and reapplying migrations.'
                        }
                    }
                }

            }

            // folders & files to upgrade
            let toUpgrade;
            try {
                toUpgrade = JSON.parse(
                    this.fs.readFileSync(this.UPGRADE_TMP_PATH + '/server-nest/files.json', "utf8")
                ).toUpgrade;
                if (toUpgrade === undefined) {
                    throw new Error();
                }
            } catch (ignore) {
                toUpgrade = [
                    'server-nest/dist',
                    'server-nest/client',
                    'server-nest/templates',
                    'server-nest/os-agent',
                    'server-nest/node_modules',
                    'server-nest/microservices',
                    'server-nest/ssl',

                    'server-nest/key.pub',
                    'server-nest/package.json',
                    'server-nest/package-lock.json',
                    'perl-modules',
                    'mibs',
                    'xormon.sh',
                    'COPYRIGHT',
                    'LICENSE',
                    'server-nest/.develop',
                ];
            }

            // stop services before upgrade
            let services: WorkerInfo[] = (await PM.listServices())
                .filter(service => !['backend', 'tasks-server', 'metrics-server'].includes(service.name));

            for (const service of services) {
                await PM.stopService(service.name);
                logger.log("info", "Stopped service: " + service.name);
                console.log("Stopped service: " + service.name);
            }

            // copy
            for (const file of toUpgrade) {
                if (this.fs.existsSync(this.UPGRADE_TMP_PATH + "/" + file)){
                    const title = downgrade ? "[Downgrade] " : "[Upgrade] ";
                    console.log(title + this.ROOT_PATH + "/" + file);
                    logger.log("info", title + this.ROOT_PATH + "/" + file);
                    if (file !== 'perl-modules') {
                        await this.fs.rmSync(this.ROOT_PATH + "/" + file, { recursive: true, force: true });
                    }
                    await this.fse.copySync(this.UPGRADE_TMP_PATH + "/" + file, this.ROOT_PATH + "/" + file, { overwrite: true })
                }
            }

            // remove develop flag && check migrations
            if (!developVersion && this.fs.existsSync(this.ROOT_PATH + "/server-nest/.develop")) {
                await this.fs.rmSync(this.ROOT_PATH + "/server-nest/.develop", { recursive: true, force: true });
            }

            // insert version
            if (getDataSource() !== undefined) {
                // new version table
                try {
                    if (isNewerVersion('0.5.5', upgradeVersion)) {
                        await getDataSource().getRepository(Version).insert({
                            version: upgradeVersion
                        });
                    }
                } catch(error) {
                    console.warn("[Upgrade] Error while inserting new version into the version table: " + error);
                    logger.log("warn", "Error while inserting new version into the version table: " + error);
                }

                // audit log - there is no user session during the upgrade (may be triggered from CLI),
                // the event is assigned to the 'xormon' user
                try {
                    // a rollback always returns to the previously installed version, so it is a downgrade
                    const event = (downgrade || rollback)
                        ? auditEventId.APPLICATION_DOWNGRADE
                        : auditEventId.APPLICATION_UPGRADE;
                    const affected = rollback
                        ? `rollback: ${version} -> ${upgradeVersion}`
                        : `${version} -> ${upgradeVersion}`;

                    await Audit.logSystem(event, affected);
                } catch(error) {
                    console.warn("[Upgrade] Error while writing the audit log: " + error);
                    logger.log("warn", "Error while writing the audit log: " + error);
                }
            }

            // Check public URL in virtual appliance
            try {
                const publicUrl = await getPublicUrl();
                if (publicUrl !== undefined && publicUrl !== null) {
                  await setPublicUrlToUI(publicUrl);
                }
                await setPublicUrlToSourceMaps(publicUrl);
            } catch(error) {
                console.error("[PublicUrlSet] Error while setting public URL: " + error);
                logger.log("error", "Error while setting public URL: " + error);
            }

            if (this.fs.existsSync(this.UPGRADE_TMP_PATH + "/gui.sh")) {
                const exec = require('child_process').exec;
                await new Promise((resolve, reject) => {
                    exec(this.UPGRADE_TMP_PATH + "/gui.sh",  (
                        error,
                        stdout,
                        stderr
                    ) => {
                        console.log('[Upgrade] Executing post-upgrade GUI script');
                        console.log('[Upgrade] Script output: ' + stdout);
                        if(stderr) {
                            console.log('[Upgrade] Script error output: ' + stderr);
                        }
                        if (error !== null) {
                            console.error('[Upgrade] Error during script execution: ' + error);
                            return reject(error);
                        }
                        resolve(null);
                    });
                });
            }

            // run migrations
            logger.log("info", "Running migrations...");
            await this.runMigrations();
            logger.log("info", "Migrations were successful");

            // pm2 update if needed (new pm2 version)

            // save the version for rollback
            if (!rollback) {
                if (this.fs.existsSync(this.FILES_PATH + '/installed-version.tar.gz')) {
                    await this.fse.copySync(this.FILES_PATH + '/installed-version.tar.gz', this.FILES_PATH + '/previous-version.tar.gz', { overwrite: true });
                }

                await this.fse.copySync(tarFile, this.FILES_PATH + '/installed-version.tar.gz', { overwrite: true });

                // remove upgrade archive
                await this.fs.rmSync(this.TMP_PATH + '/' + file + '.tar.gz', { recursive: true, force: true });
            } else if (file === this.FILES_PATH + '/previous-version.tar.gz') {
                // rollback from rollback command
                await this.fse.copySync(this.FILES_PATH + '/previous-version.tar.gz', this.FILES_PATH + '/installed-version.tar.gz', { overwrite: true });
                await this.fs.rmSync(this.FILES_PATH + '/previous-version.tar.gz', { recursive: true, force: true });
            }

            // post-upgrade script
            if (this.fs.existsSync(postUpgradeScriptPath)) {
                try {
                    console.log("Running post-upgrade script...");
                    logger.log("info", "Running post-upgrade script...");
                    const { stdout } = await exec(`node ${postUpgradeScriptPath}`);
                    if (stdout.trim()) {
                        console.log(`Post-upgrade script output: ${stdout}`);
                        logger.log("info", `Post-upgrade script output: ${stdout}`);
                    }
                } catch (error) {
                    console.error(`Error running post-upgrade script: ${error}`);
                    logger.log("error", `Error running post-upgrade script: ${error}`);
                    return {
                        success: false,
                        message: "An error occurred while running the post-upgrade script. Please check the logs for more details."
                    };
                }
            }

            // remove upgrade tmp path
            await this.fs.rmSync(this.UPGRADE_TMP_PATH, { recursive: true, force: true });

            const cats = [getVersionCategories(version), getVersionCategories(upgradeVersion)];
            const onlyPatch = (cats[0].major === cats[1].major) && (cats[0].minor === cats[1].minor);
            if (!onlyPatch) {
                try {
                    console.log("Cleaning up logs.");
                    logger.log("info", "Cleaning up logs.");
                    await this.cleanupLogs();
                }
                catch (error) {
                    console.error("Error while cleaning up logs: ", error);
                    logger.log("error", "Error while cleaning up logs: " + error);
                }
            }


            if (!cli) {
                setTimeout(async () => {
                    if (rollback) {
                        console.log(`Rolled back to version ${upgradeVersion}. The application is now resetting.`);
                        logger.log("info", `Rolled back to version ${upgradeVersion}. The application is now resetting.`);
                    } else {
                        console.log(`Successfully ${downgrade ? 'downgraded' : 'upgraded'} to version ${upgradeVersion}. The application is now resetting.`);
                        logger.log("info", `Successfully ${downgrade ? 'downgraded' : 'upgraded'} to version ${upgradeVersion}. The application is now resetting.`);
                    }
                    const { spawn } = require("child_process");
                    try {
                        // redirect script output to logs/upgrade(-error).log (append, fds survive parent restart)
                        const upgradeLogFd = this.fs.openSync(path.join(this.LOGS_PATH, 'upgrade.log'), 'a');
                        const upgradeErrLogFd = this.fs.openSync(path.join(this.LOGS_PATH, 'upgrade-error.log'), 'a');
                        this.fs.writeSync(upgradeLogFd, `${new Date().toISOString()} [xormon.sh upgrade_start] starting\n`);
                        const child = spawn('./xormon.sh', ['upgrade_start'], {
                            cwd: App.ROOT_PATH,
                            detached: true,
                            stdio: ['ignore', upgradeLogFd, upgradeErrLogFd]
                        });
                        child.on('error', (err: Error) => {
                            console.error('Error occurred while starting the upgrade: ', err);
                            logger.log("error", `Error occurred while starting the upgrade: ${err}`);
                        });
                        child.unref();
                        this.fs.closeSync(upgradeLogFd);
                        this.fs.closeSync(upgradeErrLogFd);
                    } catch(error) {
                        console.error('Error occurred while executing the upgrade start script: ', error);
                    }
                }, 5000)
            }

            if (rollback && forced) {
                return {
                    success: false,
                    message: "The upgrade process failed. Please check the logs for more details. The application is now resetting."
                };
            }

            return {
                success: true,
                message: `Successfully ${rollback ? 'rolled back' : downgrade ? 'downgraded' : 'upgraded'} to version ${upgradeVersion}. The application is now resetting to apply changes.`
            };

        } catch(error) {
            console.error(error);
            logger.error(error);

            // checks for a corrupted tar file
            if (error.code === 'TAR_BAD_ARCHIVE' || error.code === 'TAR_ABORT') {

                // save corrupted file
                await this.fse.copySync(error.file, error.file + '.corrupted', { overwrite: true });

                return {
                    success: false,
                    message: "The uploaded tar file is invalid or corrupted. Please verify the file and try again."
                };
            }

            // Rollback
            if (!rollback) {
                const installedVersion = this.FILES_PATH + '/installed-version.tar.gz';
                if (this.fs.existsSync(installedVersion)) {
                    console.log("Initiating rollback to previous version...")
                    logger.log("info", "Initiating rollback to previous version...");
                    return this.install(installedVersion, true, true, true);
                }
            } else {
                console.error("Rollback failed. Please generate logs and contact our support for further assistance.");
                console.log("For log generation, navigate to the server-nest directory and run the following command: node dist/dump");

                logger.log("error", "Rollback failed. Please check the logs for more details.");
            }

            return {
                success: false,
                message: "An error occurred. Please check the logs for more details. Error: " + error
            };
        }
    }

    // Returns the version history from the versions table, newest first
    // The most recent record of the currently installed version is flagged as current
    static async getHistory(): Promise<UpgradeHistoryItem[]> {
        const versions = await getDataSource().getRepository(Version).find({
            order: {
                upgraded: 'DESC'
            }
        });

        const currentVersion = App.getVersion();
        let currentFound = false;

        return versions.map(version => {
            const current = !currentFound && version.version === currentVersion;
            if (current) {
                currentFound = true;
            }

            return {
                version: version.version,
                installed: version.upgraded?.toISOString(),
                current: current ? true : undefined,
            };
        });
    }

    private static async cleanUpgradeDir() {
        if (!this.fs.existsSync(this.UPGRADE_TMP_PATH)){
            await this.fs.mkdirSync(this.UPGRADE_TMP_PATH);
        } else {
            await this.fs.rmSync(this.UPGRADE_TMP_PATH, { recursive: true, force: true });
            await this.fs.mkdirSync(this.UPGRADE_TMP_PATH);
        }
    }

    private static async runMigrations(): Promise<boolean> {
        return new Promise((resolve, reject) => {
            const { execSync, spawn } = require("child_process");
            spawn('npm', ['run', 'typeorm:migration:run'], {
                cwd: App.ROOT_PATH + "/server-nest",
                detached: true,
                stdio: 'inherit'
            })
            .on('data', function(data: string) {
                console.log('Migration output: ', data);
            })
            .on('exit', function(code: number){
                if (code == 0) {
                    console.log('Migrations completed successfully.');
                    resolve(true);
                } else {
                    const message = "Error occurred during migrations. Exit code: " + code;
                    console.error(message);
                    reject(message);
                }
            }).on('error', function(error: string){
                const message = `Error occurred during migrations: ${error}`;
                console.error(message);
                reject(message);
            });
        });
    }

    private static async cleanupLogs() {

        try {
            const files = readdirSync(this.LOGS_PATH);

            files.forEach(file => {
                const filePath = this.LOGS_PATH + '/' + file;
                if (!this.logsToKeep.includes(file)) {
                    this.fs.rmSync(filePath, { recursive: true, force: true });
                }
            });
        } catch (error) {
            console.error('Error while cleaning up logs: ', error);
        }
    }



}
