import { Column, Entity, PrimaryColumn } from 'typeorm';

export type TalkerRole = 'src' | 'dst';

@Entity({ name: 'netflow_agg_talkers', schema: 'metrics', synchronize: false })
export class NetflowAggTalkers {
  @PrimaryColumn({ type: 'timestamp with time zone' })
  time: Date;

  @PrimaryColumn({ type: 'inet' })
  host_ip: string;

  @PrimaryColumn({ type: 'varchar', length: 3 })
  role: TalkerRole;

  @Column({ type: 'bigint' })
  bytes: number;

  @Column({ type: 'bigint' })
  packets: number;

  @Column({ type: 'integer' })
  flows: number;
}
