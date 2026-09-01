import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { TaskMonitor } from './TaskMonitor';
import { createDataSource, getDataSource } from '@xormon/config/dataSource';
import { CustomTask as CustomTaskEntity } from '@xormon/entity/customTask.entity';
import { CUSTOM_TASK_INTERVAL } from "@xormon/common/constants/customTask.constants";
import { MailGroup } from '@xormon/common/mailGroup.dto';

/**
 * Currently commented out, unused, awaiting refactoring
*/

export interface ICustomTask {
    intervalInHours: number;
    handle(dataSource: DataSource, mailGroups: MailGroup[]): Promise<boolean>;
}

function diffHours(dt2: Date, dt1: Date)
 {

  var diff =(dt2.getTime() - dt1.getTime()) / 1000;
  diff /= (60 * 60);
  return Math.abs(Math.round(diff));

 }

@Injectable()
export class CustomTask {
    constructor() { }

    //@Cron(CronExpression.EVERY_HOUR)
    async handleTask() {
        const taskMonitor = new TaskMonitor('customTask', 'Custom tasks');
        taskMonitor.start();

        try {
            await createDataSource();
            const dataSource = getDataSource();
            const customTaskRepository = dataSource.createEntityManager().getRepository(CustomTaskEntity);
            const customTasks = await customTaskRepository.find({
                relations: {
                    mailGroups: true
                }
            });

            for (const customTask of customTasks) {
                try {
                    const taskFile = require(customTask.filePath.replace(".ts", ".js"));
                    const taskClass = taskFile[Object.keys(taskFile)[0]];
                    const task: ICustomTask = new taskClass();
                    if (task.handle && typeof task.handle === 'function') {
                        const shouldRun: boolean = customTask.lastRunAt
                            ? diffHours(customTask.lastRunAt, new Date()) >= task.intervalInHours
                                                    : true;

                        if(shouldRun){
                            //console.log(customTask.createdAt);
                            task.handle(dataSource, customTask.mailGroups);
                            customTask.lastRunAt = new Date();
                            customTaskRepository.save(customTask);

                        }
                    }
                } catch (e) {
                    console.error(`[CustomReport] [${customTask.name}] error: ${e}`);
                }
            }

        } catch (e) {
            taskMonitor.log("[CustomReport Error]: " + e);
        }

        taskMonitor.end();
    }
}
