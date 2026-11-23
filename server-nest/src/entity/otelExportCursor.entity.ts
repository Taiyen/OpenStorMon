import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { OtelDestination } from './otelDestination.entity';

@Entity({ name: 'otel_export_cursors', synchronize: false })
export class OtelExportCursor {
  @ManyToOne(() => OtelDestination, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'otel_destination_id' })
  _destination?: OtelDestination;

  @PrimaryColumn()
  otel_destination_id: string;

  @PrimaryColumn()
  table_name: string;

  @PrimaryColumn({ type: 'varchar', default: '' })
  hostcfg_id: string;

  @Column({ type: 'timestamp with time zone', nullable: true })
  last_time?: Date;

  @Column({ nullable: true })
  last_item_id?: string;

  @PrimaryColumn({ type: 'text', default: 'live' })
  mode: string;

  @Column({ type: 'timestamp with time zone', nullable: true })
  last_success?: Date;

  @Column({ type: 'text', nullable: true })
  last_error?: string;

  @UpdateDateColumn({ name: 'updated', type: 'timestamp with time zone' })
  updated?: Date;
}
