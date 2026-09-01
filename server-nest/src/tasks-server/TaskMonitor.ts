import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { App } from "@xormon/service/configuration/App";
import { TableGenerator } from "@xormon/service/metrics/TableGenerator";
import { v5 as uuidv5 } from 'uuid';

export class TaskMonitor {

    private started: number;
    private namespace = App.DEFAULT_NAMESPACE;
    private workerStarted: boolean = false;

    constructor(
        private task: string,
        private label?: string,
        private logLabel: string = "TaskMonitor"
    ) {}

    public start(): void {
        if (!this.valid()) {
            return;
        }

        this.log("task started");
        this.started = new Date().getTime() / 1000;

        // to do - insert to db
    }

    public setTask(task: string){
        this.task = task;
    }

    public setLabel(label: string){
        this.label = label;
        this.workerStarted = true;
    }

    public getWorkerStarted(): boolean {
        return this.workerStarted;
    }

    public end(): void {
        this.workerStarted = false;
        if (!this.valid()) {
            return;
        }
        
        const seconds = (new Date().getTime() / 1000) - this.started;
        this.log(`task finished in ${Math.ceil(seconds)} sec.`)

        this.saveArchitecture().then(item => {
            this.savePerformance(item.item_id, seconds).catch(e => {
                console.error(`[${this.logLabel}] [${this.task}] save perf error: ${e}`);
            });
        }).catch(e => {
            console.error(`[${this.logLabel}] [${this.task}] save arch error: ${e}`);
        });
    }

    public log(text: string): void {
        console.log(`[${this.logLabel}] [${this.task}]: ${text}`);
    }

    private valid(): boolean {
        if (this.task === undefined) {
            return false;
        } else {
            return true;
        }
    }

    private async saveArchitecture(): Promise<ObjectItem> {
        const item:ObjectItem = {
            item_id: uuidv5(this.task, this.namespace),
            label: this.label ? this.label : this.task,
            object_id: 'xormon',
            hw_type: 'application',
            subsystem: 'task',
            updatedAt: new Date()
        }
        return await getDataSource().getRepository(ObjectItem).save(item);
    }

    private async savePerformance(itemId: string, seconds: number): Promise<void> {
        const repository = getDataSource().getRepository('metrics.metrics_application_task');
        await repository.createQueryBuilder().insert().values({
            item_id: itemId,
            time: new Date().toISOString(),
            duration: seconds
        }).orIgnore().execute();  
    }

    public static async checkInternalMonitoringTable(): Promise<void> {
        const tables = [
            'metrics_application_task',
            'metrics_database_schema',
            'metrics_database_hw_type',
            'metrics_database_subsystem',
            'metrics_database_table'
        ];
        for (const table of tables) {
            const exists = await getDataSource().query("SELECT to_regclass('metrics." + table + "')");
            if (exists[0]['to_regclass'] === null) {
                const entity = getDataSource().entityMetadatas.find(ent => ent.tableName === table);
                if (entity) {
                    await TableGenerator.createPerformanceTableFromEntity(entity);
                }
            }
        }
        
    }
}