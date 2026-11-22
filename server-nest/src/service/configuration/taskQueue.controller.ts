import { Body, Controller, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TaskQueue } from '@entity/taskQueue.entity';
import { TaskStatus, TaskTypes } from '@const/taskQueue.constants';
import { AggregateTask } from '@dto/aggregateTask.dto';

@ApiTags('Task Queue')
@ApiBearerAuth()
@Controller('api/task-queue')
export class TaskQueueController {
  constructor(
    @InjectRepository(TaskQueue)
    private readonly taskQueueRepository: Repository<TaskQueue>
  ) { }

  @Post()
  async addTask(@Body() body: AggregateTask) {
    const task = this.taskQueueRepository.create({
      type: TaskTypes.AGGREGATE_CUSTOM,
      payload: body,
      priority: 5,
      status: TaskStatus.PENDING
    });

    await this.taskQueueRepository.save(task);

    return {
      statusCode: HttpStatus.CREATED,
      message: `Task ${TaskTypes.AGGREGATE_CUSTOM} queued successfully`,
      data: { taskId: task.id }
    };
  }
}
