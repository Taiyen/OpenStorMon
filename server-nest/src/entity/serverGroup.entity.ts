import { Entity, Column, PrimaryGeneratedColumn, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { StorageGroupDevice } from './storageGroupDevice.entity';
import { User } from './user.entity';
import { ServerGroupItems } from './serverGroupItems.entity';
import { GroupFolder } from "./groupFolder.entity";
import { Group } from "./group.entity";

@Entity({ name: 'server_group', synchronize: false })
export class ServerGroup {
  @PrimaryGeneratedColumn('uuid')
  server_group_id: string;

  @Column()
  label: string;

  @Column({ nullable: true })
  description: string;

  @Column({nullable: true})
  user_id: number;

  @ManyToOne(() => User, (user) => user.created_server_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @OneToMany(() => ServerGroupItems, (serverGroupItems) => serverGroupItems._server_group)
  server_group_items?: ServerGroupItems[];

  @Column({nullable: true})
  hw_type: string;

  @Column({nullable: true})
  class: string;

  @Column({ type: "uuid", nullable: true })
  group_folder_id: string;

  @ManyToOne(() => GroupFolder, (groupFolder) => groupFolder.server_groups, { nullable: true })
  @JoinColumn({ name: 'group_folder_id' })
  group_folder?: GroupFolder;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._server_groups, { nullable: true })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  /*@OneToMany(() => ServerGroupRegex, (storageGroupRegex) => serverGroupRegex._server_group)
  server_group_regex?: ServerGroupRegex[];*/
}
