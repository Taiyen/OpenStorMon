import { Entity, ManyToOne, JoinColumn, PrimaryColumn } from 'typeorm';
import { CustomTask } from './customTask.entity';
import { MailGroup } from './mailGroup.entity';


@Entity({ name: 'custom_task_mail_group_relations', synchronize: false })
export class CustomTaskMailGroupRelations {

    @ManyToOne(() => CustomTask, (customTask) => customTask.custom_task_id, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: "custom_task_id"})
    _custom_task: CustomTask;

    @PrimaryColumn('uuid')
    custom_task_id: string;

    @ManyToOne(() => MailGroup, (mailGroup) => mailGroup.mail_group_id, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: "mail_group_id"})
    _mail_group: MailGroup

    @PrimaryColumn('int4')
    mail_group_id: number;

}
