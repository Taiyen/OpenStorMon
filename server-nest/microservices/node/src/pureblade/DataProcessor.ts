import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ApiService } from "../ts-modules/MicroServiceCore/ApiService";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { TestManager } from "../ts-modules/TestManager";
import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@dto/healthStatus.dto';
import { HealthStatusItem } from "@xormon/common/healthStatus.dto";
import { databaseConfiguration } from "@xormon/config/dataSource";

const getNumber = (val: any): number | undefined =>
  !isNaN(Number(val)) ? Number(val) : undefined;

export class DataProcessor {
  private apiService: ApiService;
  private collectedConfData: Record<string, any>;
  private arrayTrans: Record<string, any>;
  private apiVersion: string | null = null;
  private subsystemNames: Record<string, any> = {};
  private hwData: any = null; // for saving HS data
  private arrayCapacityFree?: number;
  // private logger: ServiceLogger;

  private readonly authHeaders = {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Connection': 'keep-alive',
      'x-auth-token': ''
    }
  };

  constructor(private props: any, private logger: ServiceLogger) {
  // constructor(private props: any) {
    const { apiHost, apiPort, apiToken = '' } = props.data;
    this.apiService = new ApiService(`https://${apiHost}${apiPort ? ':' + apiPort : ''}/api`, apiToken);
    this.collectedConfData = {}; // pro uchovani conf dat a pouzit generovani output pro getConf
    this.arrayTrans = {}; // name/id array
    this.subsystemNames = {};
    if (!this.logger) {
      this.logger = new ServiceLogger(
        this.props.data.microservice,
        props.data.hostcfg_id,
        props.data.hostalias,
        true, // colored output
        props.debug // debug level
      );
    }
  }

  /**
   * Logs in to the API and sets the JWT token in the ApiService.
   */
  async login(): Promise<void> {
    const endpoint = '/login';
    const options = {
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Connection': 'keep-alive',
        'api-token': this.apiService.getToken(),
      },
    };

    const response = await this.apiService.post(endpoint, {}, options);

    if (response && typeof response === 'object') {
      this.logger.debug(`LOGIN: ${JSON.stringify(response, null, 2)}`, 2);
    } else {
      this.logger.debug(`LOGIN: ${response}`, 2);
    }

    if (!response) {
      throw new Error('Login failed: No response received.');
    }

    if (response.statusCode !== 200) {
      const message = response.body?.error?.[0]?.message || response.body?.message || 'Unknown error';
      this.logger.error(`Login failed: ${message} (HTTP ${response.statusCode})`);
      throw new Error(`Login failed: ${message} (HTTP ${response.statusCode})`);
    }

    let token = response.body?.['x-auth-token'] || response.body?.['api_token'] || '';

    if (!token) {
      token = response.headers?.['x-auth-token'] || response.headers?.['api_token'] || '';
    }

    if (!token) {
      throw new Error('Login failed: Token not found in response.');
    }

    // save token to use in headers for other api calls
    this.authHeaders.headers['x-auth-token'] = token;
    this.logger.debug(`Login successful, token obtained`, 2);
  }

  /**
   * Fetches the API version and stores it in the `apiVersion` property.
   */
  async fetchApiVersion(): Promise<string> {
    const endpoint = '/api_version';

    const data = await this.apiService.get(endpoint);

    if (data && typeof data === 'object') {
      this.logger.debug(`VERSION: ${JSON.stringify(data, null, 2)}`, 2);
    } else {
      this.logger.debug(`VERSION: ${data}`, 2);
    }

    if (!data || !data.body.versions) {
      throw new Error('API version is not defined!');
    }

    const versions = Array.isArray(data.body.versions) ? data.body.versions : [data.body.versions];

    this.apiVersion = versions.pop() || '';

    if (!this.apiVersion) {
      throw new Error('Failed to fetch API version.');
    }

    return this.apiVersion;
  }

  /**
   * Ensures the API version is fetched before proceeding.
   */
  private ensureApiVersion(): void {
    if (!this.apiVersion) {
      throw new Error('API version is not available. Call `fetchApiVersion` first.');
    }
  }

  /**
   * Get serial from chassis
   */
  async getChassisSerial(): Promise<string | undefined> {
    try {
      // save this for health status data also to not call this api multiple times
      this.hwData = await this.apiService.get(`/${this.apiVersion}/hardware`, {
        headers: this.authHeaders.headers,
        skipDefaultHeaders: true,
      });

      if (this.hwData && typeof this.hwData === 'object') {
        this.logger.debug(`HARDWARE: ${JSON.stringify(this.hwData, null, 2)}`, 2);
      }

      if (!this.hwData?.body?.items) {
        return undefined;
      }

      // save only "ch" type for serial
      const chassis = this.hwData.body.items.find((item: any) => item.type === 'ch');
      return chassis?.serial;
    } catch (error) {
      this.logger.error(`Failed to fetch chassis serial: ${error.message}`);
      return undefined;
    }
  }

  /**
   * Collects data from multiple endpoints (e.g., pool, hardware).
   */
  async collectData(): Promise<Record<string, any>> {
    try {
      this.ensureApiVersion();

      const formattedPerfData: Record<string, any> = {
        pureblade: {
          pool: {},
          device: {},
          protocol: {},
          fs: {},
          bucket: {},
        }
      };

      const subsystems = ["pool", "protocol", "fs", "bucket"];
      const subsystemHandlers: Record<string, () => Promise<any>> = {
        pool: () => this.setArrays(),
        protocol: async () => {
          const nfsData = await this.setNfs("nfs");
          const smbData = await this.setNfs("smb");
          const s3Data = await this.setS3();
          return { nfs: nfsData, smb: smbData, s3: s3Data };
        },
        fs: () => this.setFs(),
        bucket: () => this.setBucket(),
      };

      for (const subsystem of subsystems) {
        if (subsystemHandlers[subsystem]) {
          const perfData = await subsystemHandlers[subsystem]();

          if (subsystem === 'protocol') {
            for (const protocol in perfData) {
              for (const item_id in perfData[protocol]) {
                if (!this.subsystemNames['protocol']) {
                  this.subsystemNames['protocol'] = {};
                }
                this.subsystemNames['protocol'][item_id] = perfData[protocol][item_id].name;

                if (!formattedPerfData.pureblade[subsystem][item_id]) {
                  formattedPerfData.pureblade[subsystem][item_id] = {};
                }

                if (perfData[protocol][item_id].perf) {
                  const timestamps = Object.keys(perfData[protocol][item_id].perf);

                  for (const timestamp of timestamps) {
                    if (!formattedPerfData.pureblade[subsystem][item_id][timestamp]) {
                      formattedPerfData.pureblade[subsystem][item_id][timestamp] = {};
                    }

                    Object.assign(
                      formattedPerfData.pureblade[subsystem][item_id][timestamp],
                      perfData[protocol][item_id].perf[timestamp]
                    );
                  }
                }
              }
            }
          } else {
            for (const item_id in perfData) {

              if (!this.subsystemNames[subsystem]) {
                this.subsystemNames[subsystem] = {};
              }
              this.subsystemNames[subsystem][item_id] = perfData[item_id].name;

              if (!formattedPerfData.pureblade[subsystem][item_id]) {
                formattedPerfData.pureblade[subsystem][item_id] = {};
              }

              if (perfData[item_id].perf) {
                for (const timestamp in perfData[item_id].perf) {
                  formattedPerfData.pureblade[subsystem][item_id][timestamp] = {
                    ...perfData[item_id].perf[timestamp]
                  };
                }
              }

              if (subsystem === "pool" && this.props.data.hostcfg_id) {``
                const deviceId = this.props.data.hostcfg_id;
                if (!formattedPerfData.pureblade.device[deviceId]) {
                  formattedPerfData.pureblade.device[deviceId] = {};
                }

                if (perfData[item_id].perf) {
                  for (const timestamp in perfData[item_id].perf) {
                    formattedPerfData.pureblade.device[deviceId][timestamp] = {
                      ...perfData[item_id].perf[timestamp]
                    };
                  }
                }
              }
            }
          }
        }
      }

      // console.log('Final formatted perf data:', JSON.stringify(formattedPerfData, null, 2));

      return formattedPerfData;
    } catch (error) {
      console.error('Error collecting data:', error);
      throw error;
    }
  }

  async setArrays(): Promise<any> {
    const section = 'pool';

    const confData = await this.apiService.get(`/${this.apiVersion}/arrays`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true
    });

    if (confData && typeof confData === 'object') {
      this.logger.debug(`ARRAY CONF: ${JSON.stringify(confData, null, 2)}`, 2);
    } else {
      this.logger.debug(`ARRAY CONF: ${confData}`, 2);
    }

    if (!confData || !confData.body.items) {
      throw new Error(`Array data is empty or invalid.`);
    }

    // Get chassis serial which also calls /hardware api endpoint for health status
    const chassisSerial = await this.getChassisSerial();
    if (chassisSerial) {
      if (!this.collectedConfData[this.props.data.hostcfg_id]) {
        this.collectedConfData[this.props.data.hostcfg_id] = {};
      }
      this.collectedConfData[this.props.data.hostcfg_id].serial = chassisSerial;
    }

    const keys = ['version', 'name', 'id', 'product_type'];

    const inventoryData: Record<string, any> = {};

    for (const array of confData.body.items) {
      if (!array.name || !array.id) {
        continue;
      }

      if (!this.arrayTrans[array.id]) {
        this.arrayTrans[array.id] = { name: array.name };
      }

      // Zakladni def objekt
      const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.${section}.${array.id}`);

      if (!inventoryData[item_id]) {
        inventoryData[item_id] = { name: array.name, perf: {} };
      }

      for (const key of keys) {
        let value = array[key];
        if (value !== undefined) {
          inventoryData[item_id][key] = value;
          if (!this.collectedConfData[this.props.data.hostcfg_id]) {
            this.collectedConfData[this.props.data.hostcfg_id] = {};
          }
          const keyMapping: Record<string, string> = {
            'product_type': 'model',
            'name': 'node_name'
          };
          const targetKey = keyMapping[key];
          if (targetKey) {
            if (key === 'name') {
              this.collectedConfData[this.props.data.hostcfg_id][key] = value;
            }
            this.collectedConfData[this.props.data.hostcfg_id][targetKey] = value;
          } else {
            this.collectedConfData[this.props.data.hostcfg_id][key] = value;
          }
        }
      }
    }

    const perfData = await this.apiService.get(`/${this.apiVersion}/arrays/performance?resolution=300000`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    if (perfData && typeof perfData === 'object') {
      this.logger.debug(`ARRAY PERF: ${JSON.stringify(perfData, null, 2)}`, 2);
    } else {
      this.logger.debug(`ARRAY PERF: ${perfData}`, 2);
    }

    if (!perfData || !perfData.body?.items || perfData.body.items.length === 0) {
      throw new Error(`${section} No performance data found!.`);
    }

    for (const perfElement of perfData.body.items) {
      if (!perfElement.name) {
        continue;
      }

      const foundId = Object.keys(this.arrayTrans).find(id => this.arrayTrans[id].name === perfElement.name);
      if (!foundId) {
        console.warn(`ID not found for name: ${perfElement.name}`);
        continue;
      }

      const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.${section}.${foundId}`);

      if (!inventoryData[item_id]) {
        inventoryData[item_id] = { name: perfElement.name, perf: {} };
      }

      let time = Number(perfElement.time);
      if (isNaN(time)) {
        continue;
      }
      time = Math.floor(time / 1000);

      if (!inventoryData[item_id]['perf'][time]) {
        inventoryData[item_id]['perf'][time] = {};
      }

      const read_io = getNumber(perfElement.reads_per_sec);
      const write_io = getNumber(perfElement.writes_per_sec);
      const read = getNumber(perfElement.output_per_sec) ?? getNumber(perfElement.read_bytes_per_sec); // fallback for other key in some cases
      const write = getNumber(perfElement.input_per_sec) ?? getNumber(perfElement.write_bytes_per_sec); // fallback for other key in some cases

      // latency
      const latencyMetrics = {
        resp_t_r: getNumber(perfElement.usec_per_read_op) / 1000,
        resp_t_w: getNumber(perfElement.usec_per_write_op) / 1000,
        resp_t: undefined as number | undefined,
      };

      // Compute overall response time
      if ((read_io + write_io) > 0) {
        latencyMetrics.resp_t = ((read_io * latencyMetrics.resp_t_r) + (write_io * latencyMetrics.resp_t_w)) / (read_io + write_io);
      }

      inventoryData[item_id]['perf'][time] = {
        read_io,
        write_io,
        read,
        write,
        io_rate: read_io === undefined && write_io === undefined ? undefined : (read_io ?? 0) + (write_io ?? 0),
        data_rate: read === undefined && write === undefined ? undefined : (read ?? 0) + (write ?? 0),
        // block size
        block_size: (read !== undefined && write_io !== undefined && (read_io + write_io) !== 0)
          ? (read + write) / (read_io + write_io)
          : 0,
        block_size_r: (read !== undefined && read_io !== undefined && read_io !== 0)
          ? read / read_io
          : 0,
        block_size_w: (write !== undefined && write_io !== undefined && write_io !== 0)
          ? write / write_io
          : 0,
        // block size end
        ...latencyMetrics,
      };
    }

    // capacity
    const capData = await this.apiService.get(`/${this.apiVersion}/arrays/space`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    if (capData && typeof capData === 'object') {
      this.logger.debug(`ARRAY SPACE: ${JSON.stringify(capData, null, 2)}`, 2);
    } else {
      this.logger.debug(`ARRAY SPACE: ${capData}`, 2);
    }

    for (const capElement of capData.body.items) {
      if (!capElement.name) {
        continue;
      }

      const foundId = Object.keys(this.arrayTrans).find(id => this.arrayTrans[id].name === capElement.name);
      if (!foundId) {
        console.warn(`ID not found for name: ${capElement.name}`);
        continue;
      }

      const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.${section}.${foundId}`);

      if (!inventoryData[item_id]) {
        inventoryData[item_id] = { name: capElement.name, perf: {} };
      }

      let time = Number(capElement.time);
      if (isNaN(time)) {
        continue;
      }
      time = Math.floor(time / 1000);

      if (!inventoryData[item_id]['perf'][time]) {
        inventoryData[item_id]['perf'][time] = {};
      }

      const capacityMetrics = {
        capacity_total: getNumber(capElement.capacity),
        unique: getNumber(capElement.space.unique),
        shared_space: getNumber(capElement.space.shared_space),
        capacity_used: getNumber(capElement.space.total_physical),
        virtual_capacity_total: getNumber(capElement.space.virtual),
        data_reduction_ratio: getNumber(capElement.space.data_reduction),
        system_space: getNumber(capElement.space.system_space),
        snapshot_capacity_used: getNumber(capElement.space.snapshots),
        capacity_free: getNumber(capElement.capacity) !== undefined && getNumber(capElement.space.total_physical) !== undefined
          ? getNumber(capElement.capacity)! - getNumber(capElement.space.total_physical)!
          : undefined,
        capacity_used_percent: getNumber(capElement.capacity) !== undefined && getNumber(capElement.space.total_physical) !== undefined && getNumber(capElement.capacity) !== 0
          ? (getNumber(capElement.space.total_physical)! / getNumber(capElement.capacity)!) * 100
          : undefined,

        capacity_oversubscr: undefined as number | undefined,
        capacity_oversubscr_percent: undefined as number | undefined,
      };

      // oversubscription
      if (capacityMetrics.capacity_total !== undefined && capacityMetrics.virtual_capacity_total !== undefined) {
        if (capacityMetrics.capacity_total < capacityMetrics.virtual_capacity_total) {
          capacityMetrics.capacity_oversubscr = capacityMetrics.virtual_capacity_total - capacityMetrics.capacity_total;
          capacityMetrics.capacity_oversubscr_percent = (capacityMetrics.virtual_capacity_total / capacityMetrics.capacity_total) * 100;
        } else {
          capacityMetrics.capacity_oversubscr = 0;
          capacityMetrics.capacity_oversubscr_percent = 0;
        }
      }

      this.arrayCapacityFree = capacityMetrics.capacity_free;

      Object.assign(inventoryData[item_id]['perf'][time], capacityMetrics);
    }

    return inventoryData;
  }

  async setNfs(section: string): Promise<any> {
    const protocol = section;

    const retData = await this.apiService.get(`/${this.apiVersion}/arrays/performance?protocol=${protocol}&resolution=300000`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    if (retData && typeof retData === 'object') {
      this.logger.debug(`${section}: ${JSON.stringify(retData, null, 2)}`, 2);
    } else {
      this.logger.debug(`${section}: ${retData}`, 2);
    }


    if (!retData || !retData.body.items) {
      this.logger.info(`${section} data is empty or invalid.`);
      return {};
    }

    const inventoryData: Record<string, any> = {};

    for (const perfElement of retData.body.items) {
      if (!perfElement.name) {
        continue;
      }

      const foundId = Object.keys(this.arrayTrans).find(id => this.arrayTrans[id].name === perfElement.name);
      if (!foundId) {
        console.warn(`ID not found for name: ${perfElement.name}`);
        continue;
      }

      const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.protocol.${foundId}`);

      if (!inventoryData[item_id]) {
        inventoryData[item_id] = { name: perfElement.name, perf: {} };
      }

      let time = Number(perfElement.time);
      if (isNaN(time)) {
        continue;
      }
      time = Math.floor(time / 1000);

      if (!inventoryData[item_id]['perf'][time]) {
        inventoryData[item_id]['perf'][time] = {};
      }

      const read_io = getNumber(perfElement.reads_per_sec);
      const write_io = getNumber(perfElement.writes_per_sec);
      const read = getNumber(perfElement.output_per_sec) ?? getNumber(perfElement.read_bytes_per_sec); // fallback for other key in some cases
      const write = getNumber(perfElement.input_per_sec) ?? getNumber(perfElement.write_bytes_per_sec); // fallback for other key in some cases

      // latency
      const latencyMetrics = {
        resp_t_r: getNumber(perfElement.usec_per_read_op) / 1000,
        resp_t_w: getNumber(perfElement.usec_per_write_op) / 1000,
        resp_t: undefined as number | undefined,
      };

      // overall latency
      if ((read_io + write_io) > 0) {
        latencyMetrics.resp_t = ((read_io * latencyMetrics.resp_t_r) + (write_io * latencyMetrics.resp_t_w)) / (read_io + write_io);
      }

      inventoryData[item_id]['perf'][time] = {
        [`${protocol}_read_ops`]: read_io,
        [`${protocol}_write_ops`]: write_io,
        [`${protocol}_read`]: read,
        [`${protocol}_write`]: write,
        [`${protocol}_ops_rate`]: read_io === undefined && write_io === undefined ? undefined : (read_io ?? 0) + (write_io ?? 0),
        [`${protocol}_data_rate`]: read === undefined && write === undefined ? undefined : (read ?? 0) + (write ?? 0),
        [`${protocol}_resp_t_r`]: latencyMetrics.resp_t_r,
        [`${protocol}_resp_t_w`]: latencyMetrics.resp_t_w,
        [`${protocol}_resp_t`]: latencyMetrics.resp_t,
      };
    }

    return inventoryData;
  }

  async setS3(): Promise<any> {

    const section = 's3';

    const retData = await this.apiService.get(`/${this.apiVersion}/arrays/s3-specific-performance?resolution=300000`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    if (retData && typeof retData === 'object') {
      this.logger.debug(`S3: ${JSON.stringify(retData, null, 2)}`, 2);
    } else {
      this.logger.debug(`S3: ${retData}`, 2);
    }

    if (!retData || !retData.body.items) {
      this.logger.info(`${section} data is empty or invalid.`);
      return {};
    }

    const inventoryData: Record<string, any> = {};

    for (const perfElement of retData.body.items) {
      if (!perfElement.name) {
        continue;
      }

      const foundId = Object.keys(this.arrayTrans).find(id => this.arrayTrans[id].name === perfElement.name);
      if (!foundId) {
        console.warn(`ID not found for name: ${perfElement.name}`);
        continue;
      }

      const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.protocol.${foundId}`);

      if (!inventoryData[item_id]) {
        inventoryData[item_id] = { name: perfElement.name, perf: {} };
      }

      let time = Number(perfElement.time);
      if (isNaN(time)) {
        continue;
      }
      time = Math.floor(time / 1000);

      if (!inventoryData[item_id]['perf'][time]) {
        inventoryData[item_id]['perf'][time] = {};
      }


      const read_buckets = getNumber(perfElement.read_buckets_per_sec);
      const write_buckets = getNumber(perfElement.write_buckets_per_sec);

      const read_objects = getNumber(perfElement.read_objects_per_sec);
      const write_objects = getNumber(perfElement.write_objects_per_sec);
      // const others = getNumber(perfElement.others_per_sec);

      const read_ops = (read_buckets !== undefined ? read_buckets : 0) + (read_objects !== undefined ? read_objects : 0) || undefined;
      const write_ops = (write_buckets !== undefined ? read_buckets : 0) + (write_objects !== undefined ? write_objects : 0) || undefined;

      // latency
      const usec_per_read_bucket_op = getNumber(perfElement.usec_per_read_bucket_op) / 1000;
      const usec_per_read_object_op = getNumber(perfElement.usec_per_read_object_op) / 1000;

      const usec_per_write_bucket_op = getNumber(perfElement.usec_per_write_bucket_op) / 1000;
      const usec_per_write_object_op = getNumber(perfElement.usec_per_write_object_op) / 1000;

      const resp_t_r = (read_buckets !== undefined && read_objects !== undefined && (read_buckets + read_objects) !== 0)
        ? ((read_buckets * usec_per_read_bucket_op) + (read_objects * usec_per_read_object_op)) / (read_buckets + read_objects)
        : undefined;
      const resp_t_w = (write_buckets !== undefined && write_objects !== undefined && (write_buckets + write_objects) !== 0)
        ? ((write_buckets * usec_per_write_bucket_op) + (write_objects * usec_per_write_object_op)) / (write_buckets + write_objects)
        : undefined;
      const resp_t = (read_ops !== undefined && write_ops !== undefined && (read_ops + write_ops) !== 0)
        ? ((read_ops * resp_t_r!) + (write_ops * resp_t_w!)) / (read_ops + write_ops)
        : undefined;
      // end latency

      inventoryData[item_id]['perf'][time] = {
        [`${section}_read_ops`]: read_ops,
        [`${section}_write_ops`]: write_ops,
        [`${section}_ops_rate`]: read_ops === undefined && write_ops === undefined ? undefined : (read_ops ?? 0) + (write_ops ?? 0),
        [`${section}_resp_t_r`]: resp_t_r,
        [`${section}_resp_t_w`]: resp_t_w,
        [`${section}_resp_t`]: resp_t,
      };
    }
    return inventoryData;
  }

  // async setFs(): Promise<any> {

  //   const section = 'fs';

  //   const retData = await this.apiService.get(`/${this.apiVersion}/file-systems/performance?resolution=300000`, {
  //     headers: this.authHeaders.headers,
  //     skipDefaultHeaders: true,
  //   });

  //   if (retData && typeof retData === 'object') {
  //     this.logger.debug(`FS PERF: ${JSON.stringify(retData, null, 2)}`, 2);
  //   } else {
  //     this.logger.debug(`FS PERF: ${retData}`, 2);
  //   }

  //   if (!retData || !retData.body.items) {
  //     this.logger.info(`${section} data is empty or invalid.`);
  //     return {};
  //   }

  //   const inventoryData: Record<string, any> = {};

  //   for (const perfElement of retData.body.items) {
  //     if (!perfElement.name || !perfElement.id) {
  //       continue;
  //     }

  //     const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.${section}.${perfElement.id}`);

  //     if (!inventoryData[item_id]) {
  //       inventoryData[item_id] = { name: perfElement.name, perf: {} };
  //     }

  //     let time = Number(perfElement.time);
  //     if (isNaN(time)) {
  //       continue;
  //     }
  //     time = Math.floor(time / 1000);

  //     if (!inventoryData[item_id]['perf'][time]) {
  //       inventoryData[item_id]['perf'][time] = {};
  //     }

  //     const read_io = getNumber(perfElement.reads_per_sec);
  //     const write_io = getNumber(perfElement.writes_per_sec);
  //     const read = getNumber(perfElement.read_bytes_per_sec);
  //     const write = getNumber(perfElement.write_bytes_per_sec);

  //     // latency
  //     const latencyMetrics = {
  //       resp_t_r: getNumber(perfElement.usec_per_read_op) / 1000,
  //       resp_t_w: getNumber(perfElement.usec_per_write_op) / 1000,
  //       resp_t: undefined as number | undefined,
  //     };

  //     // overall latency
  //     if ((read_io + write_io) > 0) {
  //       latencyMetrics.resp_t = ((read_io * latencyMetrics.resp_t_r) + (write_io * latencyMetrics.resp_t_w)) / (read_io + write_io);
  //     }

  //     inventoryData[item_id]['perf'][time] = {
  //       read_io: read_io,
  //       write_io: write_io,
  //       read: read,
  //       write: write,
  //       io_rate: read_io === undefined && write_io === undefined ? undefined : (read_io ?? 0) + (write_io ?? 0),
  //       data_rate: read === undefined && write === undefined ? undefined : (read ?? 0) + (write ?? 0),
  //       ...latencyMetrics,
  //     };
  //   }

  //   const capData = await this.apiService.get(`/${this.apiVersion}/file-systems`, {
  //     headers: this.authHeaders.headers,
  //     skipDefaultHeaders: true,
  //   });

  //   if (capData && typeof capData === 'object') {
  //     this.logger.debug(`FS CAP: ${JSON.stringify(capData, null, 2)}`, 2);
  //   } else {
  //     this.logger.debug(`FS CAP: ${capData}`, 2);
  //   }

  //   if (!capData?.body?.items) {
  //     console.warn("FS capacity data is empty or invalid.");
  //     return;
  //   }

  //   for (const capElement of capData.body.items) {
  //     if (!capElement.name || !capElement.id) {
  //       continue;
  //     }

  //     const item_id = UtilityFunctions.createHashKey(`${this.props.data.hostcfg_id}.fs.${capElement.id}`);

  //     if (!inventoryData[item_id]) {
  //       continue;
  //     }

  //     const capacityMetrics = {
  //       capacity_total: getNumber(capElement.provisioned),
  //       unique: getNumber(capElement.space?.unique),
  //       snapshots: getNumber(capElement.space?.snapshots),
  //       // destroyed: getNumber(capElement.space?.destroyed),
  //       virtual: getNumber(capElement.space?.virtual),
  //     };

  //     const capacity_used = (capacityMetrics.unique ?? 0) + (capacityMetrics.snapshots ?? 0);

  //     if (capacityMetrics.capacity_total !== undefined) {
  //       Object.assign(capacityMetrics, {
  //         capacity_used,
  //         capacity_free: capacityMetrics.capacity_total - capacity_used,
  //         capacity_used_percent: capacityMetrics.capacity_total !== 0
  //           ? (capacity_used / capacityMetrics.capacity_total) * 100
  //           : undefined
  //       });
  //     }


  //     for (const timestamp in inventoryData[item_id].perf) {
  //       inventoryData[item_id].perf[timestamp] = {
  //         ...inventoryData[item_id].perf[timestamp],
  //         ...capacityMetrics
  //       };
  //     }
  //   }

  //   return inventoryData;
  // }

  async setFs(): Promise<any> {
    const section = "fs";

    // load all FS first, ids, names, capacity
    const fsResp = await this.apiService.get(`/${this.apiVersion}/file-systems`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    const fsItems = fsResp?.body?.items ?? [];

    if (!fsItems.length) {
      this.logger.info("No file systems found.");
      return {};
    }

    //  filter ids only
    const fsIds = fsItems.map(fs => fs.id).filter(Boolean);
    // chunk magic, send by 10 ids per request, more causes 400 error
    const chunkArray = <T>(arr: T[], size: number): T[][] => {
      const chunks: T[][] = [];
      for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
      }
      return chunks;
    };

    const fsChunks = chunkArray(fsIds, 10);
    let perfItems: any[] = [];

    // send request for each 10 of ids
    for (const chunk of fsChunks) {

      const url = `/${this.apiVersion}/file-systems/performance?resolution=300000&ids=${encodeURIComponent(chunk.join(","))}`;
      
      this.logger.debug(`API FS perf request URL: ${url}`, 2);

      const retData = await this.apiService.get(url, {
        headers: this.authHeaders.headers,
        skipDefaultHeaders: true,
      });

      if (retData && typeof retData === 'object') {
        this.logger.debug(`FS PERF: ${JSON.stringify(retData, null, 2)}`, 2);
      } else {
        this.logger.debug(`FS PERF: ${retData}`, 2);
      }

      // append all items into one array
      if (retData?.body?.items) {
        perfItems = perfItems.concat(retData.body.items);
      }
    }

    if (!perfItems.length) {
      this.logger.info(`${section} performance data is empty.`);
      return {};
    }

    // build inventory data
    const inventoryData: Record<string, any> = {};

    for (const perfElement of perfItems) {
      if (!perfElement.id || !perfElement.name) continue;

      const item_id = UtilityFunctions.createHashKey(
        `${this.props.data.hostcfg_id}.${section}.${perfElement.id}`
      );

      inventoryData[item_id] ??= { name: perfElement.name, perf: {} };

      let time = Number(perfElement.time);
      if (isNaN(time)) continue;
      time = Math.floor(time / 1000);

      inventoryData[item_id].perf[time] ??= {};

      const read_io = getNumber(perfElement.reads_per_sec);
      const write_io = getNumber(perfElement.writes_per_sec);
      const read = getNumber(perfElement.read_bytes_per_sec);
      const write = getNumber(perfElement.write_bytes_per_sec);

      const latency_r = getNumber(perfElement.usec_per_read_op) / 1000;
      const latency_w = getNumber(perfElement.usec_per_write_op) / 1000;

      // weighted avg for latency magic
      let latency: number | undefined;
      if ((read_io ?? 0) + (write_io ?? 0) > 0) {
        latency = ((read_io ?? 0) * (latency_r ?? 0) + (write_io ?? 0) * (latency_w ?? 0)) / ((read_io ?? 0) + (write_io ?? 0));
      }

      inventoryData[item_id].perf[time] = {
        read_io,
        write_io,
        read,
        write,
        io_rate: (read_io ?? 0) + (write_io ?? 0),
        data_rate: (read ?? 0) + (write ?? 0),
        resp_t_r: latency_r,
        resp_t_w: latency_w,
        resp_t: latency
      };
    }

    //  add capacity data from /file-systems endpoint
    for (const fs of fsItems) {
      if (!fs.id || !fs.name) continue;

      const item_id = UtilityFunctions.createHashKey(
        `${this.props.data.hostcfg_id}.${section}.${fs.id}`
      );
      // skip if no perf data present for fs
      if (!inventoryData[item_id]) continue;

      const capacity_total = getNumber(fs?.provisioned);
      const unique = getNumber(fs.space?.unique);
      const snapshot_capacity_used = getNumber(fs.space?.snapshots);
      const virtual = getNumber(fs.space?.virtual);
      const data_reduction_ratio = getNumber(fs.space?.data_reduction);
      const physical_capacity_total = getNumber(fs.space?.total_physical);

      // "data_reduction": 0,
      // "snapshots": 0,
      // "total_physical": 0,
      // "unique": 0,
      // "virtual": 0

      const capacity_free = capacity_total !== undefined 
        ? capacity_total - (virtual ?? 0) 
        : undefined; // change from unique + snap

      const capacityMetrics =
        capacity_total !== undefined
          ? {
              capacity_total,
              capacity_used: virtual,
              capacity_free,
              capacity_used_percent:
                capacity_total !== 0
                  ? (virtual / capacity_total) * 100
                  : undefined,
              physical_capacity_used: unique,
              snapshot_capacity_used,
              virtual,
              physical_capacity_total,
              data_reduction_ratio
            }
          : { unique, snapshot_capacity_used, virtual };
      // add timestamps for capacity data, no time is returned
      for (const timestamp in inventoryData[item_id].perf) {
        inventoryData[item_id].perf[timestamp] = {
          ...inventoryData[item_id].perf[timestamp],
          ...capacityMetrics,
        };
      }
    }
    return inventoryData;
  }

  async setBucket(): Promise<any> {
    const section = 'bucket';
    const inventoryData: Record<string, any> = {};

    const retData = await this.apiService.get(`/${this.apiVersion}/buckets`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    if (retData && typeof retData === 'object') {
      this.logger.debug(`BUCKETS: ${JSON.stringify(retData, null, 2)}`, 2);
    } else {
      this.logger.debug(`BUCKETS: ${retData}`, 2);
    }

    if (!retData?.body?.items) {
      this.logger.info(`${section} data is empty or invalid.`);
      return {};
    }

    for (const bucketData of retData.body.items) {
      if (!bucketData.name || !bucketData.id) {
        continue;
      }

      const bucketPerf = await this.apiService.get(
        `/${this.apiVersion}/buckets/performance?resolution=300000&ids=${bucketData.id}`, {
          headers: this.authHeaders.headers,
          skipDefaultHeaders: true,
        }
      );

      if (bucketPerf && typeof bucketPerf === 'object') {
        this.logger.debug(`BUCKET PERF: ${JSON.stringify(bucketPerf, null, 2)}`, 2);
      } else {
        this.logger.debug(`BUCKET PERF: ${bucketPerf}`, 2);
      }

      if (!bucketPerf?.body?.items) {
        this.logger.error(`No performance data found for bucket: ${bucketData.name}`);
        continue;
      }

      const item_id = UtilityFunctions.createHashKey(
        `${this.props.data.hostcfg_id}.${section}.${bucketData.id}`
      );

      inventoryData[item_id] = {
        name: bucketData.name,
        perf: {}
      };

      for (const perf of bucketPerf.body.items) {
        let time = Number(perf.time);
        if (isNaN(time)) {
          continue;
        }
        time = Math.floor(time / 1000);

        if (!inventoryData[item_id]['perf'][time]) {
          inventoryData[item_id]['perf'][time] = {};
        }

        const read_io = getNumber(perf.reads_per_sec);
        const write_io = getNumber(perf.writes_per_sec);
        const read = getNumber(perf.read_bytes_per_sec);
        const write = getNumber(perf.write_bytes_per_sec);

        // Calculate latencies
        const latencyMetrics = {
          resp_t_r: getNumber(perf.usec_per_read_op) / 1000,
          resp_t_w: getNumber(perf.usec_per_write_op) / 1000,
          resp_t: undefined as number | undefined
        };

        if ((read_io ?? 0) + (write_io ?? 0) > 0) {
          latencyMetrics.resp_t = (
            ((read_io ?? 0) * (latencyMetrics.resp_t_r ?? 0)) +
            ((write_io ?? 0) * (latencyMetrics.resp_t_w ?? 0))
          ) / ((read_io ?? 0) + (write_io ?? 0));
        } else if (latencyMetrics.resp_t_r === 0 && latencyMetrics.resp_t_w === 0) {
          latencyMetrics.resp_t = 0;
        }

        const quotaLimit = bucketData.quota_limit !== undefined && bucketData.quota_limit !== null
          ? getNumber(bucketData.quota_limit)
          : undefined;
        const capacity_used = getNumber(bucketData.space.total_physical);
        const capacity_total = quotaLimit !== undefined ? quotaLimit : this.arrayCapacityFree;

        let capacity_free: number | undefined;
        if (capacity_used !== undefined && capacity_total !== undefined) {
          capacity_free = capacity_total - capacity_used;
        }

        inventoryData[item_id]['perf'][time] = {
          read_io,
          write_io,
          read,
          write,
          io_rate: read_io === undefined && write_io === undefined ?
            undefined :
            (read_io ?? 0) + (write_io ?? 0),
          data_rate: read === undefined && write === undefined ?
            undefined :
            (read ?? 0) + (write ?? 0),
          ...latencyMetrics,
          data_reduction_ratio: getNumber(bucketData.space.data_reduction),
          capacity_total,
          capacity_used,
          capacity_free,
          physical_capacity_used: getNumber(bucketData.space.unique),
          virtual_capacity_used: getNumber(bucketData.space.virtual),
          snapshot_capacity_used: getNumber(bucketData.space.snapshots),
        };
      }
    }

    // console.log('Bucket data:', JSON.stringify(inventoryData, null, 2));

    return inventoryData;
  }


  /**
  * Returns structured arch data.
  * @param timestamp - The timestamp for the data.
  */
  async getArch(): Promise<any[]> {
    // device
    const archData: any[] = [
      {
        hostcfg_id: this.props.data.hostcfg_id,
        hw_type: this.props.data.microservice,
        item_id: this.props.data.hostcfg_id,
        label: this.props.data.hostalias,
        parents: [],
        subsystem: "device",
      },
    ];


    for (const [subsystem, nameMapping] of Object.entries(this.subsystemNames)) {
      for (const [itemId, name] of Object.entries(nameMapping)) {
        archData.push({
          item_id: itemId,
          label: name,
          hw_type: this.props.data.microservice,
          subsystem,
          parents: [this.props.data.hostcfg_id],
          hostcfg_id: this.props.data.hostcfg_id,
        });
      }
    }

    return archData;
  }


  async getHealthStatus(): Promise<{ data: Record<string, any>; status: HealthStatusItem }> {
    const hardware: any[] = [];
    const alerts: any[] = [];
    let calculatedStatus: Status = STATUS.OK;
    let errorMessages: string[] = [];

    // use hwData from chassis serial or try again if not available
    const hwData = this.hwData || await this.apiService.get(`/${this.apiVersion}/hardware`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    for (const hw of hwData.body.items) {
      const status = hw.status;

      if (status &&
          !status.match(/ok|healthy/i) &&
          !status.match(/warn/i) &&
          !status.match(/not_installed/i) &&
          !status.match(/unused/i) &&
          !status.match(/unclaimed/i)) {
        calculatedStatus = STATUS.CRITICAL;
        errorMessages.push(
          `Hardware error: ${hw.name} - Status: ${hw.status}`
        );
      } else if (status.match(/warn/i)) {
        if (calculatedStatus !== STATUS.CRITICAL) {
          calculatedStatus = STATUS.WARNING;
        }
        errorMessages.push(
          `Hardware warning: ${hw.name} - Status: ${hw.status}`
        );
      }

      hardware.push({
        name: hw.name || 'unknown',
        status: hw.status || 'unknown',
        serial: hw.serial || undefined,
        model: hw.model || undefined,
        identify_enabled: hw.identify_enabled === true ? true : hw.identify_enabled === false ? false : undefined,
        details: hw.details || undefined,
        slot: hw.slot || undefined,
        speed: hw.speed || undefined,
        temperature: hw.temperature || undefined,
      });
    }

    // ALERTS
    const alertsData = await this.apiService.get(`/${this.apiVersion}/alerts`, {
      headers: this.authHeaders.headers,
      skipDefaultHeaders: true,
    });

    for (const alert of alertsData.body.items) {
      // skip info alerts
      if (alert.severity && alert.severity === "informational") {
        continue;
      }

      if (alert.severity === "critical" && alert.state !== "closed") {
        calculatedStatus = STATUS.CRITICAL;
        errorMessages.push(`Critical alert: ${alert.name} ${alert.summary}`);
      }

      alerts.push({
        severity: alert.severity || 'unknown',
        time: alert.created || undefined,
        name: alert.name || 'unknown',
        state: alert.state || 'unknown',
        summary: alert.summary || undefined,
        component_name: alert.component_name || undefined,
        action: alert.action || undefined,
        description: alert.description || undefined,
        knowledge: alert.knowledge_base_url || undefined,
      });
    }

    return {
      data: {
        [this.props.data.hostcfg_id]: {
          health_status_data: {
            hardware,
            alerts
          }
        }
      },
      status: {
        label: '',
        item_id: this.props.data.hostcfg_id,
        status: calculatedStatus,
        ...(errorMessages.length > 0 && { data: errorMessages.join(', ') })
      } as unknown as HealthStatusItem
    };
  }

/**
 * Returns configuration data in a structured format.
 * @returns Configuration object.
 */
  async getConf(): Promise<any> {
    const confData: Record<string, any> = {};

    for (const [uuid, properties] of Object.entries(this.collectedConfData)) {
      confData[uuid] = {};

      for (const [property_name, property_data] of Object.entries(properties)) {
        confData[uuid][property_name] = property_data;
      }
    }

    return confData;
  }

  async logout(): Promise<void> {

    const endpoint = '/logout';

    try {
      await this.apiService.post(endpoint, {}, this.authHeaders);
      this.apiService.setToken('');
      this.logger.debug('Logout successful', 2);
    } catch (error) {
      this.logger.error(`Logout failed: ${error.message}`);
      throw error;
    }
  }
}
