import { Column, Entity, OneToMany, PrimaryColumn } from 'typeorm';
import { VendorModel } from './vendorModel.entity';

@Entity({ name: 'vendors', synchronize: false })
export class Vendor {
  @PrimaryColumn({ name: 'vendor_key' })
  vendor_key: string;

  @Column()
  label: string;

  @OneToMany(() => VendorModel, (model) => model._vendor)
  models?: VendorModel[];
}
