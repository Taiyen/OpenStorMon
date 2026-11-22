import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OTEL_PLATFORM } from '@xormon/common/constants/otel.constants';
import { OtelPlatform } from '@xormon/common/otel.dto';
import { User } from './user.entity';
import { OtelExportSelection } from './otelExportSelection.entity';

@Entity({ name: 'otel_destinations', synchronize: false })
export class OtelDestination {
  @PrimaryGeneratedColumn('uuid')
  otel_destination_id: string;

  @Column({ default: 'unlabeled' })
  label: string;

  @Column({ type: 'text', default: OTEL_PLATFORM.collector })
  platform: OtelPlatform;

  @Column()
  endpoint: string;

  @Column({ nullable: true })
  api_token?: string;

  @Column({ type: 'jsonb', nullable: true })
  headers?: Record<string, string>;

  @Column({ default: true })
  enabled: boolean;

  @Column({ type: 'int', default: 5 })
  interval_minutes: number;

  @OneToMany(() => OtelExportSelection, (selection) => selection._destination)
  selections?: OtelExportSelection[];

  @Column({ nullable: true })
  user_id?: number;

  @ManyToOne(() => User, (user) => user.created_otel_destinations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @CreateDateColumn({ name: 'created', type: 'timestamp with time zone' })
  readonly created?: Date;

  @UpdateDateColumn({ name: 'updated', type: 'timestamp with time zone' })
  updated?: Date;
}
