import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { Microservice as MicroserviceEntity } from '@entity/microservice.entity';
import { App } from '../configuration/App';
import { PM, ServiceDefinition } from '../configuration/PM';
import { NetworkType } from '@dto/networkTypes.dto';
import { NetworkSender } from './NetworkSender';
import { perlModules } from '@const/microservices.constants';
import { MicroserviceVariables } from "@entity/microserviceVariables.entity";

interface IMicroservice {
  label: string;
  microservice: string;
  script: string;
  host: string;
  port: string;
  hw_type: string;
  needConf: boolean;
  onStartup?: boolean;
  network_type?: NetworkType;
}

@Module({
  imports: [TypeOrmModule.forFeature([MicroserviceEntity])],
})
export class Microservice {
  //db properties
  label: string;
  microservice: string;
  script: string;
  hw_type: string;
  host: string;
  port: number;
  needConf: boolean;
  perlPrerequisitesSatisfied: string | boolean;
  network_type: NetworkType;
  private registered: boolean;
  private networkSender: NetworkSender;
  //pm2 properties
  private active: boolean;
  private available: boolean;
  pid: number;
  private microservicesRepository;
  constructor() {
  }

  async init(microservice: string, testPerlPrerequisites: boolean = false) {
    this.microservicesRepository = getDataSource().getRepository(MicroserviceEntity);

    this.microservice = microservice;
    let service = await this.getMicroserviceDB(microservice);
    let linux_port = null;
    if (microservice === 'linux') {
      const variable = await getDataSource()
        .getRepository(MicroserviceVariables)
        .findOneBy({ hw_type: 'linux', key: 'legacy_service_port' });
      if (variable) {
        linux_port = variable.value;
      }
    }

    const virtual = Microservice.virtualServices()[microservice];
    if (service) {
      this.registered = true;
      this.script = service.script;
      this.host = service.host;
      this.network_type = service.network_type as NetworkType;
      this.hw_type = service.hw_type;
      this.label = service.label;
      this.port = this.microservice !== 'linux' && process.env['MS_PORT_PREFIX']
        ? (+process.env['MS_PORT_PREFIX'] * 1000) + (+service.port.substring(1))
        : this.microservice === "linux"
          ? linux_port
            ? +linux_port
            : +service.port
          : +service.port;
      this.needConf = service.needConf;
      if (this.registered && testPerlPrerequisites) {
        this.perlPrerequisitesSatisfied = await this.perlPrerequisitesTest();
      }
      let serviceInfo = await PM.describeServiceCall(microservice);
      if (serviceInfo[0]) {
        this.available = true;
        this.active = serviceInfo[0].state === 'running' ? true : false;
        this.pid = serviceInfo[0].pid;

      } else {
        this.available = false;
        this.active = false;
      }
    } else if (virtual) {
      this.label = virtual.label;
      const serviceInfo = await PM.describeServiceCall(microservice);
      if (serviceInfo[0]) {
        this.registered = true;
        this.available = true;
        this.active = serviceInfo[0].state === 'running';
        this.script = "binary";
        this.pid = serviceInfo[0].pid;

      } else {
        this.registered = false;
        this.available = false;
        this.active = false;
      }
    } else {
      this.registered = false;
      this.available = false;
      this.active = false;
    }
    this.networkSender = new NetworkSender(this.network_type, this.host, this.port, this.microservice);

  }

  isRegistered() {
    return this.registered;
  }

  isActive() {
    return this.active;
  }

  isAvailable() {
    return this.available;
  }

  needsConf() {
    return this.needConf;
  }

  hasPerlPrerequisitesSatisfied() {
    return this.perlPrerequisitesSatisfied;
  }

  destroyClient(): void {
    if (this.networkSender) {
      this.networkSender.destroyClient();
      console.log(`Destroyed NetworkSender for ${this.microservice}`);
    }
  }

  getData() {
    return {
      label: this.label,
      microservice: this.microservice,
      host: this.host,
      port: this.port,
      script: this.script,
      pid: this.pid ? this.pid : null,

      active: this.active,
    };
  }

  // reload data from process manager
  async reloadData() {
    let serviceInfo = await PM.describeServiceCall(this.microservice);
    if (!serviceInfo || !serviceInfo[0]) {
      this.available = false;
      this.active = false;
      this.pid = undefined;
      return;
    }
    this.available = true;
    this.active = serviceInfo[0].state === 'running' ? true : false;
    this.pid = serviceInfo[0].pid;
  }

  // get ms from db
  async getMicroserviceDB(microservice: string): Promise<MicroserviceEntity> {
    return this.microservicesRepository.findOneBy({ microservice: microservice });
  }

  public async getStartupEnv(): Promise<{ [key: string]: string; }> {
    const env: { [key: string]: string; } = {};
    if (this.microservice === 'linux') {
      const { crt, key } = await App.getCert();
      env.APP_CERT = crt;
      env.APP_KEY = key;
    }

    if (this.needsConf()) {
      const jwt = require('jsonwebtoken');
      env.XORMON_TOKEN = await jwt.sign({ microservice: this.microservice }, App.getSecret());
    }

    return env;
  }

  async reload() {
    if (this.isAvailable()) {
      await PM.deleteService(this.microservice);
      await this.reloadData();
    }
    await this.start();
  }

  async start() {
    try {
      // register if not registered
      if (!this.isAvailable()) {
        await this.register(this.getServiceData(await this.getStartupEnv()));
      } else {
        await PM.startService(this.microservice);
        await this.reloadData();
      }

      // linux ms
      if (this.needsConf()) {
        require('dotenv').config({ quiet: true });
        const jwt = require('jsonwebtoken');
        setTimeout(async () => {
          let token = await jwt.sign({ microservice: this.microservice }, App.getSecret());
          let message = {
            jwt: token,
          };
          try {
            await this.sendData(JSON.stringify(message));
          } catch (error) {
            console.error('[' + this.microservice + '] unable to send configuration');
          }
        }, 3000);
      }

    } catch (e) {
      console.error("[" + this.microservice + "] MicroserviceStartError: " + e);
    }
  }

  async changeOnStartup(onStartup: boolean) {
    const microservice = await this.microservicesRepository.findOneBy({ microservice: this.microservice });
    microservice.onStartup = onStartup;
    await this.microservicesRepository.save(microservice);
  }

  async stop() {
    await PM.stopService(this.microservice);
    await this.reloadData();
  }

  async register(data: ServiceDefinition | JSON) {
    try {
      //console.log("Registering microservice:", this.microservice);
      //console.log("Data to register:", JSON.stringify(data, null, 2));
      await this.registerService({
        restart_delay: 3000, // default 3 second delay before restarting a crashed service
        ...data
      });
      await this.reloadData();
      //console.log("Successfully registered microservice:", this.microservice);
    } catch (e) {
      // Více informací o chybě
      console.error(`[${this.microservice}] MicroserviceRegisterError: `, e);
      console.error("Failed to register data:", JSON.stringify(data, null, 2));
    }
  }

  async registerService(data: ServiceDefinition | JSON) {
    await PM.registerService(data as ServiceDefinition);
  }

  async sendData(data: string, retries: number = 3, twoWay: boolean = false): Promise<any> {
    if (!this.networkSender) {
      throw new Error("NetworkSender not initialized");
    }
    try {
      return twoWay
        ? await this.networkSender.sendDataTwoWay(data)
        : await this.networkSender.sendData(data);
    } catch (error) {
      if (retries > 0) {
        console.warn(`Send data failed, retries left: ${retries}. Error: ${error.message}`);
        return this.sendData(data, retries - 1, twoWay);
      } else {
        console.error(`Send data failed after multiple attempts. Error: ${error.message}`);
        throw error;
      }
    }
  }

  public getServiceData(customEnv: { [key: string]: string; } = {}): ServiceDefinition {
    const service = Microservice.prepareList().find(s => s.microservice === this.microservice);

    if (!service) {
      throw new Error(`Service "${this.microservice}" not found in the list.`);
    }
    // Set config values
    const { script, microservice, host, network_type } = service;

    // Adjust cwd based on script path
    const cwd = script.includes('dist/')
      ? './microservices/node/'
      : script.includes('src/')
        ? './microservices/node/'
        : `./microservices/${microservice}/`;

    const data: ServiceDefinition = {
      name: microservice,
      script: script,
      cwd: cwd,
      error_file: `${App.LOGS_PATH}/${microservice}-error.log`,
      out_file: `${App.LOGS_PATH}/${microservice}.log`,

      env: {
        NETWORK_TYPE: network_type,
        PORT: this.port.toString(),
        HOST: host,
        APP_PORT: process.env.APP_PORT || 8443,
        METRICS_SERVER_PORT: process.env.METRICS_SERVER_PORT || 3030,
        ...customEnv
      }
    };

    if (script.endsWith('.ts')) {
      data.interpreter = "node";
      data.interpreter_args = `${App.TS_NODE_PATH} -T -r tsconfig-paths/register -P ${App.TSCONFIG_PATH}`;
      // Watch source directory in dev mode (production uses compiled JS)
      data.watch_paths = [`microservices/node/src/${microservice}/`];
      data.watch_exclude = ['data', 'iostats'];
    } else if (script.endsWith('.pl')) {
      data.interpreter = "perl";
      if (!App.isProduction()) {
        data.watch_paths = [`microservices/${microservice}/`];
        data.watch_exclude = ['data', 'iostats', 'lpar2rrd']; // lpar2rrd because vmware hell
      }
    } else if (script.endsWith('.py')) {
      data.interpreter = "python3";
      if (!App.isProduction()) {
        data.watch_paths = [`microservices/${microservice}/`];
        data.watch_exclude = []; // IDK?
      }
    }

    return JSON.parse(JSON.stringify(data));
  }

  static async checkAndStart(ms: string): Promise<void> {
    console.log("[CheckMS]: checking " + ms);
    const microservice = new Microservice();
    await microservice.init(ms);
    if (microservice.isRegistered()) {
      if (!microservice.isActive()) {
        console.log("[CheckMS]: starting " + ms);
        await microservice.start();
        await microservice.changeOnStartup(true);
      } else {
        console.log("[CheckMS]: " + ms + " already started");
      }
    } else {
      console.error("[CheckMS]: " + ms + " is not registered!");
    }
  }


  static getCoreServices(): string[] {
    return ['analyzer', 'linux-go-router', 'xormon-agent', 'backend', 'metrics-server', 'tasks-server', 'health-monitor', 'netflow-collector', 'otel-exporter', 'pyxbot-agent'];
  }

  // Services that are NOT in the microservice DB table but should still
  // appear in the services list (label hardcoded, status pulled from process manager).
  static virtualServices(): Record<string, { label: string; }> {
    return {
      'linux-go-service': { label: 'OpenStorMon OS Agent' },
    };
  }

  async perlPrerequisitesTest(): Promise<string | boolean> {
    // We will test only Perl microservices, so if script ends with .ts, we assume it's OK
    if (this.script.endsWith('.ts')) {
      return true;
    }
    const { exec } = require('child_process');
    const fs = require('fs');
    const msScriptPath = `${App.ROOT_PATH}/server-nest/microservices/${this.microservice}/`;
    const bundledModulesPath = `${App.ROOT_PATH}/perl-modules/`;
    const msScript = `${msScriptPath}${this.script}`;
    let reportArray = [];
    let filesArray: string[] = [];
    let bundledFilesArray: string[] = [];
    // Xormon Perl modules included in the microservice package - whitelist
    let xormonModules: string[] = [];
    perlModules.whitelist.forEach(module => xormonModules.push(module));
    let checkResult = true;
    // Parse the Perl script to check for required modules
    // The script can include other modules from the same directory and its subdirectories, so we need to set the working directory
    // to the microservice script directory

    // Check if microservice script file exists
    if (!fs.existsSync(msScript)) {
      console.error(`Microservice file not found: ${msScript}`);
      reportArray.push(`Microservice file not found: ${msScript}`);
      return reportArray.join('\n');
    } else {
      filesArray.push(msScript);
    }

    // Load list of files in microservice directory
    const loadFilesRecursively = (dir: string, fileArray: string[]) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
          loadFilesRecursively(fullPath, fileArray);
        } else {
          fileArray.push(fullPath);
        }
      }
    };
    loadFilesRecursively(msScriptPath, filesArray);

    loadFilesRecursively(bundledModulesPath, bundledFilesArray);


    for (const file of bundledFilesArray) {
      // Parse the file for all lines starting with 'package' and extract all package names into xormonModules array
      if (file.endsWith('.pm')) {
        const fileContent = fs.readFileSync(file, 'utf8');
        const lines = fileContent.split('\n');
        for (const line of lines) {
          const packageMatch = line.match(/^\s*package\s+([\w:]+)\s*;/);
          if (packageMatch && xormonModules.indexOf(packageMatch[1]) === -1) {
            xormonModules.push(packageMatch[1]);
          }
        }
      }
    }

    // Also add modules from microservice directory to whitelist
    for (const file of filesArray) {
      if (file.endsWith('.pm')) {
        const moduleName = file.replace(/^.*[\\/]/, '').replace('.pm', '');
        if (!xormonModules.includes(moduleName)) {
          xormonModules.push(moduleName);
        }
      }
    }

    // Extract the modules a single Perl file declares via 'use Module;', 'require Module;' or 'import Module;'
    // When topLevelOnly is set (used for bundled modules), only match statements at column 0:
    // a 'require Module;' indented inside a sub/conditional is Perl's idiom for an optional,
    // platform- or feature-gated dependency (e.g. 'require Win32::OLE;' under a Windows-only
    // branch), not a hard requirement - unlike file-scope 'use'/'require', which always runs.
    const extractModuleUses = (file: string, topLevelOnly = false): string[] => {
      const modules: string[] = [];
      const fileContent = fs.readFileSync(file, 'utf8');
      const lines = fileContent.split('\n');
      let inPod = false;
      for (const line of lines) {
        // Skip POD documentation blocks (=pod/=head1/... through =cut) - they often contain
        // 'use Module;' example snippets that aren't real code dependencies
        if (/^=\w/.test(line)) {
          inPod = true;
        }
        if (inPod) {
          if (/^=cut\b/.test(line)) {
            inPod = false;
          }
          continue;
        }
        // Skip lines that begin with 'eval'
        if (line.trim().startsWith('eval')) {
          continue;
        }
        const pattern = topLevelOnly ? /^(use|require|import)\s+([\w:]+)\b/ : /^\s*(use|require|import)\s+([\w:]+)\b/;
        let perlMatch = line.match(pattern);
        if (perlMatch) {
          const module = perlMatch[2];
          // Skip version pragmas ('use 5.010;') and Perl module version requirements ('use JSON 2;' -> matched module is fine, but a bare number is not a module)
          if (!/^(strict|warnings|base|parent|lib|vars|constant|feature)$/.test(module) && !/^\d/.test(module)) {
            modules.push(module);
          }
        }
      }
      return modules;
    };

    // Map bundled modules to their file, keyed by the module name as it would be 'use'd
    // (path-derived, e.g. perl-modules/AWS/CLIWrapper.pm -> AWS::CLIWrapper), since a bundled
    // file's own 'package' declaration can diverge from how it's actually referenced.
    // vmware-lib/ is its own separate lib root (see 'use lib ".../perl-modules/vmware-lib"'
    // in vmware-service.pl), so its module names are derived relative to that root instead.
    const bundledModuleFileMap: Record<string, string> = {};
    for (const file of bundledFilesArray) {
      if (!file.endsWith('.pm')) {
        continue;
      }
      // Normalize repeated slashes (e.g. 'perl-modules//vmware-lib/...') before deriving the
      // path-relative module name, and treat 'vmware-lib/' as its own lib root since it's
      // added separately (see 'use lib ".../perl-modules/vmware-lib"' in vmware-service.pl).
      const normalized = file.replace(/\/{2,}/g, '/');
      const vmwareLibMatch = normalized.match(/\/vmware-lib\/(.+)$/);
      const relative = vmwareLibMatch ? vmwareLibMatch[1] : normalized.slice(bundledModulesPath.replace(/\/{2,}/g, '/').length);
      const moduleName = relative.replace(/^[\\/]+/, '').replace(/\.pm$/, '').split(/[\\/]/).join('::');
      bundledModuleFileMap[moduleName] = file;
    }

    const requirements: string[] = [];

    // Read each microservice file and extract required modules
    const seen: Record<string, boolean> = {};
    const queueModule = (module: string) => {
      if (!seen[module]) {
        seen[module] = true;
        requirements.push(module);
        return true;
      }
      return false;
    };
    for (const file of filesArray) {
      if (file.endsWith('.pm') || file.endsWith('.pl')) {
        extractModuleUses(file).forEach(queueModule);
      }
    }

    // Recursively resolve external dependencies hidden inside bundled modules actually used
    // by this microservice (a bundled parent module is whitelisted/skipped, but its own
    // dependencies still need testing).
    const processedBundled = new Set<string>();
    const queue: string[] = [...requirements];
    while (queue.length) {
      const module = queue.shift()!;
      const bundledFile = bundledModuleFileMap[module];
      if (!bundledFile || processedBundled.has(module)) {
        continue;
      }
      processedBundled.add(module);
      for (const dependency of extractModuleUses(bundledFile, true)) {
        if (queueModule(dependency)) {
          queue.push(dependency);
        }
      }
    }

    const execPromises: Promise<void>[] = [];

    for (const module of requirements) {
      // Skip Xormon modules as they are included in the microservice directory or bundled modules
      if (xormonModules.includes(module) || bundledModuleFileMap[module]) {
        continue;
      }

      execPromises.push(new Promise<void>((resolveExec) => {
        exec(`perl -I${bundledModulesPath} -M${module} -e "print \\"Perl ${module} module is installed\\""`,
          (error: any, stdout: string, stderr: string) => {
            if (error) {
              reportArray.push(`Missing Perl module: ${module}`);
              checkResult = false;
            }
            resolveExec();
          }
        );
      }));
    }

    return Promise.all(execPromises).then(() => {
      if (checkResult) {
        return true;
      } else {
        return reportArray.filter((item, index) => reportArray.indexOf(item) === index).join('\n');
      }
    });
  };

  static prepareList(): IMicroservice[] {
    const isProduction = App.isProduction();
    const nodeBase = 'microservices/node';
    return this.list().map(service => {
      // Get extension of script
      const scriptExtension = service.script.split('.').pop()?.toLowerCase();

      // Check unsupported script
      if (!scriptExtension || (scriptExtension !== 'ts' && scriptExtension !== 'pl')) {
        throw new Error(`Unsupported script type "${service.script}" for service "${service.microservice}".`);
      }

      // Production: compiled JS in dist/ (node runs directly).
      // Development: TS source in src/ (ts-node interpreter set in getServiceData).
      const script = scriptExtension === 'ts'
        ? isProduction
          ? `${nodeBase}/dist/${service.microservice}/${service.script.replace(/\.ts$/, '.js')}`
          : `${nodeBase}/src/${service.microservice}/${service.script}`
        : `microservices/${service.microservice}/${service.script}`;

      return {
        ...service,
        script,
      };
    });
  }


  static list(): IMicroservice[] {
    return [
      {
        label: "OS Agent",
        microservice: "linux",
        script: "linux-service.pl",
        host: "127.0.0.1",
        port: "8163",
        hw_type: "linux",
        needConf: true,
      },
      {
        label: "Kubernetes",
        microservice: "kubernetes",
        //script: 'kubernetes-service.pl',
        script: "kubernetes-service.ts",
        host: "127.0.0.1",
        port: "3601",
        hw_type: "kubernetes",
        needConf: false,
      },
      {
        label: "Openshift",
        microservice: "openshift",
        //script: "openshift-service.pl",
        script: "openshift-service.ts",
        host: "127.0.0.1",
        port: "3602",
        hw_type: "openshift",
        needConf: false,
      },
      {
        label: "VMware Tanzu",
        microservice: "tanzu",
        //script: "tanzu-service.pl",
        script: "tanzu-service.ts",
        host: "127.0.0.1",
        port: "3603",
        hw_type: "tanzu",
        needConf: false,
      },
      {
        label: "Azure",
        microservice: "azure",
        script: "azure-service.ts",
        host: "127.0.0.1",
        port: "3102",
        hw_type: "azure",
        needConf: false,
      },
      {
        label: "Proxmox",
        microservice: "proxmox",
        script: "proxmox-service.pl",
        host: "127.0.0.1",
        port: "3103",
        hw_type: "proxmox",
        needConf: false,
      },
      {
        label: 'Nutanix',
        microservice: 'nutanix',
        script: 'nutanix-service.pl',
        host: '127.0.0.1',
        port: '3105',
        hw_type: 'nutanix',
        needConf: false,
      },
      {
        label: "IBM Power", // + CMC
        microservice: "power",
        script: "power-service.pl",
        host: "127.0.0.1",
        port: "3106",
        hw_type: "power",
        needConf: false,
      },
      {
        label: "IBM Z Mainframe",
        microservice: "mainframe",
        script: "mainframe-service.pl",
        host: "127.0.0.1",
        port: "3109",
        hw_type: "mainframe",
        needConf: false,
      },
      {
        label: "VMware",
        microservice: "vmware",
        script: "vmware-service.pl",
        host: "127.0.0.1",
        port: "3107",
        hw_type: "vmware",
        needConf: false,
      },
      {
        label: "HPE iLO",
        microservice: "hpeilo",
        script: "hpeilo-service.ts",
        host: "127.0.0.1",
        port: "3901",
        hw_type: "hpeilo",
        needConf: false,
        network_type: NetworkType.SocketIO,
      },
      {
        label: "Dell iDRAC",
        microservice: "didrac",
        script: "didrac-service.ts",
        host: "127.0.0.1",
        port: "3902",
        hw_type: "didrac",
        needConf: false,
        network_type: NetworkType.SocketIO,
      },
      {
        label: "Lenovo XClarity",
        microservice: "lxclarity",
        script: "lxclarity-service.ts",
        host: "127.0.0.1",
        port: "3903",
        hw_type: "lxclarity",
        needConf: false,
        network_type: NetworkType.SocketIO,
      },
      {
        label: 'HPE OneView',
        microservice: 'hpeoneview',
        script: 'hpeoneview-service.ts',
        host: '127.0.0.1',
        port: '3904',
        hw_type: 'hpeoneview',
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: 'Supermicro',
        microservice: 'supermicro',
        script: 'supermicro-service.ts',
        host: '127.0.0.1',
        port: '3905',
        hw_type: 'supermicro',
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: 'Cisco UCS Manager',
        microservice: 'cucsmanager',
        script: 'cucsmanager-service.ts',
        host: '127.0.0.1',
        port: '3906',
        hw_type: 'cucsmanager',
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: 'Dell OpenManage',
        microservice: 'dellome',
        script: 'dellome-service.ts',
        host: '127.0.0.1',
        port: '3907',
        hw_type: 'dellome',
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: 'E-series',
        microservice: 'eseries',
        script: 'eseries-service.pl',
        host: '127.0.0.1',
        port: '3201',
        hw_type: 'eseries',
        needConf: false,
      },
      {
        label: "Storwize",
        microservice: "swiz",
        script: "swiz-service.pl",
        host: "127.0.0.1",
        port: "3202",
        hw_type: "swiz",
        needConf: false,
      },
      {
        label: "VMAX",
        microservice: "vmax",
        script: "vmax-service.pl",
        host: "127.0.0.1",
        port: "3216",
        hw_type: "vmax",
        needConf: false,
      },
      {
        label: "XIV",
        microservice: "xiv",
        script: "xiv-service.pl",
        host: "127.0.0.1",
        port: "3222",
        hw_type: "xiv",
        needConf: false,
      },
      {
        label: "XtremIO",
        microservice: "xtremio",
        script: "xtremio-service.pl",
        host: "127.0.0.1",
        port: "3223",
        hw_type: "xtremio",
        needConf: false,
      },
      {
        label: "3PAR",
        microservice: "3par",
        script: "3par-service.pl",
        host: "127.0.0.1",
        port: "3203",
        hw_type: "3par",
        needConf: false,
      },
      {
        label: "Isilon",
        microservice: "isilon",
        script: "isilon-service.pl",
        host: "127.0.0.1",
        port: "3204",
        hw_type: "isilon",
        needConf: false,
      },
      {
        label: "OracleZFS",
        microservice: "oraclezfs",
        script: "oraclezfs-service.pl",
        host: "127.0.0.1",
        port: "3208",
        hw_type: "oraclezfs",
        needConf: false,
      },
      {
        label: "Dothill",
        microservice: "dothill",
        script: "dothill-service.pl",
        host: "127.0.0.1",
        port: "3209",
        hw_type: "dothill",
        needConf: false,
      },
      {
        label: "Compellent",
        microservice: "compellent",
        script: "compellent-service.pl",
        host: "127.0.0.1",
        port: "3210",
        hw_type: "compellent",
        needConf: false,
      },
      {
        label: "PowerFlex",
        microservice: "powerflex",
        script: "powerflex-service.pl",
        host: "127.0.0.1",
        port: "3211",
        hw_type: "powerflex",
        needConf: false,
      },
      {
        label: "Rubrik",
        microservice: "rubrik",
        script: "rubrik-service.pl",
        host: "127.0.0.1",
        port: "3213",
        hw_type: "rubrik",
        needConf: false,
      },
      {
        label: "Cohesity",
        microservice: "cohesity",
        script: "cohesity-service.pl",
        host: "127.0.0.1",
        port: "3219",
        hw_type: "cohesity",
        needConf: false,
      },
      {
        label: "StoreOnce",
        microservice: "storeonce",
        script: "storeonce-service.pl",
        host: "127.0.0.1",
        port: "3206",
        hw_type: "storeonce",
        needConf: false,
      },
      {
        label: "PostgreSQL",
        microservice: "postgres",
        script: "postgres-service.pl",
        host: "127.0.0.1",
        port: "3301",
        hw_type: "postgres",
        needConf: false,
      },
      {
        label: "SQL Server",
        microservice: "sqlserver",
        script: "sqlserver-service.pl",
        host: "127.0.0.1",
        port: "3302",
        hw_type: "sqlserver",
        needConf: false,
      },
      {
        label: "Oracle DB",
        microservice: "oracledb",
        script: "oracledb-service.pl",
        host: "127.0.0.1",
        port: "3303",
        hw_type: "oracledb",
        needConf: false,
      },
      {
        label: "SAN Brocade",
        microservice: "sanbrcd",
        script: "sanbrcd-service.pl",
        host: "127.0.0.1",
        port: "3401",
        hw_type: "sanbrcd",
        needConf: false,
      },
      {
        label: "SAN Brocade Rest API",
        microservice: "sanbrcdrestapi",
        script: "sanbrcdrestapi-service.pl",
        host: "127.0.0.1",
        port: "3405",
        hw_type: "sanbrcdrestapi",
        needConf: false,
      },
      {
        label: "SAN Cisco",
        microservice: "sancisco",
        script: "sancisco-service.pl",
        host: "127.0.0.1",
        port: "3402",
        hw_type: "sancisco",
        needConf: false,
      },
      {
        label: "SANnav",
        microservice: "sannav",
        script: "sannav-service.pl",
        host: "127.0.0.1",
        port: "3406",
        hw_type: "sannav",
        needConf: false,
      },
      {
        label: "LAN Cisco",
        microservice: "lancisco",
        script: "lancisco-service.pl",
        host: "127.0.0.1",
        port: "3404",
        hw_type: "lancisco",
        needConf: false,
      },
      {
        label: "Cisco Firewall",
        microservice: "firewallcisco",
        script: "firewallcisco-service.pl",
        host: "127.0.0.1",
        port: "3408",
        hw_type: "firewallcisco",
        needConf: false,
      },
      {
        label: "LAN Others",
        microservice: "lanothers",
        script: "lanothers-service.pl",
        host: "127.0.0.1",
        port: "3403",
        hw_type: "lanothers",
        needConf: false,
      },
      {
        label: "FortiGate",
        microservice: "fortigate",
        script: "fortigate-service.ts",
        host: "127.0.0.1",
        port: "3407",
        hw_type: "fortigate",
        needConf: false,
      },
      {
        label: "F5 Load Balancer",
        microservice: "f5loadbalancer",
        script: "f5loadbalancer-service.ts",
        host: "127.0.0.1",
        port: "3411",
        hw_type: "f5loadbalancer",
        needConf: false,
      },
      {
        label: "Palo Alto Firewall",
        microservice: "paloalto",
        script: "paloalto-service.ts",
        host: "127.0.0.1",
        port: "3410",
        hw_type: "paloalto",
        needConf: false,
      },
      {
        label: "Juniper",
        microservice: "juniper",
        script: "juniper-service.ts",
        host: "127.0.0.1",
        port: "3409",
        hw_type: "juniper",
        needConf: false,
      },
      {
        label: "IBM COS",
        microservice: "ibmcoss",
        script: "ibmcoss-service.pl",
        host: "127.0.0.1",
        port: "3214",
        hw_type: "ibmcoss",
        needConf: false,
      },
      {
        label: "QNAP",
        microservice: "qnap",
        script: "qnap-service.pl",
        host: "127.0.0.1",
        port: "3205",
        hw_type: "qnap",
        needConf: false,
      },
      {
        label: "DataDomain",
        microservice: "datadomain",
        script: "datadomain-service.pl",
        host: "127.0.0.1",
        port: "3212",
        hw_type: "datadomain",
        needConf: false,
      },
      {
        label: "AWS",
        microservice: "aws",
        script: "aws-service.ts",
        host: "127.0.0.1",
        port: "3501",
        hw_type: "aws",
        needConf: false,
      },
      {
        label: "Nimble",
        microservice: "nimble",
        script: "nimble-service.pl",
        host: "127.0.0.1",
        port: "3215",
        hw_type: "nimble",
        needConf: false,
      },
      {
        label: "StorageGRID",
        microservice: "storagegrid",
        script: "storagegrid-service.pl",
        host: "127.0.0.1",
        port: "3217",
        hw_type: "storagegrid",
        needConf: false,
      },
      {
        label: "VSPG",
        microservice: "vspg",
        script: "vspg-service.pl",
        host: "127.0.0.1",
        port: "3220",
        hw_type: "vspg",
        needConf: false,
      },
      {
        label: "Pure",
        microservice: "pure",
        script: "pure-service.pl",
        host: "127.0.0.1",
        port: "3221",
        hw_type: "pure",
        needConf: false,
      },
      {
        label: "Db2",
        microservice: "db2",
        script: "db2-service.pl",
        host: "127.0.0.1",
        port: "3304",
        hw_type: "db2",
        needConf: false,
      },
      {
        label: "NetApp",
        microservice: "netapp",
        script: "netapp-service.pl",
        host: "127.0.0.1",
        port: "3207",
        hw_type: "netapp",
        needConf: false,
      },
      {
        label: "InfiniBox",
        microservice: "infinibox",
        script: "infinibox-service.pl",
        host: "127.0.0.1",
        port: "3224",
        hw_type: "infinibox",
        needConf: false,
      },
      {
        label: "OceanStor",
        microservice: "oceanstor",
        script: "oceanstor-service.pl",
        host: "127.0.0.1",
        port: "3227",
        hw_type: "oceanstor",
        needConf: false,
      },
      {
        label: "PowerStore",
        microservice: "powerstore",
        script: "powerstore-service.pl",
        host: "127.0.0.1",
        port: "3226",
        hw_type: "powerstore",
        needConf: false,
      },
      {
        label: "Google Cloud",
        microservice: "gcloud",
        script: "gcloud-service.pl",
        host: "127.0.0.1",
        port: "3502",
        hw_type: "gcloud",
        needConf: false,
      },
      {
        label: "KCU (Skytap)",
        microservice: "skytap",
        script: "skytap-service.ts",
        host: "127.0.0.1",
        port: "3503",
        hw_type: "skytap",
        needConf: false,
        network_type: NetworkType.SocketIO,
      },
      {
        label: "IBM Cloud",
        microservice: "ibmcloud",
        script: "ibmcloud-service.ts",
        host: "127.0.0.1",
        port: "3504",
        hw_type: "ibmcloud",
        needConf: false,
        network_type: NetworkType.SocketIO,
      },
      {
        label: "ECS",
        microservice: "ecs",
        script: "ecs-service.pl",
        host: "127.0.0.1",
        port: "3225",
        hw_type: "ecs",
        needConf: false,
      },
      {
        label: "OracleVM",
        microservice: "oraclevm",
        script: "oraclevm-service.pl",
        host: "127.0.0.1",
        port: "3108",
        hw_type: "oraclevm",
        needConf: false,
      },
      {
        label: "oVirt",
        microservice: "ovirt",
        script: "ovirt-service.pl",
        host: "127.0.0.1",
        port: "3110",
        hw_type: "ovirt",
        needConf: false,
      },
      {
        label: "HCP",
        microservice: "hcp",
        script: "hcp-service.pl",
        host: "127.0.0.1",
        port: "3230",
        hw_type: "hcp",
        needConf: false,
      },
      {
        label: "DDNIntelliFlash",
        microservice: "ddnintelliflash",
        script: "ddnintelliflash-service.pl",
        host: "127.0.0.1",
        port: "3229",
        hw_type: "ddnintelliflash",
        needConf: false,
      },
      {
        label: "Datacore",
        microservice: "datacore",
        script: "datacore-service.pl",
        host: "127.0.0.1",
        port: "3231",
        hw_type: "datacore",
        needConf: false,
      },
      {
        label: "OceanStorPacific",
        microservice: "oceanstorpacific",
        script: "oceanstorpacific-service.pl",
        host: "127.0.0.1",
        port: "3228",
        hw_type: "oceanstorpacific",
        needConf: false,
      },
      {
        label: "OceanStorPacificNAS",
        microservice: "oceanstorpacificnas",
        script: "oceanstorpacificnas-service.pl",
        host: "127.0.0.1",
        port: "3233",
        hw_type: "oceanstorpacificnas",
        needConf: false,
      },
      {
        label: "OceanStorNAS",
        microservice: "oceanstornas",
        script: "oceanstornas-service.pl",
        host: "127.0.0.1",
        port: "3234",
        hw_type: "oceanstornas",
        needConf: false,
      },
      {
        label: "Synology",
        microservice: "synology",
        script: "synology-service.pl",
        host: "127.0.0.1",
        port: "3235",
        hw_type: "synology",
        needConf: false,
      },
      {
        label: "Unity",
        microservice: "unity",
        script: "unity-service.pl",
        host: "127.0.0.1",
        port: "3232",
        hw_type: "unity",
        needConf: false,
      },
      {
        label: "NetBackup",
        microservice: "netbackup",
        script: "netbackup-service.pl",
        host: "127.0.0.1",
        port: "3701",
        hw_type: "netbackup",
        needConf: false,
      },
      {
        label: "DS8000",
        microservice: "ds8k",
        script: "ds8k-service.pl",
        host: "127.0.0.1",
        port: "3237",
        hw_type: "ds8k",
        needConf: false,
      },
      {
        label: "IBM Storage Protect (TSM)",
        microservice: "ibmtsm",
        script: "ibmtsm-service.pl",
        host: "127.0.0.1",
        port: "3702",
        hw_type: "ibmtsm",
        needConf: false,
      },
      {
        label: "CEPH",
        microservice: "ceph",
        script: "ceph-service.ts",
        host: "127.0.0.1",
        port: "3236",
        hw_type: "ceph",
        needConf: false,
        network_type: NetworkType.SocketIO,
      },
      {
        label: "ExaGrid",
        microservice: "exagrid",
        script: "exagrid-service.pl",
        host: "127.0.0.1",
        port: "3239",
        hw_type: "exagrid",
        needConf: false,
      },
      {
        label: "Eternus",
        microservice: "eternus",
        script: "eternus-service.pl",
        host: "127.0.0.1",
        port: "3241",
        hw_type: "eternus",
        needConf: false,
      },
      {
        // TrueNAS Core / FreeNAS (FreeBSD, collectd) — Perl collector.
        label: "TrueNAS Core / FreeNAS",
        microservice: "truenas",
        script: "truenas-service.pl",
        host: "127.0.0.1",
        port: "3240",
        hw_type: "truenas",
        needConf: false,
      },
      {
        // TrueNAS SCALE (Linux) — TypeScript collector: WebSocket (25.04+/26) + REST (< 26),
        // chosen per-device by config (apiType, auto).
        label: "TrueNAS SCALE",
        microservice: "truenascale",
        script: "truenascale-service.ts",
        host: "127.0.0.1",
        port: "3249",
        hw_type: "truenascale",
        needConf: false,
      },
      {
        label: "Pure Storage FlashBlade",
        microservice: "pureblade",
        script: "pureblade-service.ts",
        host: "127.0.0.1",
        port: "3238",
        hw_type: "pureblade",
        needConf: false,
      },
      {
        label: "Veeam",
        microservice: "veeam",
        script: "veeam-service.ts",
        host: "127.0.0.1",
        port: "3703",
        hw_type: "veeam",
        needConf: false,
      },
      {
        label: "Commvault",
        microservice: "commvault",
        script: "commvault-service.ts",
        host: "127.0.0.1",
        port: "3704",
        hw_type: "commvault",
        needConf: false,
      },
      {
        label: "Veeam Backup & Replication",
        microservice: "veeambr",
        script: "veeambr-service.ts",
        host: "127.0.0.1",
        port: "3705",
        hw_type: "veeambr",
        needConf: false,
      },
      {
        label: "Cloudian HyperStore",
        microservice: "cloudian",
        script: "cloudian-service.ts",
        host: "127.0.0.1",
        port: "3250",
        hw_type: "cloudian",
        needConf: false,
      },
      {
        label: "HPE Morpheus VME",
        microservice: "morpheus",
        script: "morpheus-service.ts",
        host: "127.0.0.1",
        port: "3115",
        hw_type: "morpheus",
        needConf: false,
      },
      {
        label: 'IBM Spectrum Scale',
        microservice: 'gpfs',
        script: 'gpfs-service.pl',
        host: '127.0.0.1',
        port: '3243',
        hw_type: 'gpfs',
        needConf: false,
      },
      {
        label: 'Qumulo',
        microservice: 'qumulo',
        script: 'qumulo-service.pl',
        host: '127.0.0.1',
        port: '3242',
        hw_type: 'qumulo',
        needConf: false,
      },
      {
        label: 'HNAS',
        microservice: 'hnas',
        script: 'hnas-service.pl',
        host: '127.0.0.1',
        port: '3244',
        hw_type: 'hnas',
        needConf: false,
      },
      {
        label: 'Scality Ring',
        microservice: 'scalityring',
        script: 'scalityring-service.pl',
        host: '127.0.0.1',
        port: '3245',
        hw_type: 'scalityring',
        needConf: false,
      },

      {
        label: "IBM TS4300",
        microservice: "ibmts4300",
        script: "ibmts4300-service.ts",
        host: "127.0.0.1",
        port: "3801",
        hw_type: "ibmts4300",
        needConf: false,
      },
      {
        label: "IBM TS4500",
        microservice: "ibmts4500",
        script: "ibmts4500-service.ts",
        host: "127.0.0.1",
        port: "3802",
        hw_type: "ibmts4500",
        needConf: false,
      },
      {
        label: "Quantum Scalar",
        microservice: "quantumscalar",
        script: "quantumscalar-service.ts",
        host: "127.0.0.1",
        port: "3803",
        hw_type: "quantumscalar",
        needConf: false,
      },
      {
        label: "Cybernetics VTL",
        microservice: "cyberneticsvtl",
        script: "cyberneticsvtl-service.ts",
        host: "127.0.0.1",
        port: "3806",
        hw_type: "cyberneticsvtl",
        needConf: false,
      },
      {
        label: "IBM FlashSystem 900/840",
        microservice: "swizflash",
        script: "swizflash-service.pl",
        host: "127.0.0.1",
        port: "3246",
        hw_type: "swizflash",
        needConf: false,
      },
      {
        label: 'MongoDB',
        microservice: 'mongodb',
        script: 'mongodb-service.ts',
        host: '127.0.0.1',
        port: '3305',
        hw_type: 'mongodb',
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: "IBM TS2900",
        microservice: "ibmts2900",
        script: "ibmts2900-service.ts",
        host: "127.0.0.1",
        port: "3804",
        hw_type: "ibmts2900",
        needConf: false,
      },
      {
        label: 'Dell EMC² VPLEX',
        microservice: 'vplex',
        script: 'vplex-service.pl',
        host: '127.0.0.1',
        port: '3247',
        hw_type: 'vplex',
        needConf: false,
      },
      {
        label: 'Dell EMC² Metro node',
        microservice: 'metronode',
        script: 'metronode-service.pl',
        host: '127.0.0.1',
        port: '3248',
        hw_type: 'metronode',
        needConf: false,
      },
      {
        label: "Xen Server",
        microservice: "xenserver",
        script: "xenserver-service.ts",
        host: "127.0.0.1",
        port: "3815",
        hw_type: "xenserver",
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: "FusionCompute",
        microservice: "fusioncompute",
        script: "fusioncompute-service.ts",
        host: "127.0.0.1",
        port: "3116",
        hw_type: "fusioncompute",
        needConf: false,
        network_type: NetworkType.SocketIO
      },
      {
        label: "IBM TS3500",
        microservice: "ibmts3500",
        script: "ibmts3500-service.ts",
        host: "127.0.0.1",
        port: "3805",
        hw_type: "ibmts3500",
        needConf: false,
      },
    ];
  }

  /**
   * Microservice job schedule (minutes).
   *
   * The fetch interval must be compatible with the technology's metric granularity
   * declared in service/metrics/class/*.ts (`granularity` / `defaultGranularity`):
   *   - MetricGranularity.ONE_MINUTE  -> interval: 1
   *   - MetricGranularity.FIVE_MINUTES -> interval: 5 (or any multiple)
   * Larger intervals are allowed for rate-limited APIs but must remain a multiple
   * of the granularity, otherwise continuous aggregates will have gaps.
   */
  static jobs() {
    return [
      {
        microservice: "nutanix",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "proxmox",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "power",
        job: "perf",
        interval: 20,
      },
      {
        microservice: "power",
        job: "conf",
        interval: 60,
      },
      {
        microservice: "power",
        job: "hmclogs",
        interval: 1440,
      },
      {
        microservice: "power",
        job: "cmc",
        interval: 20,
      },
      {
        microservice: "mainframe",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "mainframe",
        job: "perf",
        interval: 1,
      },
      {
        microservice: "vmware",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "3par",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "eseries",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "isilon",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oraclezfs",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "dothill",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "compellent",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "postgres",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "mongodb",
        job: "fetch",
        interval: 5
      },
      {
        microservice: "sqlserver",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "sqlserver",
        job: "conf",
        interval: 60,
      },
      {
        microservice: "powerflex",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "swiz",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "vmax",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "xiv",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "xtremio",
        job: "fetch",
        interval: 60,
      },
      {
        microservice: "xtremio",
        job: "conf",
        interval: 360,
      },
      {
        microservice: "storeonce",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oracledb",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "rubrik",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "cohesity",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "sanbrcd",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "sanbrcdrestapi",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "synology",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "ceph",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "veeam",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "commvault",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "veeambr",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "cloudian",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "morpheus",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "sancisco",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "sannav",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "lancisco",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "lanothers",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "firewallcisco",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "fortigate",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "f5loadbalancer",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "paloalto",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "juniper",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "ibmcoss",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "datadomain",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "qnap",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "aws",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "nimble",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "kubernetes",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "kubernetes",
        job: "performance",
        interval: 1,
      },
      {
        microservice: "openshift",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "openshift",
        job: "performance",
        interval: 1,
      },
      {
        microservice: "tanzu",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "tanzu",
        job: "performance",
        interval: 1,
      },
      {
        microservice: "storagegrid",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "vspg",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "pure",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "db2",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "netapp",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "infinibox",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oceanstor",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "powerstore",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "gcloud",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "ecs",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oraclevm",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "ovirt",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "datacore",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "azure",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "ddnintelliflash",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "hcp",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "hcp",
        job: "perf",
        interval: 1,
      },
      {
        microservice: "unity",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oceanstorpacific",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oceanstorpacificnas",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "oceanstornas",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "netbackup",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "ds8k",
        job: "fetch",
        interval: 10,
      },
      {
        microservice: "ibmtsm",
        job: "fetch",
        interval: 30,
      },
      {
        microservice: "ibmtsm",
        job: "conf",
        interval: 20,
      },
      {
        microservice: "ibmcloud",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "truenas",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "truenascale",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "exagrid",
        job: "fetch",
        interval: 1,
      },
      {
        microservice: "eternus",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "skytap",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "pureblade",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "hpeilo",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "didrac",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "lxclarity",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: 'hpeoneview',
        job: 'fetch',
        interval: 5,
      },
      {
        microservice: 'supermicro',
        job: 'fetch',
        interval: 5,
      },
      {
        microservice: "cucsmanager",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: 'dellome',
        job: 'fetch',
        interval: 5,
      },
      {
        microservice: 'dellome',
        job: 'conf',
        interval: 1440,
      },
      {
        microservice: 'gpfs',
        job: 'fetch',
        interval: 5,
      },
      {
        microservice: "qumulo",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "scalityring",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "hnas",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "ibmts4300",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "ibmts4500",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "quantumscalar",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "cyberneticsvtl",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "swizflash",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: "ibmts2900",
        job: "fetch",
        interval: 5,
      },
      {
        microservice: 'vplex',
        job: 'fetch',
        interval: 5,
      },
      {
        microservice: 'metronode',
        job: 'fetch',
        interval: 5,
      },
      {
        microservice: "xenserver",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "fusioncompute",
        job: "fetch",
        interval: 20,
      },
      {
        microservice: "ibmts3500",
        job: "fetch",
        interval: 5,
      },
    ];
  }

  static defaultMsVariables(): Partial<MicroserviceVariables>[] {
    return [
      {
        hw_type: "linux",
        key: "router_port",
        value: "8162",
      },
      {
        hw_type: "linux",
        key: "legacy_service_port",
        value: "8163",
      },
      {
        hw_type: "linux",
        key: "go_service_port",
        value: "8164",
      },
      {
        hw_type: "linux",
        key: "go_service_tls_port",
        value: "8165",
      },
      {
        hw_type: "linux",
        key: "metrics_batch_size",
        value: "50000",
      },
      {
        hw_type: "linux",
        key: "metrics_flush_interval_sec",
        value: "600",
      },
      {
        hw_type: "linux",
        key: "arch_batch_size",
        value: "10000",
      },
      {
        hw_type: "linux",
        key: "arch_flush_interval_sec",
        value: "600",
      },
      {
        hw_type: "linux",
        key: "arch_http_chunk_size",
        value: "500",
      },
      {
        hw_type: "linux",
        key: "config_batch_size",
        value: "500",
      },
      {
        hw_type: "linux",
        key: "config_flush_interval_sec",
        value: "600",
      },
      {
        hw_type: "linux",
        key: "config_flush_offset_sec",
        value: "10",
      },
      {
        hw_type: "linux",
        key: "syslog_batch_size",
        value: "10000",
      },
      {
        hw_type: "linux",
        key: "syslog_flush_interval_sec",
        value: "600",
      },
    ];
  }
}
