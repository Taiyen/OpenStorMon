import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Report } from './report.entity';


@Entity({ name: 'report_files', synchronize: false })
export class ReportFile {
  @PrimaryGeneratedColumn('uuid')
  report_file_id: string;

  @ManyToOne(() => Report, (report) => report.report_files, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'report_id' })
  report?: Report;

  @Column()
  report_id: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @Column({ nullable: true })
  file_name: string;

  @Column({ nullable: true })
  relative_path: string;
}
