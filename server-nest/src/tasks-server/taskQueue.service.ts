import { BeforeApplicationShutdown, Injectable, OnApplicationBootstrap, OnModuleInit } from "@nestjs/common";
import { Cron, CronExpression, SchedulerRegistry } from "@nestjs/schedule";
import { InjectRepository } from "@nestjs/typeorm";
import { AGGREGATE_WORKER_LIMIT, TaskStatus, TaskTypes, WORKER_LIMIT, WORKER_POLL_INTERVAL } from "@const/taskQueue.constants";
import { TaskQueue } from "@entity/taskQueue.entity";
import { Not, Repository } from "typeorm";
import { HeatmapTask } from "./heatmap.task";
import { TopTask } from "./top.task";
import { CronJob, CronJobParams } from "cron";
import { CleanupTask } from "./cleanup.task";
import { AlertTask } from "./alert.task";
import { ExporterTask } from "./exporter.task";
import { ReporterTask } from "./reporter.task";
import { MonitoringTask } from "./monitoring.task";
import { AggregationTask } from "./aggregation.task";
import { LogTask } from "./log.task";
import { CustomTask } from "./custom.task";
import { PredictionTask } from "./prediction.task";
import { StuckJobTask } from "./stuckJob.task";
import { TaskWorker } from "./task-queue/TaskWorker";
import { PM, ProcessTaskMessageData } from "@xormon/service/configuration/PM";
import { CacheKeys, createGlobalTaskCache } from "./task-queue/taskServerCache";
import { HealthStatusTask } from "./healthStatus.task";
import { RemapChangedStandalonePowerAgentTask } from "./remapChangedStandalonePowerAgent.task";
import { getCurrentProcessId, getMasterProcessId } from "./task-queue/masterProcess";
import { InternalMonitoringTask } from "./internalMonitoring.task";
import { SqlCommandsTask } from "./sqlCommand.task";
import { CustomLinkSyncTask } from "./customLinkSync.task";
import { createWorkerConnection, getWorkerConnection } from "@xormon/config/dataSource";

export class TaskDefinition {
    taskType: TaskTypes;
    priority: number;
    taskName: string;
    service: any;
    typeExists?: boolean = true;
    cron?: CronJobParams["cronTime"];
    payload?: any;
    number_of_items?: number;
    monitorBlacklist?: boolean;
    taskLabel?: string;
    redundant?: boolean; // if true, allows multiple instances of this task type to be queued simultaneously
}

export type JobMapType = {
    [key in `${TaskTypes}`]?: TaskDefinition;
};

@Injectable()
export class TaskQueueService implements OnApplicationBootstrap, OnModuleInit, BeforeApplicationShutdown {

    private workers: TaskWorker[] = [];
    private workerLimit: number = WORKER_LIMIT;
    private isMaster: boolean;
    private dedicatedSqlSlaves: TaskWorker[] = [];
    private dedicatedAggregateSlaves: TaskWorker[] = [];

    private jobMap: JobMapType = {
        [TaskTypes.HEALT_STATUS]: {
            taskType: TaskTypes.HEALT_STATUS,
            priority: 16,
            typeExists: false,
            taskName: "healthStatusInsert",
            service: this.healthStatusTask,
            redundant: true
        },
        [TaskTypes.HEALT_STATUS_MIRROR]: {
            taskType: TaskTypes.HEALT_STATUS_MIRROR,
            priority: 16,
            typeExists: false,
            taskName: "mirrorMails",
            service: this.healthStatusTask,
            redundant: true
        },
        [TaskTypes.HEALTH_STATUS_SNAPSHOT]: {
            taskType: TaskTypes.HEALTH_STATUS_SNAPSHOT,
            priority: 16,
            typeExists: false,
            taskName: "snapshotMails",
            service: this.healthStatusTask,
            redundant: true
        },
        [TaskTypes.HEALT_STATUS_OS_AGENT]: {
            taskType: TaskTypes.HEALT_STATUS_OS_AGENT,
            priority: 16,
            typeExists: false,
            taskName: "checkOsAgentPerfStatus",
            service: this.healthStatusTask,
            cron: CronExpression.EVERY_30_MINUTES,
            redundant: false
        },
        [TaskTypes.PROXY_ALERTS]: {
            taskType: TaskTypes.PROXY_ALERTS,
            priority: 16,
            typeExists: false,
            taskName: "checkProxySync",
            service: this.alertTasks,
            cron: CronExpression.EVERY_30_MINUTES,
            redundant: false
        },
        [TaskTypes.SQL_COMMANDS]: {
            taskType: TaskTypes.SQL_COMMANDS,
            priority: 16,
            typeExists: true,
            taskLabel: 'SQL Commands',
            taskName: "runCommands",
            service: this.sqlCommandsTasks,
            redundant: true
        },
        [TaskTypes.HEATMAP_STOR]: {
            taskType: TaskTypes.HEATMAP_STOR,
            priority: 4,
            typeExists: true,
            cron: "1 * * * *",
            taskLabel: 'Storage heatmap reload',
            taskName: "reloadHeatmap",
            service: this.hetmapTasks,
            redundant: false
        },
        [TaskTypes.HEATMAP_SAN]: {
            taskType: TaskTypes.HEATMAP_SAN,
            priority: 4,

            typeExists: true,
            cron: "3 * * * *",
            taskLabel: 'SAN heatmap reload',
            taskName: "reloadSanHetmap",
            service: this.hetmapTasks,
            redundant: false
        },
        [TaskTypes.HEATMAP_LAN]: {
            taskType: TaskTypes.HEATMAP_LAN,
            priority: 4,

            typeExists: true,
            cron: "4 * * * *",
            taskLabel: 'LAN heatmap reload',
            taskName: "reloadLanHetmap",
            service: this.hetmapTasks,
            redundant: false
        },
        [TaskTypes.HEATMAP_VIRTUALIZATION]: {
            taskType: TaskTypes.HEATMAP_VIRTUALIZATION,
            priority: 4,

            typeExists: true,
            cron: "2 * * * *",
            taskLabel: 'Virtualization & Container & Cloud heatmap reload',
            taskName: "reloadComputedHeatmap",
            service: this.hetmapTasks,
            redundant: false
        },
        [TaskTypes.HEATMAP_CAPACITY]: {
            taskType: TaskTypes.HEATMAP_CAPACITY,
            priority: 4,

            typeExists: true,
            cron: "5 * * * *",
            taskLabel: 'Storage capacity heatmap reload',
            taskName: "reloadStorCapacityHeatmap",
            service: this.hetmapTasks,
            redundant: false
        },
        [TaskTypes.TOP]: {
            taskType: TaskTypes.TOP,
            priority: 2,
            typeExists: true,
            cron: '10 0 * * *',
            taskLabel: 'TOP reload',
            taskName: "top",
            service: this.topTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP]: {
            taskType: TaskTypes.CLEANUP,
            priority: 2,

            typeExists: true,
            cron: '52 * * * *',
            monitorBlacklist: true,
            taskName: "handleInterval",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_IR_CHILD_INDEX]: {
            taskType: TaskTypes.CLEANUP,
            priority: 66,
            typeExists: true,
            cron: '26 3 * * *',
            monitorBlacklist: false,
            taskName: "handleItemRelationsChildIndex",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_INACTIVE_ITEMS]: {
            taskType: TaskTypes.CLEANUP_INACTIVE_ITEMS,
            priority: 2,

            typeExists: true,
            cron: '30 3 * * *',
            monitorBlacklist: true,
            taskName: "handleInactiveObjectItems",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_FREQUENT_ITEMS]: {
            taskType: TaskTypes.CLEANUP_FREQUENT_ITEMS,
            priority: 3,

            typeExists: true,
            cron: '33 1 * * *',
            monitorBlacklist: true,
            taskName: "handleFrequentItems",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_DELETE_LATER]: {
            taskType: TaskTypes.CLEANUP_DELETE_LATER,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleDeleteLater",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_HEALTH_STATUS]: {
            taskType: TaskTypes.CLEANUP_HEALTH_STATUS,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanHealthStatus",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_HEALTH_STATUS_MIRROR_REL]: {
            taskType: TaskTypes.CLEANUP_HEALTH_STATUS_MIRROR_REL,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanHealthStatusMirrorRel",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_HEATMAP]: {
            taskType: TaskTypes.CLEANUP_HEATMAP,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanUpHeatmap",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_MICROSERVICE_JOBS_STATUS]: {
            taskType: TaskTypes.CLEANUP_MICROSERVICE_JOBS_STATUS,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanMicroserviceJobsStatus",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_CONFIG_TRACKER]: {
            taskType: TaskTypes.CLEANUP_CONFIG_TRACKER,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanConfingTracker",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_AIX_LOG]: {
            taskType: TaskTypes.CLEANUP_AIX_LOG,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanAixLog",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_PING_STATUS]: {
            taskType: TaskTypes.CLEANUP_PING_STATUS,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "handleCleanPingStatus",
            service: this.cleanupTasks
        },
        [TaskTypes.CLEANUP_CUSTOM_JOBS]: {
            taskType: TaskTypes.CLEANUP_CUSTOM_JOBS,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            monitorBlacklist: true,
            taskName: "cleanCustomJobs",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_ALERT_HISTORY]: {
            taskType: TaskTypes.CLEANUP_ALERT_HISTORY,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_DAY_AT_10PM,
            monitorBlacklist: true,
            taskName: "handleLessFrequentInterval",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_VACUUM]: {
            taskType: TaskTypes.CLEANUP_VACUUM,
            priority: 2,

            typeExists: true,
            cron: '22 4 * * 1',  //“At 04:22 on Monday.”
            monitorBlacklist: true,
            taskName: "handleFullVacuum",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_IPIF]: {
            taskType: TaskTypes.CLEANUP_IPIF,
            priority: 2,

            typeExists: true,
            cron: '0,30 * * * *',  //“Every 30 minutes.”
            monitorBlacklist: true,
            taskName: "cleanIpsAndInterfaces",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_ITEM_RELATIONS]: {
            taskType: TaskTypes.CLEANUP_ITEM_RELATIONS,
            priority: 2,

            typeExists: true,
            cron: '4,34 * * * *',  //“Every 30 minutes.”
            monitorBlacklist: true,
            taskName: "cleanUpItemsRelations",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_STORAGE_MAPPING]: {
            taskType: TaskTypes.CLEANUP_STORAGE_MAPPING,
            priority: 2,

            typeExists: true,
            cron: '0 3 * * *',  //“At 03:00.”
            monitorBlacklist: true,
            taskName: "cleanUpStorageMappingByAge",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_AGENT_MAPPING]: {
            taskType: TaskTypes.CLEANUP_AGENT_MAPPING,
            priority: 2,

            typeExists: true,
            cron: '0 3 * * *',  //“At 03:00.”
            monitorBlacklist: true,
            taskName: "cleanUpAgentMappingByAge",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_FILES_TOOLS]: {
            taskType: TaskTypes.CLEANUP_FILES_TOOLS,
            priority: 2,
            typeExists: true,
            cron: '0 6 * * *',  //“At 06:00.”
            monitorBlacklist: true,
            taskName: "handleDiskDeletions",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.CLEANUP_POWER_STATE]: {
            taskType: TaskTypes.CLEANUP_POWER_STATE,
            priority: 2,
            typeExists: true,
            cron: '17 */2 * * *',  //“At minute 17 every 2nd hour.”
            monitorBlacklist: true,
            taskName: "cleanPowerState",
            service: this.cleanupTasks,
            redundant: false
        },
        [TaskTypes.ALERTS]: {
            taskType: TaskTypes.ALERTS,
            priority: 16,

            typeExists: true,
            cron: CronExpression.EVERY_MINUTE,
            monitorBlacklist: true,
            taskName: "checkAlerts",
            service: this.alertTasks,
            redundant: false
        },
        [TaskTypes.HS_HISTORY_CLOSE]: {
            taskType: TaskTypes.HS_HISTORY_CLOSE,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_30_MINUTES,
            monitorBlacklist: true,
            taskName: "closeDifferingHealthStatusHistory",
            service: this.alertTasks,
            redundant: false
        },
        [TaskTypes.EXPORTER]: {
            taskType: TaskTypes.EXPORTER,
            priority: 8,

            typeExists: true,
            cron: CronExpression.EVERY_HOUR,
            monitorBlacklist: true,
            taskName: "exporter",
            service: this.exporterTasks,
            redundant: false
        },
        [TaskTypes.REPORTER]: {
            taskType: TaskTypes.REPORTER,
            priority: 8,

            typeExists: true,
            cron: CronExpression.EVERY_HOUR,
            monitorBlacklist: true,
            taskName: "reporter",
            service: this.reporterTasks,
            redundant: false
        },
        [TaskTypes.MONITORING]: {
            taskType: TaskTypes.MONITORING,
            priority: 2,

            typeExists: true,
            cron: "47 * * * *",
            taskName: "monitoring",
            service: this.monitoringTasks,
            redundant: false
        },
        [TaskTypes.MONITORING_HANDLE_CONF]: {
            taskType: TaskTypes.MONITORING_HANDLE_CONF,
            priority: 2,

            typeExists: true,
            cron: "51 */2 * * *",
            taskLabel: "DB monitoring Conf",
            taskName: "handleConf",
            service: this.monitoringTasks,
            redundant: false
        },
        [TaskTypes.MONITORING_HANDLE_PERF]: {
            taskType: TaskTypes.MONITORING_HANDLE_PERF,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_5_MINUTES,
            taskLabel: "DB monitoring Perf",
            taskName: "handlePerf",
            service: this.monitoringTasks,
            redundant: false
        },
        [TaskTypes.MONITORING_HANDLE_ADVISOR]: {
            taskType: TaskTypes.MONITORING_HANDLE_ADVISOR,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_HOUR,
            taskLabel: "DB advisor",
            taskName: "handleAdvisor",
            service: this.monitoringTasks,
            redundant: false
        },
        // [TaskTypes.AGGREGATION]: {
        //     taskType: TaskTypes.AGGREGATION,
        //     priority: 4,

        //     typeExists: true,
        //     cron: CronExpression.EVERY_HOUR,
        //     taskName: "handleInterval",
        //     service: this.aggregationTasks
        // },
        [TaskTypes.AGGREGATE_CUSTOM]: {
            taskType: TaskTypes.AGGREGATE_CUSTOM,
            priority: 4,
            typeExists: true,
            taskName: "handleCustomAggregation",
            service: this.aggregationTasks,
            redundant: true
        },
        [TaskTypes.LOGS]: {
            taskType: TaskTypes.LOGS,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_DAY_AT_10PM,
            taskName: "_trimLogs",
            service: this.logTasks,
            redundant: false
        },
        // [TaskTypes.CUSTOM_TASK]: {
        //     taskType: TaskTypes.CUSTOM_TASK,
        //     priority: 16,

        //     typeExists: true,
        //     cron: CronExpression.EVERY_HOUR,
        //     taskLabel: "Custom tasks",
        //     taskName: "handleTask",
        //     service: this.customTasks
        // },
        [TaskTypes.PREDICTION]: {
            taskType: TaskTypes.PREDICTION,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_DAY_AT_MIDNIGHT,
            taskName: "handle",
            service: this.predictionTasks,
            redundant: false
        },
        [TaskTypes.AGENT_REMAP]: {
            taskType: TaskTypes.AGENT_REMAP,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_HOUR,
            taskName: "handle",
            service: this.RemapChangedStandalonePowerAgentTasks,
            redundant: false
        },
        [TaskTypes.STUCK_JOB_DEAD]: {
            taskType: TaskTypes.STUCK_JOB_DEAD,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_30_MINUTES,
            taskName: "checkDeadTasks",
            service: this.stuckJobTasks,
            redundant: false
        },
        [TaskTypes.STUCK_JOB_NUL]: {
            taskType: TaskTypes.STUCK_JOB_NUL,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_DAY_AT_MIDNIGHT,
            taskName: "checkNullStartTasks",
            service: this.stuckJobTasks,
            redundant: false
        },
        [TaskTypes.DAEMON_KILLER]: {
            taskType: TaskTypes.DAEMON_KILLER,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_30_MINUTES,
            taskName: "killStuckDaemonProcesses",
            service: this.stuckJobTasks,
            redundant: false
        },
        [TaskTypes.COLLECT_PING_STATUS]: {
            taskType: TaskTypes.COLLECT_PING_STATUS,
            priority: 6,

            typeExists: true,
            cron: CronExpression.EVERY_MINUTE,
            taskName: "collectPingStatus",
            service: this.alertTasks,
            redundant: false
        },
        [TaskTypes.CUSTOM_LINKS_SYNC]: {
            taskType: TaskTypes.CUSTOM_LINKS_SYNC,
            priority: 2,

            typeExists: true,
            cron: CronExpression.EVERY_HOUR,
            taskLabel: 'Custom links proxy sync',
            taskName: "syncAll",
            service: this.customLinkSyncTasks,
            redundant: false
        },
        [TaskTypes.INTERNAL_MONITORING]: {
            taskType: TaskTypes.INTERNAL_MONITORING,
            priority: 4,
            cron: CronExpression.EVERY_6_HOURS,
            //taskName: "internalMonitoring",
            taskName: "getOpenFilesCount",
            service: this.internalMonitoringTask,
            redundant: false
        },
        /*[TaskTypes.OS_AGENT]: {
            taskType: TaskTypes.OS_AGENT,
            priority: 2,
            task: async () => await this.osAgentTasks.runOSAgent(),
            typeExists: true,
            cron: CronExpression.EVERY_MINUTE,
            monitorBlacklist: true
        },*/
    };

    constructor(
        @InjectRepository(TaskQueue) private taskQueueRepository: Repository<TaskQueue>,
        private schedulerRegistry: SchedulerRegistry,
        private hetmapTasks: HeatmapTask,
        private topTasks: TopTask,
        private cleanupTasks: CleanupTask,
        private alertTasks: AlertTask,
        private exporterTasks: ExporterTask,
        private reporterTasks: ReporterTask,
        private monitoringTasks: MonitoringTask,
        private aggregationTasks: AggregationTask,
        private logTasks: LogTask,
        private customTasks: CustomTask,
        private predictionTasks: PredictionTask,
        private RemapChangedStandalonePowerAgentTasks: RemapChangedStandalonePowerAgentTask,
        private stuckJobTasks: StuckJobTask,
        private healthStatusTask: HealthStatusTask,
        private internalMonitoringTask: InternalMonitoringTask,
        private sqlCommandsTasks: SqlCommandsTask,
        private customLinkSyncTasks: CustomLinkSyncTask,
    ) {
        //this.isMaster = process.env.NODE_APP_INSTANCE === "0";
        for (let i = 1; i <= this.workerLimit; i++) {
            setTimeout(() => {
                console.log("Spawning worker " + (i));
                this.workers.push(new TaskWorker(WORKER_POLL_INTERVAL, this.jobMap, i));
                if (i === 1) {
                    //cleans all tasks that were being processed when server went down
                    this.workers.at(-1).initTasks();
                }
                this.workers.at(-1).start();
            }, i * 5000);
        }
        this.dedicatedSqlSlaves = Array.from({ length: 2 }, (_, i) => {
            const worker = new TaskWorker(WORKER_POLL_INTERVAL, this.jobMap, i + 10000);
            worker.start();
            return worker;
        });
        this.dedicatedAggregateSlaves = Array.from({ length: AGGREGATE_WORKER_LIMIT }, (_, i) => {
            const worker = new TaskWorker(WORKER_POLL_INTERVAL, this.jobMap, i + 20000);
            worker.start();
            return worker;
        });
    };

    private async subscribeListener(): Promise<void> {
        const client = await createWorkerConnection();

        client.on('notification', async (msg) => {
            if (msg.channel === 'task_queue_channel') {
                try {
                    const payload = JSON.parse(msg.payload);
                    if (payload && payload.type === TaskTypes.SQL_COMMANDS) {
                        console.log('SQL_COMMANDS task received, notifying dedicated SQL worker.');
                        this.notifySQLSlaves();
                    } else if (payload && payload.type === TaskTypes.AGGREGATE_CUSTOM) {
                        console.log('AGGREGATE_CUSTOM task received, notifying dedicated aggregate workers.');
                        this.notifyAggregateSlaves();
                    } else {
                        this.notify();
                    }
                } catch (e) {
                    console.log('Received non-JSON payload:', msg.payload);
                    this.notify();
                }
            }
        });

        await client.query('LISTEN task_queue_channel');
    }

    private notify() {
        const worker = this.getIdleWorker();
        if (worker) {
            worker.notify();
        } else {
            //setTimeout(() => { this.notify(); }, 3000);
            //30 second interval will eventually pick up any missed notifications
            //worker loop will finish all jobs if there are more stacked tasks
        }
    }

    private notifySQLSlaves() {
        for (const slave of this.dedicatedSqlSlaves) {
            if (slave.getStatus() === "waiting") {
                slave.notifySqlCommands();
                break; // Notify only one idle SQL slave
            }
        }
    }

    private notifyAggregateSlaves() {
        for (const slave of this.dedicatedAggregateSlaves) {
            if (slave.getStatus() === "waiting") {
                slave.notifyAggregate();
                break;
            }
        }
    }

    private async isMasterProcess() {
        return this.isMaster = await getMasterProcessId() === getCurrentProcessId() ? true : false;
    }

    async onApplicationBootstrap() {
        await this.isMasterProcess();
        if (this.isMaster) {
            // Clear queue on startup, preserving SQL_COMMANDS tasks
            await this.clearTaskQueue();
            // Reset any SQL_COMMANDS tasks that were left in 'running' state due to application crash
            await this.resetStuckSqlCommandsTasks();

            for (const key in this.jobMap) {
                if (this.jobMap[key].cron) {
                    this.schedulerRegistry.addCronJob(key, new CronJob(this.jobMap[key].cron, async () => {
                        await this.insertTaskObject(this.jobMap[key]);
                    }, null, true));
                }
            }
        }
        await this.subscribeListener();
    }

    async onModuleInit() {
        // listen
        await this.isMasterProcess();
        if (this.isMaster) {
            PM.onAction('insert-task', (data) => {
                const parsed = data as ProcessTaskMessageData;
                const key = parsed.taskType as keyof JobMapType;
                if (this.jobMap[key]) {
                    this.insertTaskObject({ ...this.jobMap[key], payload: parsed.taskPayload, number_of_items: parsed.number_of_items });
                } else {
                    console.error(`Task ${parsed.taskType} not in jobMap.`);
                }
            });
        }
    }

    async beforeApplicationShutdown() {
        const client = await getWorkerConnection();
        await client.end();
    }

    async insertTask(taskType: TaskTypes, priority: number, payload: any, number_of_items: number | undefined = undefined, typeExists = true) {
        const job = this.jobMap[taskType];
        if (job && !job.redundant) {
            const exists = await this.taskQueueRepository.findOne({
                where: { type: taskType }
            });
            if (exists) {
                return;
            }
        }

        await this.taskQueueRepository.save({
            type: taskType,
            status: TaskStatus.PENDING,
            priority: priority,
            number_of_items: number_of_items,
            payload: payload
        });

        this.notifyIdleWorker();
    }

    async insertTaskObject(task: TaskDefinition) {
        await this.insertTask(task.taskType, task.priority, task.payload, task.number_of_items, task.typeExists);
    }


    private getIdleWorker(): TaskWorker | undefined {
        return this.workers.find((w) => w.getStatus() === "waiting");
    }

    notifyIdleWorker() {
        const worker = this.getIdleWorker();
        if (worker) {
            worker.notify();
        }
    }

    public getJob(type: TaskTypes): TaskDefinition {
        return this.jobMap[type];
    }

    /**
     * Add a task to the queue
     * @param type - Task type
     * @param payload - Task payload data
     * @param priority - Task priority (default: 5)
     * @returns Created task entity
     */
    public async addTaskToQueue(type: string, payload?: any, priority: number = 5) {
        return await this.taskQueueRepository.save({
            type: type,
            payload: payload,
            status: TaskStatus.PENDING,
            priority: priority
        });
    }

    /**
     * Delete all queued tasks except SQL_COMMANDS on startup
     */
    private async clearTaskQueue() {
        try {
            const result = await this.taskQueueRepository.delete({
                type: Not(TaskTypes.SQL_COMMANDS)
            });
            if (result.affected && result.affected > 0) {
                console.log(`Cleared ${result.affected} tasks from queue on startup`);
            }
        } catch (error) {
            console.error('Failed to clear task queue on startup:', error);
        }
    }

    /**
     * Reset SQL_COMMANDS tasks that were left in 'running' state due to application crash
     */
    private async resetStuckSqlCommandsTasks() {
        try {
            const result = await this.taskQueueRepository.update(
                {
                    type: TaskTypes.SQL_COMMANDS,
                    status: TaskStatus.RUNNING
                },
                {
                    status: TaskStatus.PENDING,
                    started_at: null
                }
            );

            if (result.affected && result.affected > 0) {
                console.log(`Reset ${result.affected} stuck SQL_COMMANDS tasks from 'running' to 'pending' status`);
            }

            this.notifySQLSlaves();
        } catch (error) {
            console.error('Failed to reset stuck SQL_COMMANDS tasks:', error);
        }
    }
}
