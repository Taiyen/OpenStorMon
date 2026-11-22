import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { OTEL_GRANULARITY } from '@xormon/common/constants/otel.constants';
import { OtelGranularity } from '@xormon/common/otel.dto';
import { Class } from './class.entity';
import { CustomGroup } from './customGroup.entity';
import { HwType } from './hwType.entity';
import { ItemGroup } from './itemGroup.entity';
import { OtelDestination } from './otelDestination.entity';

@Entity({ name: 'otel_export_selections', synchronize: false })
export class OtelExportSelection {
  @PrimaryGeneratedColumn('uuid')
  otel_selection_id: string;

  @ManyToOne(() => OtelDestination, (destination) => destination.selections, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'otel_destination_id' })
  _destination?: OtelDestination;

  @Column()
  otel_destination_id: string;

  @ManyToOne(() => Class, (_class) => _class.otel_selections, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column()
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.otel_selections, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({ nullable: true })
  hw_type?: string;

  @Column()
  subsystem: string;

  @Column({ type: 'text', default: OTEL_GRANULARITY['5m'] })
  granularity: OtelGranularity;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  metrics: string[];

  @Column({ type: 'text', array: true, nullable: true })
  configuration?: string[];

  @Column({ default: true })
  enabled: boolean;

  @OneToMany(() => ItemGroup, (itemGroup) => itemGroup._otel_selection)
  groups?: ItemGroup[];

  @ManyToOne(() => CustomGroup, (customGroup) => customGroup.otel_selections, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_id' })
  _custom_group?: CustomGroup;

  @Column({ nullable: true })
  custom_group_id?: string;

  @UpdateDateColumn({ name: 'updated', type: 'timestamp with time zone' })
  updated?: Date;
}
