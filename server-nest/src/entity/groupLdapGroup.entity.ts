import { Entity, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { LdapGroup } from './ldapGroup.entity';
import { Group } from './group.entity';

@Entity({ name: 'group_ldap_groups', synchronize: false })
export class GroupLdapGroup {
  @PrimaryColumn()
  group_id: number;

  @ManyToOne(() => Group, (group) => group._groupLdapGroups, { cascade: true, onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'group_id' })
  _group: Group;

  @PrimaryColumn()
  ldap_id: string;

  @PrimaryColumn()
  ldap_group: string;

  @ManyToOne(() => LdapGroup, (ldapGroup) => ldapGroup._groupLdapGroups)
  @JoinColumn([
      { name: "ldap_id", referencedColumnName: "ldap_id" },
      { name: "ldap_group", referencedColumnName: "ldap_group" }
  ])
  _ldap_group: LdapGroup;
}
