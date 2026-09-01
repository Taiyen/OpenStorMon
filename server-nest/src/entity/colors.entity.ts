import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'colors', synchronize: false })
export class Colors {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  color!: string;

  @Column({ nullable: true })
  description?: string;
}
