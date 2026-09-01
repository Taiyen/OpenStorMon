import { Entity, Column, PrimaryGeneratedColumn, TreeParent, TreeChildren, Tree, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { CustomGroup } from './customGroup.entity';
import { User } from './user.entity';
import { Group } from './group.entity';

@Entity({ name: 'custom_group_folders', synchronize: false })
@Tree('materialized-path')
export class CustomGroupFolder {
  @PrimaryGeneratedColumn('uuid')
  custom_group_folder_id: string;

  @Column()
  label: string;

  @TreeParent({
    onDelete: 'CASCADE',
  })
  parent: CustomGroupFolder;

  @TreeChildren({
    cascade: true,
  })
  children: CustomGroupFolder[];

  @Column({nullable: true})
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_custom_group_folders, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @OneToMany(() => CustomGroup, (custom_group) => custom_group.custom_group_folder)
  custom_groups: CustomGroup[];

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._custom_group_folders, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;
}
