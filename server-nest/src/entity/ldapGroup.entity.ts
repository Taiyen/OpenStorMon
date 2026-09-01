import { Entity, PrimaryColumn, CreateDateColumn, ManyToOne, JoinColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { Ldap } from './ldap.entity';
import { GroupLdapGroup } from './groupLdapGroup.entity';

@Entity({ name: 'ldap_groups', synchronize: false })
export class LdapGroup {
  @ManyToOne(() => Ldap, (ldap) => ldap._groups, { onDelete: 'CASCADE', orphanedRowAction: 'delete' })
  @JoinColumn({ name: 'ldap_id' })
  _ldap?: Ldap;

  @PrimaryColumn()
  ldap_id: string;

  @PrimaryColumn()
  ldap_group: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @OneToMany(() => GroupLdapGroup, (groupLdapGroup) => groupLdapGroup._ldap_group)
  _groupLdapGroups?: GroupLdapGroup[];
}
