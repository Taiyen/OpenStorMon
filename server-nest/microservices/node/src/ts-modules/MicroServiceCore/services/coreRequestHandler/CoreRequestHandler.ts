import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { Architecture } from "@xormon/common/architecture.dto";
import { HttpStatus, RequestBuilder, RequestMethod, RequestOptions, RequestResponse } from "@xormon/request/request.builder"
import * as http from "http";
import { ServiceLogger } from "../../../ServiceLogger";
import { ServiceClient } from "../../../ServiceClient";
import { ItemPropertyObject } from "@xormon/metrics-server/configuration.service";
import { createHash } from "@xormon/util/crypto";
import { RequestPool } from "@xormon/request/request.pool";
import { DataProcessingService } from "../DataProcessingService";

export type KeyTypeGeneric<K> = { [key: string]: K };

//the props data you define in your ms have to extend this class as well
//define the possible advanced settings variables to the data type as well, see example in IBMCloud.ts
export interface DataPropsType {
  hostcfg_id: string;
  hostalias: string;
}

export type TaskData<K extends DataPropsType> = {
  jwt: string; // JWT token
  task: string; // 'fetch' | 'conf' | 'test'
  data: K; // hostcfg json data
  destinations?: { // target destinations
    destination: string // ip adress with prot & port
    token: string // destination token
  }[]
}

export interface SubsystemHierarchy {
  subsystem: string,
  access_key: string,
  confExclude?: string[],
  skipConf?: boolean,
  rootItem?: boolean,
  children?: SubsystemHierarchy[]
}

export type PerfData = {
  [subsystem: string]: {
    [id: string]: {
      [timestamp: string]: {
        [metric: string]: number
      }
    }
  }
}

export interface ObjectItem {
  item_id: string,
  subsystem: string,
  hw_type: string,
  children: ObjectItem[],
  perfData: any
}

type path = DataPath | DataFetchType | string;

type DataPath = {
  [treeAccessKey: string]: path
};

type DataFetchType = {
  url: string,
  dataPaths: string[][],
  accessKeys?: string[]
};

export function getValuesByPathsSingleTraversal(obj: any, paths: string[][], accessKeys?: string[]) {
  let results: any[] | any = Array(paths.length).fill(null); // Pre-fill the results array with null
  if (accessKeys && accessKeys.length !== paths.length) {
    accessKeys = null;
    console.error("Specify the same number of access keys as number of paths");
    console.error(accessKeys, paths);
  } else if (accessKeys) {
    results = {};
  }

  function traverse(currentObj: any, currentDepth: number, activePaths: number[][]) {
    if (currentObj === null || currentObj === undefined) return;

    // Loop through active paths
    for (let i = 0; i < activePaths.length; i++) {
      const [pathIndex, depth] = activePaths[i];
      const path = paths[pathIndex];

      // If we've reached the end of the path, store the value
      if (depth === path.length) {
        if (accessKeys) {
          results[accessKeys[pathIndex]] = currentObj;
        } else {
          results[pathIndex] = currentObj;
        }
      } else {
        const nextKey = path[depth];
        if (currentObj[nextKey] !== undefined) {
          traverse(currentObj[nextKey], depth + 1, [[pathIndex, depth + 1]]);
        }
      }
    }
  }

  // Start with all paths at depth 0
  const initialPaths = paths.map((_, i) => [i, 0]);
  traverse(obj, 0, initialPaths);

  return results;
}

const deepGet = (obj: any, keys: string[]) => keys.reduce((xs, x) => xs?.[x] ?? null, obj);

//CoreRequestHandler
export abstract class CoreRequestHandler<PropsType extends DataPropsType, RootParent> {

  protected requestHeader: http.OutgoingHttpHeaders = {};
  protected accessToken: string = null;
  protected rootObject: KeyTypeGeneric<RootParent> = {};

  private healthStatuses: any[] = [];
  private confProps: ItemPropertyObject = {};
  private architecture: Architecture[] = [];
  protected perfData: PerfData = {};

  protected hostcfgData: any;

  protected hostcfg_id: string;
  protected hostalias: string;
  protected requestPool: RequestPool;

  constructor(protected taskInfo: TaskData<PropsType>, protected hw_type: string, protected logger: ServiceLogger, protected serviceClient: ServiceClient, concurrentRequestLimit?: number, timeoutRetries: number = 1) {
    this.hostcfg_id = this.taskInfo.data.hostcfg_id;
    this.hostalias = this.taskInfo.data.hostalias;
    this.requestPool = new RequestPool(concurrentRequestLimit, PROTO.HTTPS, this.taskInfo["timeoutRetries"] ? parseInt(this.taskInfo["timeoutRetries"]) : timeoutRetries, true, this.taskInfo["slidingWindowLimit"] ? parseInt(this.taskInfo["slidingWindowLimit"]) : null, this.taskInfo["slidingWindowDurationMs"] ? parseInt(this.taskInfo["slidingWindowDurationMs"]) : 60 * 1000);
  }

  convertMemory(power: "k" | "m" | "g" | "t", value: string | number) {
    const powers = { 'k': 1, 'm': 2, 'g': 3, 't': 4 };
    return parseFloat("" + value) * Math.pow(1024, powers[power])
  }

  convertMemoryObjectByKey<K extends {}>(accessKeys: string[], obj: K, power: "k" | "m" | "g" | "t" = "g"): K {
    for (const key of accessKeys) {
      if (key in obj) {
        obj[key] = this.convertMemory(power, obj[key]);
      }
    }
    return obj;
  }

  //pass api endpoint for token, body with creds, or possibly custom http header for authorization
  //path needs to specify path to key inside the response, ex. -> object.prop1.prop12.prop13 would be ["prop1", "prop12", "prop13"], its array of paths so one path is one array inside of path array
  //default goes for bearer if you need custom stuff just rewrite the function inside your ms
  async setAccesTokenHeader(path: DataFetchType, body: any, headers: http.OutgoingHttpHeaders) {
    const reqOptions: RequestOptions = {
      url: path.url,
      method: RequestMethod.POST,
      protocol: PROTO.HTTPS,
      timeout: 30000,
      body: body,
      headers: headers ? headers : null
    }
    const response = await this.requestPool.simpleRequest(reqOptions, false, true);
    this.accessToken = "Bearer " + getValuesByPathsSingleTraversal(response, path.dataPaths)[0];
    this.requestHeader.authorization = this.accessToken;
  }

  async processRequest<K>(path: DataFetchType, method: RequestMethod, body?: any, headers?: http.OutgoingHttpHeaders): Promise<K> {
    const reqOptions: RequestOptions = {
      url: path.url,
      method: method,
      protocol: PROTO.HTTPS,
      timeout: 30000,
      body: body,
      headers: headers ? { ...headers, authorization: headers.authorization ? headers.authorization : this.requestHeader.authorization } : this.requestHeader
    }
    try {
      const response = await this.requestPool.simpleRequest(reqOptions, false, true);
      if (response.error) {
        console.error("Error while processing request " + path.url + " Status code: " + response.statusCode);
        console.error(response.error)
      } else if (response.statusCode !== 200 && response.statusCode !== 201) {
        console.error("Error while processing request " + path.url + " Status code: " + response.statusCode);
        console.error(response.body);
      }
      return getValuesByPathsSingleTraversal(response, path.dataPaths, path.accessKeys);

    } catch (error) {
      console.error(error);
    }
    return null;
  }

  mapObjectValues<K>(objects: any[], dataPaths: string[][], accessKeys: string[]): K[] {
    return objects.map(object => {
      return getValuesByPathsSingleTraversal(object, dataPaths, accessKeys);
    })
  }

  mapObjectValuesToKeyGenerics<K>(objects: any[], dataPaths: string[][], accessKeys: string[], item_id_key: string = "item_id", stringify_keys?: string[]): KeyTypeGeneric<K> {

    let genericKeyObject = {};
    for (const obj of objects) {
      const newObj = getValuesByPathsSingleTraversal(obj, dataPaths, accessKeys);
      if (stringify_keys && stringify_keys.length) {
        for (const key of stringify_keys) {
          if (key in newObj) {
            try {
              newObj[key] = JSON.stringify(newObj[key]);
            } catch (error) {
              console.error(error);
            }
          }
        }
      }
      genericKeyObject[newObj[item_id_key]] = newObj;
    }

    return genericKeyObject;
  }

  mapObjectValuesToKeyGenericsByKey<K>(objects: any[], item_id_key: string = "item_id", hash_value?: boolean, hashConcat: string = ""): KeyTypeGeneric<K> {

    let genericKeyObject = {};
    for (const obj of objects) {
      if (hash_value) {
        obj[item_id_key] = this.createMd5Hash(obj[item_id_key] + hashConcat);
      }
      genericKeyObject[obj[item_id_key]] = obj;
    }

    return genericKeyObject;
  }

  confPropertyRenamer(obejct: { [key: string]: any }, oldProps: string[], newProps: string[]) {
    if (!obejct || oldProps.length !== newProps.length) {
      console.error(`Conf property rename error: object null or length of arrays doesnt match`);
      return obejct;
    }

    for (let i = 0; i < oldProps.length; i++) {
      if (oldProps[i] in obejct) {
        delete Object.assign(obejct, { [newProps[i]]: obejct[i] })[oldProps[i]];
      }
    }
    return obejct;
  }

  removeKeys(object: { [key: string]: any }, keys: string[]) {
    for (const key of keys) [
      delete object[key]
    ]
    return object;
  }

  async setData() {
    return this.hostcfgData = await this.serviceClient.getData();
  }

  async saveLastTimestamp(timestamp?: number) {
    await this.serviceClient.saveData({ timestamp: timestamp ? timestamp : Date.now() });
  }

  async awaitArrayInstancesByItemId<K>(data: any[], url: string, dataPaths: string[][], accessKey: string, requestMethod: RequestMethod = RequestMethod.GET, body?: any, urlReplacerKeys?: string[], customHeaderKeys?: string[]): Promise<{ [key: string]: any[] }> {

    const itemsById: { [key: string]: any | any[] } = {};
    const result = await Promise.all(data.map(async (d): Promise<K> => {

      let customHeader = null;
      if (customHeaderKeys) {
        customHeader = {};
        for (const key of customHeaderKeys) {
          customHeader[key] = d[key];
        }
      }
      let _url = url;
      if (urlReplacerKeys) {
        for (const key of urlReplacerKeys) {
          _url = _url.replace(`:${key}:`, d[key]);
        }
      }
      return await this.processRequest<K>({
        url: _url,
        dataPaths: dataPaths,
        accessKeys: [d[accessKey]]
      },
        requestMethod,
        null,
        customHeader ? customHeader : null
      )
    }))

    for (const object of result) {
      for (const key in object) {
        itemsById[key] = object[key];
      }
    }
    return itemsById;
  }
  async start() {
    throw new Error("Method not implemented.");
  }

  addHealthStatus(item: any) {
    this.healthStatuses.push(item);
  }

  addConfigurationLevel(objectPropertiesLevel: ItemPropertyObject, keysToSkip?: string[], stringifyObjects: boolean = false) {
    const skipObject: { [key: string]: boolean } = {};
    if (keysToSkip) {
      for (const key of keysToSkip) {
        skipObject[key] = true;
      }
    }
    for (const key in objectPropertiesLevel) {
      this.confProps[key] = {};
      for (const property in objectPropertiesLevel[key]) {
        if (!(property in skipObject)) {
          if (typeof objectPropertiesLevel[key][property] === "object") {
            try {
              this.confProps[key][property] = JSON.stringify(objectPropertiesLevel[key][property]);
            } catch (error) {
              console.error(error);
            }
          } else {
            this.confProps[key][property] = objectPropertiesLevel[key][property]
          }
        }
      }
    }
  }

  saveConfsByHierarchy(currentConfObject: KeyTypeGeneric<any>, currentHierarchyLevel: SubsystemHierarchy) {
    if (currentHierarchyLevel.skipConf && currentHierarchyLevel.children && currentHierarchyLevel.rootItem) {
      for (const child of currentHierarchyLevel.children) {
        this.saveConfsByHierarchy(currentConfObject, child);
      }
    } else {
      if (!currentHierarchyLevel.skipConf) {
        this.addConfigurationLevel(currentConfObject[currentHierarchyLevel.access_key] as any, currentHierarchyLevel.confExclude);
      }
      if (currentHierarchyLevel.children) {
        for (const child of currentHierarchyLevel.children) {
          for (const key in currentConfObject[currentHierarchyLevel.access_key]) {
            this.saveConfsByHierarchy(currentConfObject[currentHierarchyLevel.access_key][key], child);
          }
        }
      }
    }
  }

  addArchitecture(architecture: KeyTypeGeneric<any>, hierarchy: SubsystemHierarchy, parent_ids: string[] = []) {
    const subsystem = hierarchy.subsystem;
    for (const key in architecture) {
      this.addArchitectureItem({
        item_id: architecture[key].item_id,
        label: architecture[key].label,
        object_id: this.hw_type,
        hw_type: this.hw_type,
        subsystem: subsystem,
        parents: parent_ids,
        hostcfg_id: this.taskInfo?.data?.hostcfg_id,
        wwn: architecture[key].wwn ? architecture[key].wwn : undefined,
        wwns: architecture[key].wwns && architecture[key].wwns.length ? architecture[key].wwns : undefined,
        target_wwn: architecture[key].target_wwn ? architecture[key].target_wwn : undefined,
        target_wwns: architecture[key].target_wwns && architecture[key].target_wwns.length ? architecture[key].target_wwns : undefined,
        agent_mapping: architecture[key].agent_mapping
      });
      let current_parents = parent_ids.concat(architecture[key].item_id);
      if (hierarchy.children) {
        for (const child of hierarchy.children) {
          this.addArchitecture(architecture[key][child.access_key] ? architecture[key][child.access_key] : [], child, current_parents);
        }
      }
    }
  }

  addArchitectureItem(item: Architecture) {
    this.architecture.push(item);
  }

  processMetricsServerResponse(response: RequestResponse, logString: string) {
    if (response.statusCode !== HttpStatus.OK && response.statusCode !== HttpStatus.CREATED) {
      console.log(logString + "[" + this.hostcfg_id + "]" + ": " + response.body);
    } else {
      console.log(logString + "[" + this.hostcfg_id + "]" + ": " + "success " + response.statusCode);
    }
  }

  async sendConf(soloProps?: ItemPropertyObject): Promise<HttpStatus> {
    const response = await this.serviceClient.saveConfJSON(soloProps ? soloProps : this.confProps)
    this.processMetricsServerResponse(response, "[Save CONF]")
    return response.statusCode;
  }

  async sendArchitecture(soloArch?: Architecture[]): Promise<HttpStatus> {
    const response = await this.serviceClient.saveArchitecture(soloArch ? soloArch : this.architecture)
    this.processMetricsServerResponse(response, "[Save ARCH]")
    return response.statusCode as HttpStatus;
  }

  async sendHealthStatus(soloHs?: any[]) {
    const response = await this.serviceClient.saveStatus(soloHs ? soloHs : this.healthStatuses);
    this.processMetricsServerResponse(response, "[Save HS]")
    return response.statusCode as HttpStatus;
  }

  async sendPerf(soloPerf?: PerfData): Promise<HttpStatus> {
    const response = await this.serviceClient.saveJSON2(soloPerf ? { [this.hw_type]: soloPerf } : { [this.hw_type]: this.perfData });
    this.processMetricsServerResponse(response, "[Save Perf]")
    return response.statusCode as HttpStatus;
  }

  async sendData() {
    let arch, conf, hs, perf: Promise<any>;
    if (this.architecture.length) {
      arch = await this.sendArchitecture();
    }
    if (Object.keys(this.confProps).length) {
      conf = this.sendConf();
    }
    if (this.healthStatuses.length) {
      hs = this.sendHealthStatus();
    }
    if (this.perfData) {
      perf = this.sendPerf();
    }
    await Promise.all([conf, hs, perf]);
  }

  createMd5Hash(str: string) {
    return createHash("md5").update(str).digest("hex");
  }

}

