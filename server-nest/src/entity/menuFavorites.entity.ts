import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { ObjectItem } from "./objectItem.entity";

@Entity({ name: 'menu_favorites', synchronize: false })
export class MenuFavorites {

  @PrimaryColumn()
  url: string;

  @PrimaryColumn()
  user_id: number;

  @PrimaryColumn()
  label: string;

  @Column({ name: 'item_id', nullable: true })
  item_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.favorites, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;
}