import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToMany, OneToOne } from 'typeorm';
import { HostcfgRelation } from './hostcfgRelation.entity';
import { HwType } from './hwType.entity';
import { MicroserviceVariables } from './microserviceVariables.entity';
import { TargetDestination } from './targetDestination.entity';
import { TargetDestinationHostcfg } from './targetDestinationHostcfg.entity';
import { HostcfgStatus } from './hostcfgStatus.entity';
import { HealthStatus } from './healthStatus.entity';
import { HealthStatusMirror } from './healthStatusMirror.entity';
import { SnapshotEntity } from './snapshot.entity';
import { CustomLink } from './customLink.entity';
import { VendorModel } from './vendorModel.entity';

@Entity({ name: 'hostcfg', synchronize: false })
export class HostCfg {
  @PrimaryColumn()
  hostcfg_id: string;

  @Column()
  label: string;

  @ManyToOne(() => HwType, (hwType) => hwType.hostcfgs, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  hw_type_entity: HwType;

  @Column()
  hw_type: string;

  @Column({
    default: false
  })
  disabled: boolean;

  @Column({
    default: false
  })
  target: boolean;

  @Column({
    default: false
  })
  ignore_health_status: boolean;

  @Column({
    default: null
  })
  ignore_health_status_reason?: string;

  @Column({ type: 'jsonb' })
  data;

  @Column({ nullable: true, default: null })
  vendor_key?: string;

  @Column({ nullable: true, default: null })
  model_key?: string;

  @ManyToOne(() => VendorModel, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn([
    { name: 'vendor_key', referencedColumnName: 'vendor_key' },
    { name: 'model_key', referencedColumnName: 'model_key' },
  ])
  _vendor_model?: VendorModel;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @Column({ type: 'timestamp with time zone', nullable: true })
  data_updated_at: Date;

  @OneToMany(() => HostcfgRelation, (hostcfgRelations) => hostcfgRelations._hostcfg)
  relations?: HostcfgRelation[];

  @OneToMany(() => TargetDestinationHostcfg, (targetDestinationHostcfg) => targetDestinationHostcfg._hostcfg)
  destinations?: TargetDestinationHostcfg[];

  @OneToMany(() => MicroserviceVariables, (microserviceVariable) => microserviceVariable._hostcfg_id)
  microserviceVariables?: MicroserviceVariables[];

  @OneToOne(() => HostcfgStatus, (hostcfgStatus) => hostcfgStatus._hostcfg)
  status?: HostcfgStatus;

  @OneToMany(() => HealthStatusMirror, (mirror) => mirror.hostcfg_id)
  _health_status_mirrors?: HealthStatusMirror[];

  @OneToMany(() => SnapshotEntity, (snapshot) => snapshot._source_hostcfg)
  _snapshots?: SnapshotEntity[];

  @OneToMany(() => CustomLink, (customLink) => customLink._hostcfg)
  custom_links?: CustomLink[];
}
