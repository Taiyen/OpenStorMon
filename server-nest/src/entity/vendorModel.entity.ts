import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { HwType } from './hwType.entity';
import { Vendor } from './vendor.entity';

@Entity({ name: 'vendor_models', synchronize: false })
export class VendorModel {
  @PrimaryColumn({ name: 'model_key' })
  model_key: string;

  @PrimaryColumn({ name: 'vendor_key' })
  vendor_key: string;

  @Column()
  class: string;

  @Column()
  label: string;

  @Column({ nullable: true, default: null })
  help_url?: string;

  @Column({ nullable: true, default: null })
  hw_type?: string;

  @ManyToOne(() => HwType, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @ManyToOne(() => Vendor, (vendor) => vendor.models, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vendor_key' })
  _vendor?: Vendor;
}
