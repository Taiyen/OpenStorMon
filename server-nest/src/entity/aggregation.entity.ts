import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity({ name: 'aggregation', synchronize: false })
export class Aggregation {
  @PrimaryColumn()
  table: string;

  @Column({ type: 'timestamp with time zone' })
  readonly time: Date;
}
