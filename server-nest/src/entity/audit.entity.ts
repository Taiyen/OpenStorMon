import { Entity, Column, PrimaryColumn, CreateDateColumn, ManyToOne, JoinColumn, PrimaryGeneratedColumn } from 'typeorm';
import { AuditEvent } from './auditEvent.entity';
import { User } from './user.entity';

@Entity({ name: 'audits', synchronize: false })
export class Audit {
  @PrimaryGeneratedColumn()
  audit_id: string;

  @ManyToOne(() => User, (user) => user.audits, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column()
  user_id: number;

  @CreateDateColumn({ name: 'time', type: 'timestamp with time zone' })
  readonly time?: Date;

  @ManyToOne(() => AuditEvent, (auditEvent) => auditEvent.audits, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event' })
  _event?: AuditEvent;

  @Column()
  event: number;

  @Column({ nullable: true })
  affected: string;

  @Column({ nullable: true, name: "ip" })
  ip: string;
}
