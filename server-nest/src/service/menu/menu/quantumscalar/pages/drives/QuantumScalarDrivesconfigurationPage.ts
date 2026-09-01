import { UnifiedDrivesConfigurationPage, DriveDataLoader } from '../../../tapelibrary/base/UnifiedDrivesConfigurationPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { QuantumScalarDriveDataLoader } from '../../data-loaders/QuantumScalarDriveDataLoader';
import { Request } from 'express';

/**
 * Quantum Scalar Drives Configuration Page
 * Uses UnifiedDrivesConfigurationPage with Quantum Scalar specific data loader
 */
export class QuantumScalarDrivesconfigurationPage extends UnifiedDrivesConfigurationPage {
  protected dataLoader: DriveDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(HwTypeKey.QUANTUMSCALAR, itemId, request, groupId);
    this.dataLoader = new QuantumScalarDriveDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Drives Configuration';
  }

  protected getTabTitle(): string {
    return 'Drives Configuration';
  }
}