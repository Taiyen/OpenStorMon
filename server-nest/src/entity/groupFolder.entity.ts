import { Entity, Column, PrimaryGeneratedColumn, TreeParent, TreeChildren, Tree, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './user.entity';
import { Group } from './group.entity';
import { StorageGroup } from './storageGroup.entity';
import { Class } from './class.entity';
import { HwType } from './hwType.entity';
import { ServerGroup } from "./serverGroup.entity";

@Entity({ name: 'group_folders', synchronize: false })
@Tree('materialized-path')
export class GroupFolder {
  @PrimaryGeneratedColumn('uuid')
  group_folder_id: string;

  @Column()
  label: string;

  @TreeParent({
    onDelete: 'CASCADE',
  })
  parent: GroupFolder;

  @TreeChildren({
    cascade: true,
  })
  children: GroupFolder[];

  @Column({ nullable: true })
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_storage_group_folders, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @OneToMany(() => StorageGroup, (storage_group) => storage_group.group_folder)
  storage_groups: StorageGroup[];

  @OneToMany(() => ServerGroup, (serverGroup) => serverGroup.group_folder)
  server_groups: ServerGroup[];

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._storage_group_folders, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @Column({ default: 'storage' })
  class: string;

  @ManyToOne(() => Class, (_class) => _class.group_folders, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column({ nullable: true, default: null })
  hw_type?: string;

  @ManyToOne(() => HwType, (hwType) => hwType.group_folders, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    type: 'text',
    name: 'mpath',
    update: false,
    insert: false,
  })
  public path?: string;
}
