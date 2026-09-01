import { CoreRequestHandler, DataPropsType, KeyTypeGeneric, PerfData, SubsystemHierarchy } from "../ts-modules/MicroServiceCore/services/coreRequestHandler/CoreRequestHandler";
import { MongodbProps } from "@xormon/common/hostcfgs/mongodb.data";
import { TestManager } from "../ts-modules/TestManager";
import { STATUS } from "@const/healthStatus.constants";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

interface ConfigurationData {
  [itemId: string]: {
    [key: string]: string | number;
  };
}

//implements the DataPropsType that every ms data needs to implement
export class MongodbDataType extends MongodbProps implements DataPropsType {
  hostcfg_id: string;
  hostalias: string;
  username: string;
  password: string;
  instance: string;
  port: number;
}

export interface BaseProps {
  item_id: string;
  label: string;
}

export interface MongodbCluster extends BaseProps {
  dbs: {};
}

export class Mongodb extends CoreRequestHandler<MongodbDataType, MongodbCluster> {

  protected rootObject: KeyTypeGeneric<MongodbCluster>;
  protected perfData: PerfData = {
    cluster: {},
    db: {},
    collection: {}
  };

  protected confData: ConfigurationData = {};

  private mongodbHierarchy: SubsystemHierarchy = {
    subsystem: "cluster",
    access_key: "cluster",
    skipConf: true,
    rootItem: true,
    children: [
      {
        subsystem: "db",
        access_key: "dbs",
        confExclude: ["item_id", "label"],
        children: [
          {
            subsystem: "collection",
            access_key: "collections",
            confExclude: ["item_id", "label"],
          }
        ]
      }
    ]
  };

  async start() {
    const counterMetrics = {
      cluster: ["egress_network_in", "egress_network_out", "egress_phys_network_in", "egress_phys_network_out", "phys_network_in", "phys_network_out", "connections_per_second", "network_in", "network_out", "network_requests", "asserts_regular", "asserts_warning", "asserts_msg", "asserts_user", "asserts_rollovers", "opcounters_insert", "opcounters_query", "opcounters_update", "opcounters_delete", "opcounters_getmore", "opcounters_command", "io_read", "io_write", "io_rate", "command_rate", "operator_match_text", "operator_match_regex", "stage_search", "stage_search_beta", "stage_search_meta", "stage_search_vector"],
      db: ["total_count", "readLock_count", "writeLock_count", "queries_count", "getmore_count", "insert_count", "update_count", "remove_count", "commands_count", "total_time", "readLock_time", "writeLock_time", "queries_time", "getmore_time", "insert_time", "update_time", "remove_time", "commands_time", "io_rate", "io_read", "io_write", "transaction_total"],
      collection: ["total_count", "readLock_count", "writeLock_count", "queries_count", "getmore_count", "insert_count", "update_count", "remove_count", "commands_count", "total_time", "readLock_time", "writeLock_time", "queries_time", "getmore_time", "insert_time", "update_time", "remove_time", "commands_time", "io_rate", "io_read", "io_write", "transaction_total",]
    };

    const minMetrics = {
      cluster: ["latency_read", "latency_write", "latency_read_ops", "latency_write_ops", "latency_read_time", "latency_write_time", "command_latency"],
      db: ["total_time", "readLock_time", "writeLock_time", "queries_time", "getmore_time", "insert_time", "update_time", "remove_time", "commands_time", "latency_read", "latency_write", "transaction_latency_total", "latency_read_ops", "latency_write_ops", "transaction_latency_total_ops", "latency_read_time", "latency_write_time"],
      collection: ["scans", "total_time", "readLock_time", "writeLock_time", "queries_time", "getmore_time", "insert_time", "update_time", "remove_time", "commands_time", "latency_read", "latency_write", "transaction_latency_total", "latency_read_ops", "latency_write_ops", "transaction_latency_total_ops", "latency_read_time", "latency_write_time"],
    };

    this.confData[this.hostcfg_id] = {};

    await this.setData();
    console.log("Starting MongoDB");
    const { MongoClient, ServerApiVersion } = require('mongodb');

    const client = new MongoClient(`mongodb://${this.taskInfo.data.host}:${this.taskInfo.data.port}/?authSource=${this.taskInfo.data.instance}`, {
      auth: { username: this.taskInfo.data.username, password: this.taskInfo.data.password },
      directConnection: true,
      serverApi: {
        version: ServerApiVersion.v1,
        //strict: true,
        deprecationErrors: true,
      }
    });
    try {
      await client.connect();
      console.log("Connected to MongoDB");
      this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.OK, data: "", type: "health" });
      this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.OK, data: "", type: "connection" });
    } catch (error) {
      this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.CRITICAL, data: "", type: "health" });
      this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.CRITICAL, data: "", type: "connection" });
      this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.CRITICAL, data: "", type: "data" });
      console.log(error);
    }

    const initialTimestamp = new Date().getTime() / 1000;

    try {
      if (!this.hostcfgData) {
        this.hostcfgData = {};
      }

      if (!this.hostcfgData['counters']) {
        this.hostcfgData['counters'] = {};
      }
      for (const counterType of Object.keys(counterMetrics)) {
        if (!this.hostcfgData.counters[counterType]) {
          this.hostcfgData.counters[counterType] = {};
        }
      }
      console.dir(this.hostcfgData['counters']['db'], { depth: null });

      this.hostcfgData['counters']['timediff'] = initialTimestamp - this.hostcfgData['counters']['timestamp'];
      this.hostcfgData['counters']['timestamp'] = initialTimestamp;
    } catch (error) {
      console.log(error);
    }
    this.rootObject[this.hostcfg_id] = {
      item_id: this.hostcfg_id,
      label: this.hostalias,
      dbs: {}
    };

    try {
      console.log("Connecting to MongoDB");
      const databases = (await client.db(this.taskInfo.data.instance).command({ listDatabases: 1 })).databases.map(db => db.name);
      console.dir(databases, { depth: null });
      try {
        const clusterStats = await client.db(this.taskInfo.data.instance).command({
          serverStatus: 1, mem: 1, locks: 1, network: 2, opLatencies: 1, opCounters: 1, connections: 1, queryStats: 1, asserts: 1,
          transactions: 1, extra_info: 1, instanceInfo: 1, instanceInformation: 1, tcmalloc: 3, latencyStats: 1
        });
        if (clusterStats) {
          this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.OK, data: "", type: "data" });
        }
        this.confData[this.hostcfg_id]['uptime'] = new Intl.DateTimeFormat('sv-SE', {
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: 'numeric',
          minute: 'numeric',
        }).format(new Date().getTime() - clusterStats.uptimeMillis);

        this.confData[this.hostcfg_id]['hostname'] = clusterStats.host;
        this.confData[this.hostcfg_id]['version'] = clusterStats.version;
        this.confData[this.hostcfg_id]['ip_address'] = this.taskInfo.data.host;

        let clusterCounters: any = {
          connections_total: clusterStats.connections.current + clusterStats.connections.available,
          connections_current: clusterStats.connections.current,
          connections_per_second: clusterStats.connections.totalCreated,
          connections_active: clusterStats.connections.active,
          egress_network_in: clusterStats.network?.egress?.bytesIn,
          egress_network_out: clusterStats.network?.egress?.bytesOut,
          egress_phys_network_in: clusterStats.network?.egress?.physicalBytesIn,
          egress_phys_network_out: clusterStats.network?.egress?.physicalBytesOut,
          network_in: clusterStats.network.bytesIn,
          network_out: clusterStats.network.bytesOut,
          phys_network_in: clusterStats.network.physicalBytesIn,
          phys_network_out: clusterStats.network.physicalBytesOut,
          network_requests: clusterStats.network.numRequests,
          asserts_regular: clusterStats.asserts.regular,
          asserts_warning: clusterStats.asserts.warning,
          asserts_msg: clusterStats.asserts.msg,
          asserts_user: clusterStats.asserts.user,
          asserts_rollovers: clusterStats.asserts.rollovers,
          opcounters_insert: clusterStats.opcounters.insert,
          opcounters_query: clusterStats.opcounters.query,
          opcounters_update: clusterStats.opcounters.update,
          opcounters_delete: clusterStats.opcounters.delete,
          opcounters_getmore: clusterStats.opcounters.getmore,
          opcounters_command: clusterStats.opcounters.command,
          latency_read_time: clusterStats.opLatencies.reads.latency / 1000000,
          latency_write_time: clusterStats.opLatencies.writes.latency / 1000000,
          latency_read: clusterStats.opLatencies.reads.latency / 1000,
          latency_write: clusterStats.opLatencies.writes.latency / 1000,
          latency_read_ops: clusterStats.opLatencies.reads.ops,
          latency_write_ops: clusterStats.opLatencies.writes.ops,
          io_read: clusterStats.opLatencies.reads.ops,
          io_write: clusterStats.opLatencies.writes.ops,
          io_rate: clusterStats.opLatencies.writes.ops + clusterStats.opLatencies.reads.ops,
          command_latency: clusterStats.opLatencies.commands.latency / 1000,
          command_rate: clusterStats.opLatencies.commands.ops,
          operator_match_text: clusterStats.operatorCounters?.match?.text,
          operator_match_regex: clusterStats.operatorCounters?.match?.regex,
          stage_search: clusterStats.aggStageCounters?.search,
          stage_search_beta: clusterStats.aggStageCounters?.searchBeta,
          stage_search_meta: clusterStats.aggStageCounters?.searchMeta,
          stage_search_vector: clusterStats.aggStageCounters?.vectorSearch,
          mem_resident: clusterStats.mem.resident,
          mem_virtual: clusterStats.mem.virtual,
          current_allocated_bytes: clusterStats.tcmalloc.generic.current_allocated_bytes,
          heap_size: clusterStats.tcmalloc.generic.current_allocated_bytes,
          peak_memory_usage: clusterStats.tcmalloc.generic.current_allocated_bytes,
          central_cache_free: clusterStats.tcmalloc.tcmalloc.central_cache_free,
          cpu_free: clusterStats.tcmalloc.tcmalloc.cpu_free,
          total_bytes_held: clusterStats.tcmalloc.tcmalloc.total_bytes_held,
        };

        let clusterPerfData: any = {};

        for (const metric in clusterCounters) {
          if (counterMetrics.cluster.includes(metric)) {
            if (this.hostcfgData['counters']['timediff'] > 0 && clusterCounters[metric] >= this.hostcfgData.counters['cluster'][metric]) {
              clusterPerfData[metric] = (clusterCounters[metric] - this.hostcfgData.counters['cluster'][metric]) / this.hostcfgData.counters['timediff'];
            }
            } else if (minMetrics.cluster.includes(metric)) {
            if (this.hostcfgData['counters']['timediff'] > 0 && clusterCounters[metric] >= this.hostcfgData.counters['cluster'][metric]) {
              clusterPerfData[metric] = (clusterCounters[metric]) - this.hostcfgData.counters['cluster'][metric];
            }
            } else {
              clusterPerfData[metric] = (clusterCounters[metric]);
            }

            if (metric === 'mem_resident' || metric === 'mem_virtual') {
              clusterPerfData[metric] = clusterPerfData[metric] * 1024 * 1024;
            }
        }
        clusterPerfData["latency_read"] = clusterPerfData["latency_read"] / clusterPerfData["latency_read" + "_ops"];
        clusterPerfData["latency_write"] = clusterPerfData["latency_write"] / clusterPerfData["latency_write" + "_ops"];

        this.hostcfgData.counters['cluster'] = clusterCounters;

        this.perfData["cluster"][this.hostcfg_id] = {
          [initialTimestamp]: clusterPerfData
        };

      } catch (error) {
        this.addHealthStatus({ item_id: this.hostcfg_id, status: STATUS.CRITICAL, data: "No cluster metrics", type: "data" });
        console.log(error);
      }
      try {
        const hostInfo = await client.db(this.taskInfo.data.instance).command({
          hostInfo: 1
        });
        this.confData[this.hostcfg_id]['os'] = `${hostInfo.os.type} ${hostInfo.os.name} ${hostInfo.os.version}`;
        this.confData[this.hostcfg_id]['hostname'] = hostInfo?.system?.hostname;
        this.confData[this.hostcfg_id]['cpuAddrSize'] = hostInfo?.system?.cpuAddrSize;
        this.confData[this.hostcfg_id]['memSizeMB'] = hostInfo?.system?.memSizeMB * 1024 * 1024;
        this.confData[this.hostcfg_id]['memory'] = hostInfo?.system?.memLimitMB * 1024 * 1024;
        this.confData[this.hostcfg_id]['phys_cores'] = hostInfo?.system?.numCores;
        this.confData[this.hostcfg_id]['cores'] = hostInfo?.system?.numCoresAvailableToProcess;
        this.confData[this.hostcfg_id]['cpu_arch'] = hostInfo?.system?.cpuArch;
        this.confData[this.hostcfg_id]['numaEnabled'] = hostInfo?.system?.numaEnabled;
      } catch (error) {
        console.log(error);
      }
      this.confData[this.hostcfg_id]['device'] = JSON.stringify([{ ...this.confData[this.hostcfg_id] }]);
      let collectionCounters: any = {};

      try {
        const top = await client.db(this.taskInfo.data.instance).command({
          top: 1
        });
        for (const collection in top.totals) {
          if (collection === "note") {
            continue;
          }
          collectionCounters[collection] = {
            total_count: top.totals[collection].total.count,
            readLock_count: top.totals[collection].readLock.count,
            writeLock_count: top.totals[collection].writeLock.count,
            queries_count: top.totals[collection].queries.count,
            getmore_count: top.totals[collection].getmore.count,
            insert_count: top.totals[collection].insert.count,
            update_count: top.totals[collection].update.count,
            remove_count: top.totals[collection].remove.count,
            commands_count: top.totals[collection].commands.count,
            total_time: top.totals[collection].total.time / 1000000,
            readLock_time: top.totals[collection].readLock.time / 1000000,
            writeLock_time: top.totals[collection].writeLock.time / 1000000,
            queries_time: top.totals[collection].queries.time / 1000000,
            getmore_time: top.totals[collection].getmore.time / 1000000,
            insert_time: top.totals[collection].insert.time / 1000000,
            update_time: top.totals[collection].update.time / 1000000,
            remove_time: top.totals[collection].remove.time / 1000000,
            commands_time: top.totals[collection].commands.time / 1000000,
          };
        }
        console.log("______________________________________________________________");
      } catch (error) {
        console.log(error);
      }



      let databasePerfData: any = {};
      let databaseCounters: any = {};
      let collectionPerfData: any = {};

      for (let db of databases) {
        const dbId = this.createMd5Hash(db + this.hostcfg_id);

        databaseCounters[dbId] = {};

        this.rootObject[this.hostcfg_id].dbs[dbId] = {
          item_id: dbId,
          label: db,
          collections: {}
        };

        try {
          const databaseStats = await client.db(db).command({ dbStats: 1 });
          databasePerfData[dbId] = {
            [initialTimestamp]: {
              logical_capacity_used: databaseStats.totalSize,
              logical_capacity_data: databaseStats.dataSize,
              index_capacity_total: databaseStats.indexSize,
              index_capacity_used: databaseStats.indexSize - databaseStats.indexFreeStorageSize,
              index_capacity_free: databaseStats.indexFreeStorageSize,
              capacity_used: databaseStats.fsUsedSize,
              capacity_free: databaseStats.fsTotalSize - databaseStats.fsUsedSize,
              capacity_total: databaseStats.fsTotalSize,
            }
          };
        } catch (error) {
          console.log(error);
        }

        try {
          const collections = await client.db(db).listCollections().toArray();
          for (const collName of collections) {
            const aggregates = await client.db(db).collection(collName.name).aggregate([
              {
                $collStats: { storageStats: {}, latencyStats: {}, queryExecStats: {} },
              }, {
                $project: {
                  "ns": 1,
                  "host": 1,
                  "storageStats.size": 1,
                  "storageStats.avgObjSize": 1,
                  "storageStats.numOrphanDocs": 1,
                  "storageStats.storageSize": 1,
                  "storageStats.freeStorageSize": 1,
                  "storageStats.capped": 1,
                  "storageStats.indexBuilds": 1,
                  "storageStats.totalIndexSize": 1,
                  "storageStats.totalSize": 1,
                  "latencyStats.reads": 1,
                  "latencyStats.writes": 1,
                  "latencyStats.commands": 1,
                  "latencyStats.transactions": 1,
                  "queryExecStats.collectionScans": 1,
                }
              }
            ]).toArray();

            for (const aggregate of aggregates) {
              //console.log(aggregate.ns);
              const collectionId = this.createMd5Hash(this.hostcfg_id + dbId + aggregate.ns);
              collectionPerfData[collectionId] = {
                [initialTimestamp]: {}
              };
              this.rootObject[this.hostcfg_id].dbs[dbId].collections[collectionId] = {
                item_id: collectionId,
                label: aggregate.ns,
              };

              collectionCounters[aggregate.ns]["latency_read_time"] = aggregate.latencyStats.reads.latency / 1000000;
              collectionCounters[aggregate.ns]["latency_write_time"] = aggregate.latencyStats.writes.latency / 1000000;
              collectionCounters[aggregate.ns]["latency_read"] = aggregate.latencyStats.reads.latency / 1000;
              collectionCounters[aggregate.ns]["latency_write"] = aggregate.latencyStats.writes.latency / 1000;
              collectionCounters[aggregate.ns]["latency_read_ops"] = aggregate.latencyStats.reads.ops;
              collectionCounters[aggregate.ns]["latency_write_ops"] = aggregate.latencyStats.writes.ops;
              collectionCounters[aggregate.ns]["io_write"] = aggregate.latencyStats.writes.ops;
              collectionCounters[aggregate.ns]["io_read"] = aggregate.latencyStats.reads.ops;
              collectionCounters[aggregate.ns]["io_rate"] = aggregate.latencyStats.writes.ops + aggregate.latencyStats.reads.ops;
              collectionCounters[aggregate.ns]["transaction_latency_total"] = aggregate?.transactions?.latency / 1000;
              collectionCounters[aggregate.ns]["transaction_total"] = aggregate?.transactions?.ops;
              collectionCounters[aggregate.ns]["transaction_total_ops"] = aggregate?.transactions?.ops;
              collectionCounters[aggregate.ns]["avg_obj_size"] = aggregate?.storageStats?.avgObjSize;
              collectionCounters[aggregate.ns]["orphan_docs"] = aggregate?.storageStats?.numOrphanDocs;
              collectionCounters[aggregate.ns]["storage_capacity_total"] = aggregate?.storageStats?.storageSize;
              collectionCounters[aggregate.ns]["storage_capacity_used"] = aggregate?.storageStats?.storageSize;
              collectionCounters[aggregate.ns]["storage_capacity_free"] = aggregate?.storageStats?.freeStorageSize;
              collectionCounters[aggregate.ns]["index_capacity_used"] = aggregate?.storageStats?.totalIndexSize;
              collectionCounters[aggregate.ns]["logical_capacity_data"] = aggregate?.storageStats?.size;
              collectionCounters[aggregate.ns]["logical_capacity_total"] = aggregate?.storageStats?.totalSize;
              collectionCounters[aggregate.ns]["logical_capacity_free"] = aggregate?.storageStats?.totalSize;
              collectionCounters[aggregate.ns]["scans"] = aggregate?.queryExecStats?.collectionScans.total;
              //"size","avg_obj_size","orphan_docs","storage_size","storage_size_free","index_size_total","size_total"
              if (this.hostcfgData.counters['collection'][aggregate.ns]) {
                for (const metric in collectionCounters[aggregate.ns]) {
                  if (counterMetrics.collection.includes(metric)) {
                    if (this.hostcfgData['counters']['timediff'] > 0 && databaseCounters[dbId][metric] >= this.hostcfgData.counters['db'][dbId][metric]) {
                      collectionPerfData[collectionId][initialTimestamp][metric] = (collectionCounters[aggregate.ns][metric] - this.hostcfgData.counters['collection'][aggregate.ns][metric]) / this.hostcfgData.counters['timediff'];
                    }
                  } else if (minMetrics.collection.includes(metric)) {
                    if (this.hostcfgData['counters']['timediff'] > 0 && databaseCounters[dbId][metric] >= this.hostcfgData.counters['db'][dbId][metric]) {
                      collectionPerfData[collectionId][initialTimestamp][metric] = (collectionCounters[aggregate.ns][metric]) - this.hostcfgData.counters['collection'][aggregate.ns][metric];
                    }
                  } else {
                    collectionPerfData[collectionId][initialTimestamp][metric] = (collectionCounters[aggregate.ns][metric]);
                  }


                  if (!databaseCounters[dbId][metric]) {
                    databaseCounters[dbId][metric] = collectionCounters[aggregate.ns][metric];
                  } else {
                    databaseCounters[dbId][metric] = databaseCounters[dbId][metric] + collectionCounters[aggregate.ns][metric];
                  }
                }
                collectionPerfData[collectionId][initialTimestamp]["latency_read"] = collectionPerfData[collectionId][initialTimestamp]["latency_read"] / collectionPerfData[collectionId][initialTimestamp]["latency_read" + "_ops"];
                collectionPerfData[collectionId][initialTimestamp]["latency_write"] = collectionPerfData[collectionId][initialTimestamp]["latency_write"] / collectionPerfData[collectionId][initialTimestamp]["latency_write" + "_ops"];
              }

              this.hostcfgData.counters['collection'][aggregate.ns] = collectionCounters[aggregate.ns];

            }
          }
          if (this.hostcfgData.counters['db'][dbId]) {
            for (const dbId in databaseCounters) {
              for (const metric in databaseCounters[dbId]) {
                //if (!this.hostcfgData.counters['db'][dbId][metric]) {
                //  this.hostcfgData.counters['db'][dbId][metric] = databaseCounters[dbId][metric];
                //}
                //const delim = skipTime.includes(metric) ? 1 :this.hostcfgData.counters['timediff'];
                if (counterMetrics.db.includes(metric)) {
                  if (this.hostcfgData['counters']['timediff'] > 0 && databaseCounters[dbId][metric] >= this.hostcfgData.counters['db'][dbId][metric]) {
                    databasePerfData[dbId][initialTimestamp][metric] = (databaseCounters[dbId][metric] - this.hostcfgData.counters['db'][dbId][metric]) / this.hostcfgData.counters['timediff'];
                  }
                } else if (minMetrics.db.includes(metric)) {
                  if (this.hostcfgData['counters']['timediff'] > 0 && databaseCounters[dbId][metric] >= this.hostcfgData.counters['db'][dbId][metric]) {
                    databasePerfData[dbId][initialTimestamp][metric] = (databaseCounters[dbId][metric]) - this.hostcfgData.counters['db'][dbId][metric];
                  }
                } else {
                  databasePerfData[dbId][initialTimestamp][metric] = (databaseCounters[dbId][metric]);// - this.hostcfgData.counters['db'][dbId][metric]) / this.hostcfgData.counters['timediff'];
                }


              }
              databasePerfData[dbId][initialTimestamp]["latency_read"] = databasePerfData[dbId][initialTimestamp]["latency_read"] / databasePerfData[dbId][initialTimestamp]["latency_read" + "_ops"];
              databasePerfData[dbId][initialTimestamp]["latency_write"] = databasePerfData[dbId][initialTimestamp]["latency_write"] / databasePerfData[dbId][initialTimestamp]["latency_write" + "_ops"];
              //}
            }
          } else {
            this.hostcfgData.counters['db'][dbId] = databaseCounters[dbId];
          }
        } catch (error) {
          console.log(error);
        }

      }
      this.hostcfgData.counters['db'] = databaseCounters;
      this.serviceClient.saveData(this.hostcfgData);
      this.perfData['db'] = databasePerfData;
      this.perfData['collection'] = collectionPerfData;
      this.addArchitecture(this.rootObject, this.mongodbHierarchy);

      //console.dir(this.rootObject, { depth: null });
      console.dir(this.perfData, { depth: null });
      this.sendData();
      const confSaveResult = await this.serviceClient.saveConfJSON(this.confData);
    } catch (error) {
      console.log(error);
    }
    finally {
      console.log("Closing MongoDB");
      await client.close();
      this.sendHealthStatus();
    }
    //await this.run();
    console.log("Ended MongoDB");

  }

  async test(testManager: TestManager): Promise<boolean> {
    const { MongoClient, ServerApiVersion } = require('mongodb');

    // Test TCP
    const tcpResult = await this.serviceClient.connTestTCP(this.taskInfo.data.host, +this.taskInfo.data.port);

    // Add TCP test results to the TestManager
    testManager.addSection(
      "TCP host network connection",
      UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode),
      UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode)
        ? `TCP connection to ${this.taskInfo.data.host} is Ok`
        : `TCP connection to ${this.taskInfo.data.host} failed. Error: ${tcpResult.error || tcpResult.message || "Unknown error"}`
    );

    const client = new MongoClient(`mongodb://${this.taskInfo.data.host}:${this.taskInfo.data.port}/?authSource=${this.taskInfo.data.instance}`, {
      auth: { username: this.taskInfo.data.username, password: this.taskInfo.data.password },
      directConnection: true,
      serverApi: {
        version: ServerApiVersion.v1,
        //strict: true,
        deprecationErrors: true,
      }
    });
    try {
      await client.connect();
      testManager.addSection("Connection", true, "Connection test successful.");
      return true;
    } catch (error) {
      testManager.addSection("Connection", false, "Connection test failed." + error);
      return false;
    }
  }
}

