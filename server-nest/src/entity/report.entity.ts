import { Column, CreateDateColumn, Entity, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { ReportItem } from './reportItem.entity';
import { ReportFile } from './reportFile.entity';
import { MailGroup } from './mailGroup.entity';
import { RecurrenceElement } from '../common/elements/report.elements';
import { User } from './user.entity';
import { Group } from './group.entity';


@Entity({ name: 'reports', synchronize: false })
export class Report {
  @PrimaryGeneratedColumn('uuid')
  report_id: string;

  @Column({
    default: 'unlabeled',
  })
  label: string;

  @Column({
    type: 'jsonb',
    default: null,
    nullable: true
  })
  recurrence: RecurrenceElement | null;

  @Column({
    type: 'timestamp with time zone',
    default: null,
    nullable: true
  })
  last_run_at: Date | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;

  @Column({ nullable: true })
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_reports, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @Column({ default: false })
  disabled: boolean;

  @Column({ default: true })
  on_generate_create_report_file: boolean;

  @OneToMany(() => ReportItem, (report_item) => report_item.report)
  report_items?: ReportItem[];

  @OneToMany(() => ReportFile, (report_file) => report_file.report)
  report_files?: ReportFile[];

  @ManyToMany(() => MailGroup)
  @JoinTable({
    name: 'reports_mail_groups',
    joinColumn: {
      name: 'report_id',
      referencedColumnName: 'report_id',
    },
    inverseJoinColumn: {
      name: 'mail_group_id',
      referencedColumnName: 'mail_group_id',
    },
  })
  mail_groups?: MailGroup[];
  
  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._reports, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;
  
}
