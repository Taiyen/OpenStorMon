import { getDataSource } from "@xormon/config/dataSource";
import { JobMapType, TaskQueueService } from "../taskQueue.service";
import { TaskMonitor } from "../TaskMonitor";
import { getCurrentProcessId } from "./masterProcess";
import { TaskTypes } from "@const/taskQueue.constants";
import { TaskQueue } from "@entity/taskQueue.entity";

type WorkerStatus = "running" | "waiting" | "stopped" | "errored";

// Task types that should not be deleted on failure but reset to pending for retry
const CRITICAL_TASK_TYPES = [TaskTypes.SQL_COMMANDS];

export class TaskWorker {

    private interval: NodeJS.Timeout | undefined;
    private status: WorkerStatus = "stopped"
    private taskMonitor: TaskMonitor;
    constructor(
        private pollIntervalInMs: number,
        private jobMap: JobMapType,
        private workerId: number
    ) {
        this.taskMonitor = new TaskMonitor("Worker", "Label", "WorkerMonitor[" + this.workerId + "]" + "[" + getCurrentProcessId() + "]");
    };

    public initTasks() {
        this.pollForTasks();
    }

    async pollSqlCommandsTask() {
        this.status = "running";
        try {
            const queryRunner = getDataSource().createQueryRunner();
            await queryRunner.connect();
            await queryRunner.startTransaction();
            let queryResult: any;
            let type = "unknown";
            let pollAnother = false;

            try {
                // Try to atomically claim a SQL_COMMANDS task
                queryResult = await queryRunner.query(`
                    UPDATE queue.task_queue
                    SET status = 'running', started_at = NOW()
                    WHERE id = (
                        SELECT id FROM queue.task_queue
                        WHERE type = 'sql_commands' AND status = 'pending'
                        ORDER BY priority DESC, created_at ASC
                        FOR UPDATE SKIP LOCKED LIMIT 1
                    )
                    RETURNING id, type, payload, status, number_of_items, priority`
                );

                try {
                    if (queryResult && queryResult.length > 0) {
                        // Normalize query result access - handle both flat and nested array structures
                        const taskData = Array.isArray(queryResult[0]) ? queryResult[0][0] : queryResult[0];
                        if (taskData && "type" in taskData) {
                            const task: TaskQueue = taskData as TaskQueue;
                            type = task.type;
                            const job = this.jobMap[task["type"] as TaskTypes];
                            this.taskMonitor.setTask(job.taskType);
                            if (job) {
                                if (job.taskLabel) {
                                    this.taskMonitor.setLabel(job.taskLabel);
                                    this.taskMonitor.setTask(job.taskType);
                                    this.taskMonitor.start();
                                }

                                let taskExecutionSuccess = false;

                                try {
                                    await job.service[job.taskName](task.payload ? task.payload : undefined);
                                    taskExecutionSuccess = true;
                                    pollAnother = true;
                                } catch (error) {
                                    console.error(error);
                                    taskExecutionSuccess = false;
                                }


                                // Handle SQL_COMMANDS task completion/failure
                                if (taskExecutionSuccess) {
                                    // Task succeeded, delete it from the queue
                                    await queryRunner.query(`
                                                DELETE FROM queue.task_queue
                                                WHERE id = $1`, [task.id]
                                    );
                                } else {
                                    // Task failed, reset status to pending for retry
                                    await queryRunner.query(`
                                                UPDATE queue.task_queue
                                                SET status = 'pending', started_at = NULL
                                                WHERE id = $1`, [task.id]
                                    );
                                }

                            } else {
                                throw new Error("No job with type " + task["type"] + " exists in TaskQueueService job map")
                            }
                        }
                    }
                }
                catch (error) {
                    console.error(error);
                    console.error("Failed at performing task [" + type + "]")
                }
                await queryRunner.commitTransaction();
            } catch (error) {
                console.error(error);
                if (error.message && error.message.includes("FK_99e3a748292ea5203b62e0b69b6")) {
                    console.error(error.detail); // item_id relation
                }
                try {
                    const task = queryResult[0];
                    await queryRunner.query(`
                                UPDATE queue.task_queue
                                SET status = 'pending', started_at = NULL
                                WHERE id = $1`, [task.id]
                    );
                } catch (updateError) {
                    console.error("Failed to reset SQL_COMMANDS task status during rollback:", updateError);
                }
                await queryRunner.rollbackTransaction();
                //add errored state handling for, not sure what this comment was for
            } finally {
                if (this.taskMonitor.getWorkerStarted()) {
                    this.taskMonitor.end();
                }
                await queryRunner.release();
                if (pollAnother) {
                    //poll again immediately if a job was done
                    await this.pollSqlCommandsTask();
                }
                this.start();
            }
        } catch (error) {
            console.error("Error in TaskWorker pollForTasks: ", error);
            this.start();
        }
    }

    async pollAggregateTask() {
        this.status = "running";
        let claimed = false;
        try {
            const queryRunner = getDataSource().createQueryRunner();
            await queryRunner.connect();
            await queryRunner.startTransaction();
            let type = "unknown";

            try {
                const result = await queryRunner.query(`
                    DELETE FROM queue.task_queue
                    USING (
                        SELECT id FROM queue.task_queue
                        WHERE type = 'aggregate_custom' AND status = 'pending'
                        ORDER BY priority DESC, created_at ASC
                        LIMIT 500
                        FOR UPDATE SKIP LOCKED
                    ) AS locked_rows
                    WHERE queue.task_queue.id = locked_rows.id
                    RETURNING queue.task_queue.id, type, payload, status, number_of_items, priority;
                `);

                // Normalize result access - handle both flat and nested array structures
                const rows = (result && result.length > 0 && Array.isArray(result[0])) ? result[0] : result;
                if (rows && rows.length > 0) {
                    claimed = true;
                    type = TaskTypes.AGGREGATE_CUSTOM;
                    const job = this.jobMap[TaskTypes.AGGREGATE_CUSTOM];
                    if (job) {
                        if (job.taskLabel) {
                            this.taskMonitor.setLabel(job.taskLabel);
                            this.taskMonitor.setTask(job.taskType);
                            this.taskMonitor.start();
                        }
                        const payloads = rows.map((r: TaskQueue) => r.payload);
                        try {
                            await job.service[job.taskName](payloads);
                        } catch (error) {
                            console.error(error);
                        }
                    } else {
                        throw new Error("No job with type " + TaskTypes.AGGREGATE_CUSTOM + " exists in TaskQueueService job map");
                    }
                }
                await queryRunner.commitTransaction();
            } catch (error) {
                console.error(error);
                console.error("Failed at performing task [" + type + "]");
                await queryRunner.rollbackTransaction();
            } finally {
                if (this.taskMonitor.getWorkerStarted()) {
                    this.taskMonitor.end();
                }
                await queryRunner.release();
                if (claimed) {
                    // keep draining while there are pending aggregate tasks
                    await this.pollAggregateTask();
                }
                this.start();
            }
        } catch (error) {
            console.error("Error in TaskWorker pollAggregateTask: ", error);
            this.start();
        }
    }

    private async pollForTasks() {
        this.clear();
        let jobDone = false;
        if (this.status === "waiting") {
            this.status = "running";
            try {
                const queryRunner = getDataSource().createQueryRunner();
                await queryRunner.connect();
                await queryRunner.startTransaction();
                let type = "unknown";
                let queryResult: any;

                try {
                    queryResult = await queryRunner.query(`
                            DELETE FROM queue.task_queue
                            WHERE id = (
                                SELECT id FROM queue.task_queue
                                WHERE type NOT IN ('sql_commands', 'aggregate_custom')
                                AND status = 'pending'
                                ORDER BY priority DESC FOR UPDATE SKIP LOCKED LIMIT 1
                            )
                            RETURNING id, type, payload, status, number_of_items, priority`
                    );

                    try {
                        if (queryResult && queryResult.length > 0) {
                            // Normalize query result access - handle both flat and nested array structures
                            const taskData = Array.isArray(queryResult[0]) ? queryResult[0][0] : queryResult[0];
                            if (taskData && "type" in taskData) {
                                jobDone = true;
                                const task: TaskQueue = taskData as TaskQueue;
                                type = task.type;
                                const job = this.jobMap[task["type"] as TaskTypes];
                                this.taskMonitor.setTask(job.taskType);
                                if (job) {
                                    if (job.taskLabel) {
                                        this.taskMonitor.setLabel(job.taskLabel);
                                        this.taskMonitor.setTask(job.taskType);
                                        this.taskMonitor.start();
                                    }

                                    if (job.taskType === TaskTypes.HEALT_STATUS_MIRROR || job.taskType === TaskTypes.HEALT_STATUS || job.taskType === TaskTypes.HEALTH_STATUS_SNAPSHOT) {
                                        const otherTasks = await queryRunner.query(`
                                        DELETE FROM queue.task_queue
                                        USING (
                                            SELECT id FROM queue.task_queue
                                            WHERE type = '${job.taskType}'
                                            ORDER BY priority DESC
                                            LIMIT 500
                                            FOR UPDATE SKIP LOCKED
                                        ) AS locked_rows
                                        WHERE queue.task_queue.id = locked_rows.id
                                        RETURNING queue.task_queue.id, type, payload, status, number_of_items, priority;
                                    `);
                                        const fullPayload = Array.isArray(task.payload) ? task.payload : [task.payload];
                                        if (otherTasks && otherTasks[0].length) {
                                            for (let i = 0; i < otherTasks[0].length; i++) {
                                                const task = otherTasks[0][i] as TaskQueue;
                                                fullPayload.push(task.payload);
                                            }
                                        }
                                        try {
                                            await job.service[job.taskName](fullPayload);
                                        } catch (error) {
                                            console.error(error);
                                        }
                                    }
                                    else {
                                        try {
                                            await job.service[job.taskName](task.payload ? task.payload : undefined);
                                        } catch (error) {
                                            console.error(error);
                                        }
                                    }

                                } else {
                                    throw new Error("No job with type " + task["type"] + " exists in TaskQueueService job map")
                                }
                            }
                        }
                    }
                    catch (error) {
                        console.error(error);
                        console.error("Failed at performing task [" + type + "]")
                    }
                    await queryRunner.commitTransaction();
                } catch (error) {
                    console.error(error);
                    if (error.message && error.message.includes("FK_99e3a748292ea5203b62e0b69b6")) {
                        console.error(error.detail); // item_id relation
                    }

                    await queryRunner.rollbackTransaction();
                    //add errored state handling for, not sure what this comment was for
                } finally {
                    if (this.taskMonitor.getWorkerStarted()) {
                        this.taskMonitor.end();
                    }
                    await queryRunner.release();
                    this.start();
                    if (jobDone) {
                        //poll again immediately if a job was done
                        await this.pollForTasks();
                    }
                }
            } catch (error) {
                console.error("Error in TaskWorker pollForTasks: ", error);
                this.start();
            }
        } else {
            if (this.interval) {
                this.clear();
            }
            return
        }
    }

    start() {
        if (this.status !== "waiting") {
            this.status = "waiting";
            //this.interval = setInterval(() => { this.pollForTasks() }, this.pollIntervalInMs)
        }
    }

    stop() {
        this.clear();
        this.status = "stopped";
    }

    setPollInterval(interval: number) {
        this.pollIntervalInMs = interval;
    }

    getStatus(): WorkerStatus {
        return this.status;
    }


    notify() {
        this.pollForTasks();
    }

    notifySqlCommands() {
        this.pollSqlCommandsTask();
    }

    notifyAggregate() {
        this.pollAggregateTask();
    }

    private clear() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = undefined;
        }
    }
}