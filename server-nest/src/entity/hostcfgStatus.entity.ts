import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { HostCfg } from './hostcfg.entity';

@Entity({ name: 'hostcfg_status', synchronize: false })
export class HostcfgStatus {
  @OneToOne(() => HostCfg, (hostCfg) => hostCfg.status, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hostcfg_id' })
  _hostcfg?: HostCfg;

  @PrimaryColumn()
  hostcfg_id: string;

  @Column({
    nullable: true
  })
  connection: boolean;

  @Column({
    nullable: true
  })
  data: boolean;

  @Column({
    nullable: true
  })
  message: string;

  @Column({ name: 'last_data', type: 'timestamp with time zone', nullable: true })
  lastData?: Date;

  @Column({name: "perf_triggered", type: "boolean", default: false})
  perfTriggered: boolean;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;
}
