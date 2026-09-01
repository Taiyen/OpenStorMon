import { JobStatus } from '../common/microserviceJob.dto';
import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Microservice } from './microservice.entity';
import { JOB_STATUS } from '@xormon/common/constants/microserviceJob.constants';

const enumsVersion = 'v' + 1;

@Entity({ name: 'microservice_job_status', synchronize: false })
export class MicroserviceJobStatus {
  @ManyToOne(() => Microservice, (microservice) => microservice.jobs_status, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'microservice' })
  _microservice?: Microservice;

  @PrimaryColumn()
  microservice: string;

  @PrimaryColumn()
  job: string;

  @PrimaryColumn()
  identification: string;

  @PrimaryColumn()
  pid: number;

  @Column({ nullable: true })
  start: number;

  @Column({ nullable: true })
  end: number;

  @Column({
    name: 'status',
    enumName: `status_${enumsVersion}`,
    type: 'enum',
    enum: JOB_STATUS,
    default: JOB_STATUS.unknown,
  })
  status: JobStatus;
}
