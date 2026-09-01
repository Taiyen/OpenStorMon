import { Entity,PrimaryColumn } from 'typeorm';

//this entity is actually a join table
//it is used to create a many to many relationship between users and groups
//the reason it is a seperate entity is only for configuration export and import
//without this we wouldnt be able to use repository

@Entity('users_groups', {synchronize: false})
export class UserGroups {

  @PrimaryColumn({type: "int4"})
  user_id: number;

  @PrimaryColumn({type: "int4"})
  group_id: number;
}
