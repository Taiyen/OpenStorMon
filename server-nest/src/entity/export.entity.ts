import {
  ExportConfigurationRequestDTO,
  ExportFormat,
  ExportTimeseriesRequestDTO,
  ExportType,
  Recurrence
} from '../common/exporter.dto';
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { EXPORT_FORMAT, EXPORT_TYPE } from '@xormon/common/constants/exporter.constants';
import { User } from './user.entity';
import { Class } from './class.entity';
import { HwType } from './hwType.entity';
import { CustomGroup } from './customGroup.entity';
import { ItemGroup } from './itemGroup.entity';

const exporterFormatEnumVersion = 'v' + 1;
const exporterTypeEnumVersion = 'v' + 2;

@Entity({ name: 'exports', synchronize: false })
export class Export {
  @PrimaryGeneratedColumn('uuid')
  export_id: string;

  @Column({
    default: 'unlabeled',
  })
  label: string;

  @Column({
    type: 'enum',
    enum: EXPORT_FORMAT,
    default: EXPORT_FORMAT.csv,
    enumName: `export_format_${exporterFormatEnumVersion}`,
  })
  format: ExportFormat;

  @Column({
    type: 'enum',
    enum: EXPORT_TYPE,
    default: EXPORT_TYPE.timeseries,
    enumName: `export_type_${exporterTypeEnumVersion}`,
  })
  type: ExportType;

  @ManyToOne(() => Class, (_class) => _class.exports, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column({
    nullable: true
  })
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.exports, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    nullable: true
  })
  hw_type: string;

  @Column({
    nullable: true
  })
  subsystem: string;

  @OneToOne(() => ItemGroup, (itemGroup) => itemGroup.export, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @Column({
    nullable: true
  })
  item_group_id: string;

  @ManyToOne(() => CustomGroup, (customGroup) => customGroup.exports, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_id' })
  _custom_group?: CustomGroup;

  @Column({
    nullable: true
  })
  custom_group_id: string;

  @Column({
    type: 'jsonb',
  })
  data: ExportTimeseriesRequestDTO | ExportConfigurationRequestDTO;

  @Column({
    type: 'jsonb',
    nullable: true
  })
  recurrence?: Recurrence;

  @Column({ type: 'timestamp with time zone', name: 'last_run', nullable: true })
  last_run?: string;

  @CreateDateColumn({ name: 'created' })
  readonly created?: Date;

  @Column({nullable: true})
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_exports, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;
}
