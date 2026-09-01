import { Entity, PrimaryColumn, CreateDateColumn, Column, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'versions', synchronize: false })
export class Version {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  version: string;

  @CreateDateColumn({ name: 'upgraded_at' })
  readonly upgraded?: Date;
}
