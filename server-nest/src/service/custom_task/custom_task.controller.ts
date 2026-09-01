import { Body, Controller, Delete, FileTypeValidator, Get, HttpStatus, Param, ParseFilePipe, Post, Put, Req, UploadedFile, UseInterceptors, UseGuards } from "@nestjs/common";
import { UserModifyGuard } from '@xormon/guard/userModify.guard';
import { AdminModifyGuard } from "../../guard/adminModify.guard";
import { AdminGuard } from "../../guard/admin.guard";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { BasicResponseDTO } from "@xormon/common/basicResponse.dto";
import { CustomTaskDTO, CustomTaskResponseDTO, SingleCustomTaskResponseDTO } from "@xormon/common/customTask.dto";
import { XormonException } from "@xormon/exception/xormon.exception";
import { CustomTaskService } from "./custom_task.service";
import { NotImplementedException } from "@nestjs/common/exceptions";

@ApiTags('Custom Task')
@ApiBearerAuth()
@Controller('api/custom_task')
@UseGuards(AdminGuard)
export class CustomTaskController {

    constructor(
        private readonly customTaskService: CustomTaskService
    ){};

    @Post("/v1/custom_task")
    @UseInterceptors(FileInterceptor('file'))
    @UseGuards(AdminModifyGuard)
    async uploadCustomTaskFile(
        @UploadedFile(new ParseFilePipe({
            validators: [
                new FileTypeValidator({ fileType: '.gz' }),
            ]
        })) file: Express.Multer.File,
        @Body() customTaskDTO: CustomTaskDTO
    ): Promise<SingleCustomTaskResponseDTO>{

        return new NotImplementedException();

        const fullPath = await this.customTaskService.saveFileToFiles(file);

        const customTask = await this.customTaskService.saveCustomTask({
            ...customTaskDTO,
            filePath: fullPath
        });

        return {
            statusCode: HttpStatus.CREATED,
            message: "Successfuly uploaded custom task",
            data: {
                ...customTask,
                mailGroups: customTask.mailGroups.map(mg => mg.mail_group_id),
                _mailGroups: customTask.mailGroups.map(g => {
                    return {
                        mail_group_id: g.mail_group_id,
                        label: g.label,
                        mails: g.mails,
                        user_id: g.user_id,
                        username: g.created_by.username,
                        group_id: g.group_id
                    };
                })
            }
        }
    }

    @Get("/v1/custom_task")
    async getAllCustomTasks(): Promise<CustomTaskResponseDTO>{

        return new NotImplementedException();

        try {
            const customTasks = await this.customTaskService.getAllCustomTasks();
            return {
                message: "Successfuly fetched all custom tasks",
                statusCode: HttpStatus.OK,
                data: customTasks.map(customTask => {
                    return {
                        ...customTask,
                        mailGroups: customTask.mailGroups.map(mg => mg.mail_group_id),
                        _mailGroups: customTask.mailGroups.map(g => {
                            return {
                                mail_group_id: g.mail_group_id,
                                label: g.label,
                                mails: g.mails,
                                user_id: g.user_id,
                                username: g.created_by.username,
                                group_id: g.group_id
                            };
                        })
                    }
                })
            }
        } catch (error) {
            console.error(error);
            throw new XormonException(
                "Error happened while trying to fetch custom tasks",
                HttpStatus.INTERNAL_SERVER_ERROR
            )
        }

    }

    @Put("/v1/custom_task")
    async updateCustomTask(@Body() customTaskDTO: CustomTaskDTO): Promise<SingleCustomTaskResponseDTO>{

        return new NotImplementedException();

        try {
            const customTask = await this.customTaskService.saveCustomTask(customTaskDTO);

            return {
                message: "Successfuly updated custom task with id: " + customTask.custom_task_id,
                statusCode: HttpStatus.OK,
                data: {
                    ...customTask,
                    mailGroups: customTask.mailGroups.map(mg => mg.mail_group_id),
                    _mailGroups: customTask.mailGroups.map(g => {
                        return {
                            mail_group_id: g.mail_group_id,
                            label: g.label,
                            mails: g.mails,
                            user_id: g.user_id,
                            username: g.created_by.username,
                            group_id: g.group_id
                        };
                    })
                }
            };
        } catch (error) {
            console.error(error);
            throw new XormonException(
                "Updating custom task with id: " + customTaskDTO.custom_task_id + " failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }

    }

    @Delete("/v1/custom_task/:id")
    async deleteCustomTask(@Param("id") id: string): Promise<BasicResponseDTO>{

        return new NotImplementedException();

        try {
            const deleted = await this.customTaskService.deleteCustomTask(id);
            if(!deleted.affected){
                return {
                    message: "Custom task with id: " + id + " does not exist.",
                    statusCode: HttpStatus.BAD_REQUEST
                };
            }

            return {
                message: "Successfuly deleted custom task with id: " + id,
                statusCode: HttpStatus.OK
            };
        } catch (error) {
            console.error(error);
            throw new XormonException(
                "Deleting custom task with id: " + id + " failed.",
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }

    }

}