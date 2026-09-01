import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity({ name: 'sessions', synchronize: false })
export class Session {
  @PrimaryColumn()
  sid: string;

  @Column({
    type: 'json'
  })
  sess: {};

  @Column()
  expire: Date;
}
