import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Microservice } from './microservice.entity';

@Entity({ name: 'microservice_jobs', synchronize: false })
export class MicroserviceJob {
  @ManyToOne(() => Microservice, (microservice) => microservice.jobs, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'microservice' })
  _microservice?: Microservice;

  @PrimaryColumn()
  microservice: string;

  @PrimaryColumn()
  job: string;

  @Column()
  interval: number;

  @Column({
    default: 20
  })
  timeout: number;

  @Column({
    default: 3
  })
  concurrence: number;
}
