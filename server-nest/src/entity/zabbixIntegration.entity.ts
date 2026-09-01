import { Column, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { ZabbixIntegrationAlert } from "./zabbixIntegrationAlert.entity";
import { User } from "./user.entity";
import { Group } from "./group.entity";


@Entity({ name: 'zabbix_integrations', synchronize: false })
export class ZabbixIntegration {
  @PrimaryGeneratedColumn('uuid')
  zabbix_integration_id: string;

  @Column()
  label: string;

  @Column()
  zabbix_server: string;

  @Column()
  zabbix_port: number;

  @Column()
  zabbix_host: string;

  @Column()
  zabbix_key: string;

  @Column({ nullable: true })
  zabbix_msg?: string;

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

  @OneToMany(() => ZabbixIntegrationAlert, (zabbixIntegrationAlert) => zabbixIntegrationAlert._zabbix_integration)
  _zabbix_integration_alerts?: ZabbixIntegrationAlert[]
}
