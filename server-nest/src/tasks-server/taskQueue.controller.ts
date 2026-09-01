import { Body, Controller, HttpStatus, Post, ForbiddenException, BadRequestException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TaskQueueService } from './taskQueue.service';
import { AddTaskDto } from './dto/addTask.dto';
import { isValidSqlCommand } from './constants/sqlTemplates.constants';

@ApiTags('Task Queue')
@ApiBearerAuth()
@Controller('api/task-queue')
export class TaskQueueController {
  constructor(private readonly taskQueueService: TaskQueueService) { }

  @Post()
  async addTask(@Body() body: AddTaskDto) {
    // Validate task type
    const allowedTypes = ['sql_commands'];
    if (!allowedTypes.includes(body.type)) {
      throw new ForbiddenException(`Task type '${body.type}' is not allowed. Allowed types: ${allowedTypes.join(', ')}`);
    }

    // Validate SQL commands
    if (body.type === 'sql_commands') {
      this.validateSqlCommands(body.payload?.sqlCommands);
    }

    const task = await this.taskQueueService.addTaskToQueue(
      body.type,
      body.payload,
      body.priority || 5
    );

    return {
      statusCode: HttpStatus.CREATED,
      message: `Task ${body.type} queued successfully`,
      data: { taskId: task.id }
    };
  }

  /**
   * Validate SQL commands against allowed patterns
   */
  private validateSqlCommands(sqlCommands: string[] | undefined) {
    if (!sqlCommands || !Array.isArray(sqlCommands) || sqlCommands.length === 0) {
      throw new BadRequestException('SQL commands are required for sql_commands task type');
    }

    for (const sql of sqlCommands) {
      if (!isValidSqlCommand(sql)) {
        throw new ForbiddenException(`SQL command not allowed: ${sql}`);
      }
    }
  }
}

