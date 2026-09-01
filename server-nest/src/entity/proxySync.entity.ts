import { Column, CreateDateColumn, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'proxy_sync', synchronize: false })
export class ProxySync {

  @PrimaryColumn()
  ip_host: string;

  @Column({
    default: false
  })
  alerted: boolean;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at?: Date;

  @Column({ type: 'timestamp with time zone' })
  updated_at: Date;

  @Column()
  version: string;
}

