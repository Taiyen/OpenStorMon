import { Column, Entity, PrimaryColumn } from 'typeorm';

export type InterfaceDirection = 'in' | 'out';

@Entity({ name: 'netflow_agg_interfaces', schema: 'metrics', synchronize: false })
export class NetflowAggInterfaces {
  @PrimaryColumn({ type: 'timestamp with time zone' })
  time: Date;

  @PrimaryColumn({ type: 'inet' })
  exporter_ip: string;

  @PrimaryColumn({ type: 'integer' })
  if_index: number;

  @PrimaryColumn({ type: 'varchar', length: 3 })
  direction: InterfaceDirection;

  @Column({ type: 'bigint' })
  bytes: number;

  @Column({ type: 'bigint' })
  packets: number;

  @Column({ type: 'integer' })
  flows: number;
}
