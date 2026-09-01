import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, OneToOne } from 'typeorm';
import { Microservice } from './microservice.entity';
import { HostCfg } from './hostcfg.entity';

@Entity({ name: 'microservice_data', synchronize: false })
export class MicroserviceData {
  @ManyToOne(() => Microservice, (microservice) => microservice.data, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'microservice' })
  _microservice?: Microservice;

  @PrimaryColumn()
  microservice: string;

  @OneToOne(() => HostCfg, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hostcfg_id' })
  _hostcfg?: HostCfg;

  @PrimaryColumn()
  hostcfg_id: string;

  @Column({ type: 'jsonb' })
  value;
}
