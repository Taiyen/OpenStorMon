import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { HwType } from './hwType.entity';
import { SubsystemProperties } from '@xormon/common/elements/subsystem.elements';

@Entity({ name: 'subsystems', synchronize: false })
export class Subsystem {
  @ManyToOne(() => HwType, (hwType) => hwType.subsystems, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  hw_type_entity?: HwType;

  @PrimaryColumn()
  hw_type: string;

  @PrimaryColumn()
  subsystem: string;

  @Column({
    nullable: true,
  })
  label: string;

  @Column({
    nullable: false,
    type: 'jsonb',
    default: "'{}'::jsonb"
  })
  properties: SubsystemProperties;
}
