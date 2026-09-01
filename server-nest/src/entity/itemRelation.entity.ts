import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, JoinColumn, ManyToOne, DeleteDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

export enum RelationOrigin {
  child = 'child',
  parent = 'parent',
  undefined = 'undefined',
}

const enumsVersion = 'v' + 1;

@Entity({ name: 'item_relations', synchronize: false })
export class ItemRelation {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.children, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'parent' })
  _parent?: ObjectItem;

  @PrimaryColumn()
  parent: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.parents, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'child' })
  _child?: ObjectItem;

  @PrimaryColumn()
  child: string;

  @Column({
    name: 'origin',
    enumName: `origin_${enumsVersion}`,
    type: 'enum',
    enum: RelationOrigin,
    default: RelationOrigin.undefined,
  })
  origin: RelationOrigin;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamp with time zone', nullable: true }) 
  deletedAt?: Date;
}
