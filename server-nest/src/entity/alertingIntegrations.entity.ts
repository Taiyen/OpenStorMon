import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { AlertingIntegrationAlert } from "./alertingIntegrationAlert.entity";
import { User } from "./user.entity";
import { Group } from "./group.entity";

export const METHOD = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
} as const;

export type Method = typeof METHOD[keyof typeof METHOD];

@Entity({ name: 'alerting_integrations', synchronize: false })
export class AlertingIntegration {
  @PrimaryGeneratedColumn('uuid')
  alerting_integration_id: string;

  @Column()
  label: string;

  @Column({
    type: 'enum',
    enum: METHOD,
  })
  method: Method;

  @Column()
  url: string;

  @Column({
    type: 'jsonb'
  })
  headers: {};

  @Column({
    type: 'jsonb',
  })
  body: {};

  @Column({
    type: 'jsonb'
  })
  body2: {};

  @Column({
    type: 'jsonb'
  })
  body3: {};

  @Column({
    type: 'jsonb',
  })
  body4: {};

  @Column()
  send_ok_integrations: boolean;

  @Column()
  send_per_item_integrations: boolean;

  @Column({ nullable: true })
  user_id: number;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  _user?: User;

  @ManyToOne(() => Group)
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @OneToMany(() => AlertingIntegrationAlert, (alertingIntegrationAlert) => alertingIntegrationAlert._alerting_integration)
  _alerting_integration_alerts?: AlertingIntegrationAlert[]
}