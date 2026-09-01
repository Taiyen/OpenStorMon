import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { CustomTaskDTO } from "@xormon/common/customTask.dto";
import { CustomTask } from "@xormon/entity/customTask.entity";
import { CustomTaskMailGroupRelations } from "@xormon/entity/customTaskMailGroupRelations.entity";
import { XormonException } from "@xormon/exception/xormon.exception";
import { createWriteStream, existsSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { In, Not, Repository } from "typeorm";
import { createReadStream } from "node:fs";
import { gunzipSync } from "zlib";
import { createGunzip } from "node:zlib";

@Injectable()
export class CustomTaskService {
  constructor(
    @InjectRepository(CustomTask) private customTaskRepository: Repository<CustomTask>,
    @InjectRepository(CustomTaskMailGroupRelations) private customTaskRelationsRepository: Repository<CustomTaskMailGroupRelations>
  ) { }

  async saveFileToFiles(file: Express.Multer.File) {

    const directory = __dirname.replace("/dist/service/custom_task", "/files/custom");
    const fullPath = directory + "/" + file.originalname.replace(".gz", "");

    if (!existsSync(directory)) {

      try {
        await mkdir(directory);
      } catch (error) {
        console.error(error);
        throw new XormonException(
          error,
          HttpStatus.INTERNAL_SERVER_ERROR
        )
      }

    }
    try {

      const buffer = gunzipSync(file.buffer);
      writeFileSync(fullPath, buffer);

    } catch (error) {
      console.error(error);
      throw new XormonException(
        error,
        HttpStatus.INTERNAL_SERVER_ERROR
      )
    }

    return fullPath;

  }

  async saveCustomTask(customTaskDTO: CustomTaskDTO): Promise<CustomTask> {

    const customTask = await this.customTaskRepository.save(this.customTaskRepository.create({
      ...customTaskDTO,
      mailGroups: []
    }));

    if(typeof customTaskDTO.mailGroups === "string"){
      customTaskDTO.mailGroups = JSON.parse(customTaskDTO.mailGroups);
    }

    await this.customTaskRelationsRepository.delete({
      custom_task_id: customTask.custom_task_id,
      mail_group_id: Not(In(customTaskDTO.mailGroups))
    });

    let groups: CustomTaskMailGroupRelations[] = [];
    if(typeof customTaskDTO.mailGroups === "string"){
      for (const group of JSON.parse(customTaskDTO.mailGroups)) {
        groups.push(this.customTaskRelationsRepository.create({ custom_task_id: customTask.custom_task_id, mail_group_id: <number>group }));
      }
    }else {
      for (const group of customTaskDTO.mailGroups) {
        groups.push(this.customTaskRelationsRepository.create({ custom_task_id: customTask.custom_task_id, mail_group_id: <number>group }));
      }
    }

    const relations = await this.customTaskRelationsRepository.save(groups);

    const customTaskWithMailGroups = await this.customTaskRepository.findOne({
      where: {
        custom_task_id: customTask.custom_task_id
      },
      relations: {
        mailGroups: {
          created_by: true
        }
      }
    });

    return customTaskWithMailGroups;
  }

  async getAllCustomTasks(): Promise<CustomTask[]> {
    return await this.customTaskRepository.find({relations: {mailGroups: true}});
  }

  async deleteCustomTask(id: string){
    return await this.customTaskRepository.delete({custom_task_id: id});
  }

}