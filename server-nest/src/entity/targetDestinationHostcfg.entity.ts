import { Entity, Column, CreateDateColumn, ManyToOne, JoinColumn, PrimaryColumn } from 'typeorm';
import { HostCfg } from './hostcfg.entity';
import { TargetDestination } from './targetDestination.entity';

@Entity({ name: 'target_destination_hostcfgs', synchronize: false })
export class TargetDestinationHostcfg {
  @ManyToOne(() => TargetDestination, (targetDestination) => targetDestination._target_destination_hostcfgs, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_destination_id' })
  _target_destination?: TargetDestination;
  
  @PrimaryColumn()
  target_destination_id: string;

  @ManyToOne(() => HostCfg, (hostCfg) => hostCfg.destinations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hostcfg_id' })
  _hostcfg?: HostCfg;

  @PrimaryColumn()
  hostcfg_id: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;
}
