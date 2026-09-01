import { resolve } from "path";
import { Microservice } from "../microservices/Microservice";
import { App } from "./App";
import { Settings } from "./Settings";

export class VmWareSDK {

    static SDK_PATH = resolve('../perl-modules/vmware-lib');
    static TMP_PATH = resolve('./files/tmp');
    static DOCKER_SDK_PATH = resolve('./files/vmware-lib');

    private static fs = require('fs');
    private static fse = require('fs-extra');
    private static tar = require('tar');

    static async install() : Promise<boolean> {
        try {

            const UPGRADE_PATH = App.isDockerVersion() ? this.DOCKER_SDK_PATH : this.SDK_PATH;

            if (this.fs.existsSync(UPGRADE_PATH)){
                await this.fs.rmSync(UPGRADE_PATH, { recursive: true, force: true });
            } 

            await this.fs.mkdirSync(UPGRADE_PATH);
            await this.fs.mkdirSync(UPGRADE_PATH + '/apps');
            await this.fs.mkdirSync(UPGRADE_PATH + '/VMware');

            const tarFile = this.TMP_PATH + '/vmware-sdk.tar.gz';
            await this.tar.extract({
                file: tarFile,
                cwd: this.TMP_PATH,
                sync: true
            })

            const archiveFolder = this.TMP_PATH + '/' + 'vmware-vsphere-cli-distrib';

            // VMware folder
            const vmwareFolder = archiveFolder + '/lib/VMware/share/VMware';
            if (this.fs.existsSync(vmwareFolder)){
                await this.fse.copySync(vmwareFolder, UPGRADE_PATH + '/VMware', { overwrite: true })
            }

            // remove useless Linux binaries
            if (this.fs.existsSync(UPGRADE_PATH + '/VMware/pyexe')){
                await this.fs.rmSync(UPGRADE_PATH + '/VMware/pyexe', { recursive: true, force: true });
            }

            // copy files
            await this.fse.copySync(archiveFolder + '/apps/general', UPGRADE_PATH + '/apps');

            // VICommon.pm
            await this.fs.chmodSync(UPGRADE_PATH + '/VMware/VICommon.pm', 0o755); 
            // - When VMware Perl SDK 6.7+, then remove SSOConnection module
            let VICommonFile:string = await this.fs.readFileSync(UPGRADE_PATH + '/VMware/VICommon.pm', { encoding:'utf8', flag:'r' });
            VICommonFile = VICommonFile.replace("use VMware::SSOConnection;", "#use VMware::SSOConnection;");
            // - Fix for RHEL8+
            VICommonFile = VICommonFile.replace("$ENV{PERL_LWP_SSL_VERIFY_HOSTNAME} = 0;", "eval {\n# required for new IO::Socket::SSL versions\nrequire IO::Socket::SSL;\nIO::Socket::SSL->import();\nIO::Socket::SSL::set_ctx_defaults( SSL_verify_mode => 0 );\n};\n");
            await this.fs.writeFileSync(UPGRADE_PATH + '/VMware/VICommon.pm', VICommonFile, 'utf8');

            if (App.isDockerVersion()) {
                // create symlink from server-nest/files/vmware-libs to perl-modules/vmware-libs
                await this.createDockerPathSymlink();
            }

            // reset vmware ms if running
            const ms = new Microservice();
            await ms.init('vmware');
            if (ms.isActive()) {
                ms.start();
            }

            return true;

        } catch(e) {
            console.error(e);
            return false;
        }
    }

    static async createDockerPathSymlink(): Promise<void> {
        if (this.fs.existsSync(this.DOCKER_SDK_PATH) && !this.fs.existsSync(this.SDK_PATH)) {
            await this.fs.symlinkSync(this.DOCKER_SDK_PATH, this.SDK_PATH, 'dir');
        }
    }

    static async checkSdk(): Promise<void> {
        const setting = await Settings.get({
            keys: ['GLOB_VMWARE_SDK']
        });
        if (!await this.fs.existsSync(this.SDK_PATH) && setting['GLOB_VMWARE_SDK'] == '1') {
            await Settings.save({
                'GLOB_VMWARE_SDK': "0"
            });
        } else if (await this.fs.existsSync(this.SDK_PATH) && (!setting['GLOB_VMWARE_SDK'] || setting['GLOB_VMWARE_SDK'] == '0')) {
            await Settings.save({
                'GLOB_VMWARE_SDK': "1"
            });
        }
    }
  
}