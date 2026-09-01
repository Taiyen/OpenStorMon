import { MicroserviceTaskDataDTO } from '@dto/microserviceTaskData.dto';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { Task } from '../ts-modules/MicroServiceCore/tasks/Task';
import { Client } from '../ts-modules/MicroServiceCore/factories/ClientFactory';
import { ServiceClient, DataAvailability, FileType } from '../ts-modules/ServiceClient';
import { MetricsAggregatorFactory } from './factories/MetricsAggregatorFactory';
import { MorpheusApiHandler } from './MorpheusApiHandler';
import { morpheusSchemaMapping } from './SchemaMapping';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { JOB_STATUS } from '@dto/constants/microserviceJob.constants';
import { ConnectionTester } from './helpers/ConnectionTester';
import type {
  MorpheusDataStore,
  MorpheusFetchedData,
  MorpheusInstance,
  MorpheusProps,
  MorpheusResourcePool,
  MorpheusSavedData,
  MorpheusServer,
  MorpheusVolume,
  TaskInfo,
} from './Types';
import type { ServiceClient as SC } from '../ts-modules/ServiceClient';

const INSTANCE_DETAIL_CONCURRENCY = 8;

export class FetchTask extends Task {
  private serviceClient: SC;

  constructor(data: MicroserviceTaskDataDTO, client: Client) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as unknown as MorpheusProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.error;

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true,
      taskInfo.data.debug
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo as never, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    try {
      const metricsAggregator = MetricsAggregatorFactory.createAggregator(
        taskInfo.data.hostcfg_id,
        taskInfo.data.hostalias,
        logger
      );

      const connectionTestResult = await ConnectionTester.performConnectionTests(
        this.serviceClient,
        taskInfo,
        logger
      );
      this.serviceClient.isConnected(
        connectionTestResult.connectionStatus === 'ok',
        connectionTestResult.connectionMessage
      );

      try {
        if (connectionTestResult.connectionStatus !== 'ok') {
          this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection failure');
          logger.debug('Connection test failed, skipping API data fetch', 1);
          const previousData = await this.serviceClient.getData();
          const existingSubItems = previousData?.subItems || [];
          const statusesForSubItems: Array<Record<string, unknown>> = [];
          for (const subItem of existingSubItems) {
            statusesForSubItems.push(
              {
                label: subItem.label,
                item_id: subItem.item_id,
                type: 'connection',
                status: connectionTestResult.connectionStatus,
                data: connectionTestResult.connectionMessage,
              },
              {
                label: subItem.label,
                item_id: subItem.item_id,
                type: 'data',
                status: 'unknown',
                data: 'No data available',
              }
            );
          }
          if (statusesForSubItems.length > 0) {
            await this.serviceClient.saveStatus(statusesForSubItems as never);
          }
          status = JOB_STATUS.error;
        } else {
          const apiHandler = new MorpheusApiHandler(
            taskInfo,
            this.serviceClient,
            logger,
            morpheusSchemaMapping
          );
          await apiHandler.authenticate();

          logger.debug('Fetching single endpoints (health, stats)...', 1);
          const [health, instanceStats] = await Promise.all([
            apiHandler.fetchSingle('health').catch(e => {
              logger.error(`health fetch failed: ${(e as Error).message}`);
              return null;
            }),
            apiHandler.fetchSingle('instanceStats').catch(e => {
              logger.error(`instanceStats fetch failed: ${(e as Error).message}`);
              return null;
            }),
          ]);

          logger.debug('Fetching paginated endpoints...', 1);
          const [zones, clusters, servers, instances, networks, dataStoresRaw] = await Promise.all([
            apiHandler.fetchPaginated('zones').catch(e => {
              logger.error(`zones fetch failed: ${(e as Error).message}`);
              return [];
            }),
            apiHandler.fetchPaginated('clusters').catch(e => {
              logger.error(`clusters fetch failed: ${(e as Error).message}`);
              return [];
            }),
            apiHandler.fetchPaginated('servers').catch(e => {
              logger.error(`servers fetch failed: ${(e as Error).message}`);
              return [];
            }),
            apiHandler.fetchPaginated('instances').catch(e => {
              logger.error(`instances fetch failed: ${(e as Error).message}`);
              return [];
            }),
            apiHandler.fetchPaginated('networks').catch(e => {
              logger.error(`networks fetch failed: ${(e as Error).message}`);
              return [];
            }),
            apiHandler.fetchPaginated('dataStores').catch(e => {
              logger.error(`dataStores fetch failed: ${(e as Error).message}`);
              return [];
            }),
          ]);

          const zonesData = zones as MorpheusFetchedData['zones'];
          const clustersData = clusters as MorpheusFetchedData['clusters'];
          const serversDataFromList = servers as MorpheusFetchedData['servers'];
          const instancesData = instances as MorpheusFetchedData['instances'];
          const networksData = networks as MorpheusFetchedData['networks'];
          const dataStoresData = dataStoresRaw as MorpheusDataStore[];
          const instanceDetails = await this.fetchInstanceDetails(apiHandler, instancesData, logger);
          const clusterHostIds = [
            ...new Set(
              clustersData.flatMap(cluster => (cluster.servers ?? []).map(serverRef => serverRef.id))
            ),
          ];
          const hostDetails = new Map<number, MorpheusServer>();
          await Promise.all(
            clusterHostIds.map(async hostId => {
              try {
                const host = await apiHandler.fetchSingleByParent<MorpheusServer>('serverDetail', hostId);
                if (host?.id != null) {
                  hostDetails.set(host.id, host);
                }
              } catch (e) {
                logger.error(`serverDetail fetch failed for host ${hostId}: ${(e as Error).message}`);
              }
            })
          );
          const serversById = new Map<number, MorpheusServer>();
          for (const server of serversDataFromList) {
            serversById.set(server.id, server);
          }
          for (const [hostId, hostDetailsEntry] of hostDetails.entries()) {
            const current = serversById.get(hostId) ?? { id: hostId };
            serversById.set(hostId, { ...current, ...hostDetailsEntry });
          }
          for (const cluster of clustersData) {
            for (const hostRef of cluster.servers ?? []) {
              if (!serversById.has(hostRef.id)) {
                serversById.set(hostRef.id, {
                  id: hostRef.id,
                  uuid: hostRef.uuid,
                  name: hostRef.name,
                });
              }
            }
          }
          const serversData = [...serversById.values()];
          logger.debug(
            `REST payload sizes -> zones:${zonesData.length}, clusters:${clustersData.length}, serversList:${serversDataFromList.length}, hostDetails:${hostDetails.size}, serversMerged:${serversData.length}, instances:${instancesData.length}, networks:${networksData.length}, dataStores:${dataStoresData.length}`,
            1
          );
          // Keep server topology sample short to avoid noisy logs.
          const serverSample = serversData.slice(0, 8).map(server => ({
            id: server.id,
            name: server.name || server.hostname || '',
            type: server.computeServerType?.code || '',
            parentServerId: server.parentServer?.id ?? null,
            volumesCount: server.volumes?.length ?? 0,
            interfacesCount: server.interfaces?.length ?? 0,
          }));
          logger.debug(`REST servers sample: ${JSON.stringify(serverSample)}`, 1);

          logger.debug('Fetching per-parent endpoints...', 1);
          const zoneIds = (zonesData as { id: number }[]).map(z => z.id);
          const clusterIds = (clustersData as { id: number }[]).map(c => c.id);
          const [zoneResourcePools, clusterVolumes] = await Promise.all([
            apiHandler
              .fetchPerParent<MorpheusResourcePool>('zoneResourcePools', zoneIds)
              .catch((e): Map<number, MorpheusResourcePool[]> => {
                logger.error(`zoneResourcePools fetch failed: ${(e as Error).message}`);
                return new Map();
              }),
            apiHandler
              .fetchPerParent<MorpheusVolume>('clusterVolumes', clusterIds)
              .catch((e): Map<number, MorpheusVolume[]> => {
                logger.error(`clusterVolumes fetch failed: ${(e as Error).message}`);
                return new Map();
              }),
          ]);
          const clusterVolumeSummary = [...clusterVolumes.entries()].slice(0, 12).map(([clusterId, volumes]) => ({
            clusterId,
            count: volumes.length,
            sample: volumes.slice(0, 3).map(volume => ({
              id: volume.id,
              uuid: volume.uuid || null,
              name: volume.name || '',
              refId: volume.refId ?? null,
              maxStorage: volume.maxStorage ?? null,
              usedStorage: volume.usedStorage ?? null,
            })),
          }));
          logger.debug(
            `REST clusterVolumes summary: clusters=${clusterVolumes.size}, entries=${JSON.stringify(clusterVolumeSummary)}`,
            1
          );

          const fetchedData: MorpheusFetchedData = {
            health,
            instanceStats,
            zones: zonesData,
            zoneResourcePools,
            clusters: clustersData,
            servers: serversData,
            instances: instancesData,
            instanceDetails,
            networks: networksData,
            clusterVolumes,
            dataStores: dataStoresData,
          };

          const hasAnyData =
            !!health || clustersData.length > 0 || serversData.length > 0;
          if (hasAnyData) {
            this.serviceClient.hasData(true, 'Successfully collected Morpheus data');
          } else {
            this.serviceClient.hasData(false, 'Connected to Morpheus API but no data received');
          }

          const savedData = await this.serviceClient.getData() as MorpheusSavedData | null;
          const previousCpuTimes = savedData?.cpuTimeCache ?? {};

          const architecture = metricsAggregator.generateArchitecture(fetchedData);
          const conf = metricsAggregator.generateConf(fetchedData);
          const perfResult = metricsAggregator.generatePerf(fetchedData, previousCpuTimes);
          const perf = { morpheus: perfResult.morpheus };
          const hsOutput = metricsAggregator.getHealthStatus(fetchedData);

          const archIds = new Set(architecture.map(n => n.item_id));
          for (const confId of Object.keys(conf)) {
            if (!archIds.has(confId)) {
              logger.error(`Orphaned conf item_id: ${confId} (not in architecture)`);
              delete conf[confId];
            }
          }

          const archSaveResult = await this.serviceClient.saveArchitecture(architecture);
          logger.debug(`Architecture saved: ${archSaveResult.statusCode}`, 1);
          const perfSaveResult = await this.serviceClient.saveJSON2(perf);
          logger.debug(`Performance saved: ${perfSaveResult.statusCode}`, 1);

          const subItems = architecture
            .filter(item => item.subsystem === 'device')
            .map(item => ({ item_id: item.item_id, label: item.label, subsystem: item.subsystem }));
          await this.serviceClient.saveData({ subItems, cpuTimeCache: perfResult.newCpuTimes });

          const extendedStatuses = [...hsOutput.statuses];
          hsOutput.statuses.forEach(item => {
            if (item.item_id !== taskInfo.data.hostcfg_id) {
              extendedStatuses.push(
                {
                  label: item.label,
                  item_id: item.item_id,
                  type: 'connection',
                  status: connectionTestResult.connectionStatus,
                  data: connectionTestResult.connectionMessage,
                },
                {
                  label: item.label,
                  item_id: item.item_id,
                  type: 'data',
                  status: hasAnyData ? 'ok' : 'error',
                  data: hasAnyData ? '' : 'No data from Morpheus API',
                }
              );
            }
          });
          const hsSaveResult = await this.serviceClient.saveStatus(extendedStatuses as never);
          logger.debug(`Health status saved: ${hsSaveResult.statusCode}`, 1);
          const confHSSaveResult = await this.serviceClient.saveConfJSON(hsOutput.data, FileType.HS);
          logger.debug(`HS conf saved: ${confHSSaveResult.statusCode}`, 1);
          const confSaveResult = await this.serviceClient.saveConfJSON(conf);
          logger.debug(`Configuration saved: ${confSaveResult.statusCode}`, 1);

          if (UtilityFunctions.isSuccessStatusCode(archSaveResult.statusCode)) {
            status = JOB_STATUS.successful;
          } else if (archSaveResult.statusCode === 401) {
            status = JOB_STATUS.unauthorized;
          } else {
            status = JOB_STATUS.error;
          }
          logger.debug('All operations completed successfully.', 1);
        }
      } catch (error) {
        this.serviceClient.isConnected(false, `Failed to connect to Morpheus API: ${(error as Error).message}`);
        this.serviceClient.hasData(DataAvailability.Unknown, 'No data available due to connection issues');
        logger.error(`Error processing API data: ${(error as Error).message}`);
        status = JOB_STATUS.error;
      }
    } catch (error) {
      logger.error(`Error: ${(error as Error).message}`);
      status = JOB_STATUS.error;
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }

  private async fetchInstanceDetails(
    apiHandler: MorpheusApiHandler,
    instances: MorpheusInstance[],
    logger: ServiceLogger
  ): Promise<Map<number, MorpheusInstance>> {
    const details = new Map<number, MorpheusInstance>();
    if (instances.length === 0) {
      return details;
    }
    for (let i = 0; i < instances.length; i += INSTANCE_DETAIL_CONCURRENCY) {
      const batch = instances.slice(i, i + INSTANCE_DETAIL_CONCURRENCY);
      await Promise.all(
        batch.map(async instance => {
          try {
            const detail = await apiHandler.fetchSingleByParent<MorpheusInstance>('instanceDetail', instance.id);
            if (detail?.id != null) {
              details.set(detail.id, detail);
            }
          } catch (e) {
            logger.error(`instanceDetail fetch failed for instance ${instance.id}: ${(e as Error).message}`);
          }
        })
      );
    }
    logger.debug(`Fetched instance details: ${details.size}/${instances.length}`, 1);
    return details;
  }
}
