import { Entity, Column, PrimaryGeneratedColumn, PrimaryColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { HwType } from './hwType.entity';
import { MicroserviceData } from './microserviceData.entity';
import { MicroserviceJob } from './microserviceJobs.entity';
import { MicroserviceJobStatus } from './microserviceJobsStatus.entity';
import { NetworkType } from '@dto/networkTypes.dto';

@Entity({ name: 'microservices', synchronize: false })
export class Microservice {
  @PrimaryColumn()
  microservice: string;

  @Column()
  label: string;

  @Column()
  script: string;

  @Column()
  host: string;

  @Column()
  port: string;

  @ManyToOne(() => HwType, (hwType) => hwType.microservices, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  hw_type_entity?: HwType;

  @Column()
  hw_type: string;

  @Column({ type: 'boolean', default: false })
  onStartup: boolean;

  @Column({ type: 'boolean', default: false })
  needConf: boolean;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @OneToMany(() => MicroserviceData, (microservicesData) => microservicesData._microservice)
  data?: MicroserviceData[];

  @OneToMany(() => MicroserviceJob, (microservicesJobs) => microservicesJobs._microservice)
  jobs?: MicroserviceJob[];

  @OneToMany(() => MicroserviceJobStatus, (microservicesJobsStatus) => microservicesJobsStatus._microservice)
  jobs_status?: MicroserviceJobStatus[];

  @Column({
    type: 'enum',
    enum: NetworkType,
    default: NetworkType.TCP,
    nullable: true
  })
  network_type?: NetworkType;
}
