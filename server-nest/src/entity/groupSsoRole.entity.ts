import { Entity, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Group } from './group.entity';

@Entity({ name: 'group_sso_role', synchronize: false })
export class GroupSsoRole {
  @PrimaryColumn()
  group_id: number;

  @ManyToOne(() => Group, (group) => group._groupSsoRoles, { cascade: true, onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'group_id' })
  _group: Group;

  @PrimaryColumn()
  sso_role: string;
}
