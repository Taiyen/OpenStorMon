import { LDAP_GROUP_FILTER_TYPE, LDAP_PROTOCOL } from '@const/ldap.constants';
import { LdapGroupFilterType, LdapProtocol } from '@dto/ldap.dto';
import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { LdapGroup } from './ldapGroup.entity';
import { User } from './user.entity';

const enumsVersion = 'v' + 1;

@Entity({ name: 'ldaps', synchronize: false })
export class Ldap {
  @PrimaryGeneratedColumn('uuid')
  ldap_id: string;

  @Column()
  label: string;

  @Column({ nullable: true })
  full_dn_auth: boolean;

  /** Set means the server binds with this technical (service) account to search the directory. */
  @Column({ nullable: true })
  technical_dn: string;

  /** AES encrypted, never leaves the server. */
  @Column({ nullable: true })
  technical_password: string;

  @Column("text", { array: true })
  url: string[];

  @Column({
    nullable: false,
    name: 'ldap_protocol',
    enumName: `ldap_protocol_${enumsVersion}`,
    type: 'enum',
    enum: LDAP_PROTOCOL,
    default: LDAP_PROTOCOL.ldap,
  })
  protocol: LdapProtocol

  @Column()
  base_dn: string;

  @Column({
    nullable: true
  })
  group_base: string;

  @Column()
  group_object_class: string;

  @Column()
  group_filter_attribute: string;

  @Column()
  group_filter_match: string;

  @Column({
    nullable: false,
    name: 'group_filter_type',
    enumName: 'ldapfiltertype',
    type: 'enum',
    enum: LDAP_GROUP_FILTER_TYPE,
    default: LDAP_GROUP_FILTER_TYPE.group
  })
  group_filter_type: LdapGroupFilterType;

  @Column({ nullable: true })
  primary_group_user_attr: string;

  @Column({ nullable: true })
  primary_group_group_attr: string;

  @Column({
    nullable: true
  })
  user_base: string;

  @Column()
  user_object_class: string;

  @Column()
  user_filter_attribute: string;

  @Column({ nullable: true })
  user_email_attribute?: string;

  @Column({
    nullable: true
  })
  user_prefix?: string;

  @Column({
    nullable: true
  })
  user_postfix?: string;

  @Column({
    nullable: true
  })
  required_user_group: string;

  @Column("varchar", {
    nullable: false, array: true
  })
  readonly_user_group: string[];

  @Column({
    default: false
  })
  disabled: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @OneToMany(() => LdapGroup, (ldapGroup) => ldapGroup._ldap, { cascade: true })
  _groups?: LdapGroup[];

  @OneToMany(() => User, (user) => user._ldap)
  _users?: User[];
}
