import { Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from './user.entity';

/** LDAP groups of the user from their last LDAP login */
@Entity({ name: 'user_ldap_groups', synchronize: false })
export class UserLdapGroup {

  @PrimaryColumn({ type: 'int4' })
  user_id: number;

  @PrimaryColumn()
  ldap_group: string;

  @ManyToOne(() => User, (user) => user.ldap_groups, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  _user?: User;
}
