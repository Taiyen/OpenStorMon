import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { CreateMailGroupDTO, MailGroup as MailGroupDTO } from "@xormon/common/mailGroup.dto";
import { MailGroup } from '@xormon/entity/mailGroup.entity';
import { In, IsNull, Repository } from "typeorm";

@Injectable()
export class MailGroupService {
    constructor(
        @InjectRepository(MailGroup) private mailGroupsRepository: Repository<MailGroup>,
    ) { }

    async getMailGroups(userId: number, groupIds: number[]): Promise<MailGroup[]> {
        return this.mailGroupsRepository.find({
            relations: {
                created_by: true
            },
            where: [{
                user_id: userId,
                group_id: IsNull()
            }, {
                group_id: In(groupIds)
            }],
            order: { label: 'ASC' }
        });
    }

    async getMailGroupById(mail_group_id: number): Promise<MailGroup> {
        return this.mailGroupsRepository.findOne({
            where: {
                mail_group_id: mail_group_id
            }
        });
    }

    async saveMailGroup(mail: CreateMailGroupDTO, userId?: number): Promise<MailGroup> {
        return this.mailGroupsRepository.save({ label: mail.label, mails: mail.mails, user_id: userId ? userId : null, send_ok: mail.send_ok, group_id: mail.group_id ? mail.group_id : null, include_tags: mail.include_tags, send_per_item: mail.send_per_item });
    }

    async deleteMailGroup(mail_group_id: number): Promise<boolean> {
        const deleted = await this.mailGroupsRepository.delete({ mail_group_id: mail_group_id });
        return deleted.affected === 1 ? true : false;
    }

    async updateMailGroup(mail_group_id: number, mail: MailGroupDTO): Promise<boolean> {
        const update = await this.mailGroupsRepository
            .createQueryBuilder()
            .update(MailGroup)
            .set({ label: mail.label, mails: mail.mails, group_id: mail.group_id ? mail.group_id : null, send_ok: mail.send_ok, include_tags: mail.include_tags, send_per_item: mail.send_per_item, user_id: mail.user_id })
            .where('mail_group_id = :id', { id: mail_group_id })
            .execute();
        return update.affected === 1 ? true : false;
    }

    async checkMailGroupOwner(mail_group_id: number, userId: number, groupIds: number[]) {
        return this.mailGroupsRepository.findOneBy([{ mail_group_id: mail_group_id, user_id: userId, group_id: IsNull() }, { mail_group_id: mail_group_id, group_id: In(groupIds) }]) !== null;
    }

}