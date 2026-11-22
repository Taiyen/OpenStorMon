import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'netflow_agg_conversations', schema: 'metrics', synchronize: false })
export class NetflowAggConversations {
  @PrimaryColumn({ type: 'timestamp with time zone' })
  time: Date;

  @PrimaryColumn({ type: 'inet' })
  src_ip: string;

  @PrimaryColumn({ type: 'inet' })
  dst_ip: string;

  // 0 = unknown/not decoded, not a real protocol number
  @PrimaryColumn({ type: 'smallint' })
  protocol: number;

  // min(src_port, dst_port) heuristic (see servicePortOf() in
  // netflow-collector/main.ts); 0 = no port info (e.g. ICMP)
  @PrimaryColumn({ type: 'integer' })
  service_port: number;

  @Column({ type: 'bigint' })
  bytes: number;

  @Column({ type: 'bigint' })
  packets: number;

  @Column({ type: 'integer' })
  flows: number;
}
