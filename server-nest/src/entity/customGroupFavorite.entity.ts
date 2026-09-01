import { Entity, ManyToOne, JoinColumn, PrimaryColumn } from 'typeorm';
import { User } from './user.entity';
import { CustomGroup } from './customGroup.entity';

@Entity({ name: 'custom_group_favorites', synchronize: false })
export class CustomGroupFavorite {
  @PrimaryColumn()
  custom_group_id: string;

  @ManyToOne(() => CustomGroup, (customGroup) => customGroup.favorites, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_id' })
  _custom_group?: CustomGroup;

  @PrimaryColumn()
  user_id: number;

  @ManyToOne(() => User, (user) => user.favoriteCustomGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  _user?: User;
}
