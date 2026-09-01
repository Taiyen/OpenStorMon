import { Entity, Column, CreateDateColumn, PrimaryGeneratedColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { HostCfg } from './hostcfg.entity';
import { TargetDestinationHostcfg } from './targetDestinationHostcfg.entity';

@Entity({ name: 'target_destinations', synchronize: false })
export class TargetDestination {
  @PrimaryGeneratedColumn('uuid')
  target_destination_id: string;

  @Column()
  destination: string;

  @Column()
  url: string;

  @Column()
  port: number; // metrics-server port

  @Column()
  token: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @OneToMany(() => TargetDestinationHostcfg, (targetDestinationHostcfg) => targetDestinationHostcfg._target_destination)
  _target_destination_hostcfgs?: TargetDestinationHostcfg[];
}
