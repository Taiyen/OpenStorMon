import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Vendor } from '@xormon/entity/vendor.entity';
import { VendorModel } from '@xormon/entity/vendorModel.entity';
import { HwType } from '@xormon/entity/hwType.entity';
import { PM2 } from '../configuration/PM2';
import { App } from '../configuration/App';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { VENDOR_SEEDS, MODEL_SEEDS } from './vendors.seed';
import { VendorModelDTO, VendorWithModelsDTO } from '@xormon/common/vendor.dto';

@Injectable()
export class VendorService implements OnApplicationBootstrap {
  private readonly logger = new Logger(VendorService.name);

  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepository: Repository<Vendor>,
    @InjectRepository(VendorModel)
    private readonly vendorModelRepository: Repository<VendorModel>,
    @InjectRepository(HwType)
    private readonly hwTypeRepository: Repository<HwType>,
  ) {}

  async onApplicationBootstrap() {
    if (!PM2.isRunning() || !PM2.isMasterBackend()) {
      return;
    }

    await this.vendorRepository.upsert(VENDOR_SEEDS, ['vendor_key']);

    const existingHwTypes = new Set(
      (await this.hwTypeRepository.find({ select: { hw_type: true } })).map(h => h.hw_type)
    );
    const seeds = MODEL_SEEDS.filter(m => !m.hw_type || existingHwTypes.has(m.hw_type));
    const skipped = MODEL_SEEDS.length - seeds.length;
    if (skipped > 0) {
      const missing = [...new Set(MODEL_SEEDS.filter(m => m.hw_type && !existingHwTypes.has(m.hw_type)).map(m => m.hw_type))];
      this.logger.warn(`Skipping ${skipped} vendor model seed(s) referencing unknown hw_type: ${missing.join(', ')}`);
    }
    await this.vendorModelRepository.upsert(seeds, ['model_key', 'vendor_key']);
  }

  private get allowedHwTypes(): Set<string> {
    return new Set(App.allowedHwTypes());
  }

  private filterModels(models: VendorModel[]): VendorModel[] {
    return models.filter(m => this.allowedHwTypes.has(m.hw_type as HwTypeKey));
  }

  getVendors(className?: string, includeModels = false): Promise<VendorWithModelsDTO[]> {
    if (!className && !includeModels) {
      return this.vendorRepository.find({ order: { label: 'ASC' } }).then(vendors =>
        vendors.map(({ label, models, ...v }) => ({ ...v, vendor_label: label } as VendorWithModelsDTO))
      );
    }
    if (!className && includeModels) {
      return this.vendorRepository.find({ relations: { models: true }, order: { label: 'ASC' } }).then(vendors =>
        vendors.map(({ label, models, ...v }) => ({
          ...v,
          vendor_label: label,
          models: this.filterModels(models ?? []).map(({ _vendor, _hw_type, ...rest }) => rest),
        })).filter(v => v.models.length > 0)
      );
    }
    const qb = this.vendorRepository
      .createQueryBuilder('v')
      .orderBy('v.label', 'ASC');

    if (includeModels) {
      qb.innerJoinAndSelect('v.models', 'm').where('m.class = :class', { class: className });
      return qb.getMany().then(vendors =>
        vendors.map(({ label, models, ...v }) => ({
          ...v,
          vendor_label: label,
          models: this.filterModels(models ?? []).map(({ _vendor, _hw_type, ...rest }) => rest),
        })).filter(v => v.models.length > 0)
      );
    }
    qb.innerJoin('v.models', 'm', 'm.class = :class', { class: className });
    return qb.getMany().then(vendors =>
      vendors.map(({ label, models, ...v }) => ({ ...v, vendor_label: label } as VendorWithModelsDTO))
    );
  }

  getModels(vendorKey: string, className?: string): Promise<VendorModelDTO[]> {
    const where: Partial<VendorModel> = { vendor_key: vendorKey };
    if (className) where.class = className;
    return this.vendorModelRepository.find({ where, order: { label: 'ASC' } })
      .then(models => this.filterModels(models).map(({ _vendor, _hw_type, ...dto }) => dto));
  }

  getModelsByClass(className: string): Promise<VendorModelDTO[]> {
    return this.vendorModelRepository.find({ where: { class: className }, order: { label: 'ASC' } })
      .then(models => this.filterModels(models).map(({ _vendor, _hw_type, ...dto }) => dto));
  }
}
