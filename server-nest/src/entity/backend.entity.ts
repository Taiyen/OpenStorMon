import { Entity, Column, PrimaryColumn } from 'typeorm';

export enum backendType {
  MASTER = 'master',
  SLAVE = 'slave',
}

@Entity({ name: 'backend', synchronize: false })
export class Backend {
  @PrimaryColumn()
  uuid: string;

  @Column()
  started: number;

  @Column()
  echoed: number;

  @Column({
    type: 'enum',
    enum: backendType,
    default: backendType.SLAVE,
  })
  type: backendType;

  @Column({
    nullable: true,
  })
  ip?: string;

  @Column({
    nullable: true,
  })
  version?: string;
}
