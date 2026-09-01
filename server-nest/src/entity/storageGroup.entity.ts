import { Entity, Column, PrimaryGeneratedColumn, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { StorageGroupDevice } from './storageGroupDevice.entity';
import { StorageGroupRegex } from './storageGroupRegex.entity';
import { User } from './user.entity';
import { Group } from './group.entity';
import { GroupFolder } from './groupFolder.entity';

@Entity({ name: 'storage_groups', synchronize: false })
export class StorageGroup {
  @PrimaryGeneratedColumn('uuid')
  storage_group_id: string;

  @Column()
  label: string;

  @Column({ nullable: true })
  description: string;

  @Column({ nullable: true })
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_storage_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @OneToMany(() => StorageGroupDevice, (storageGroupDevice) => storageGroupDevice._storage_group)
  storage_group_devices?: StorageGroupDevice[];

  @OneToMany(() => StorageGroupRegex, (storageGroupRegex) => storageGroupRegex._storage_group)
  storage_group_regex?: StorageGroupRegex[];

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._storage_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @Column({ nullable: true })
  group_folder_id: string;

  @ManyToOne(() => GroupFolder, (storage_group_folder) => storage_group_folder.storage_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_folder_id' })
  group_folder?: GroupFolder;
}
