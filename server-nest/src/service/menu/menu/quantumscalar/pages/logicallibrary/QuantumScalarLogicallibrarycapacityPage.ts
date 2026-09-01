import { AbstractLogicalLibraryCapacityPage } from '../../../tapelibrary/base/AbstractLogicalLibraryCapacityPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * Quantum Scalar Logical Library Capacity Page
 * Displays capacity graphs for a single logical library
 * Shows both native and compressed capacity metrics for single logical library
 */
export class QuantumScalarLogicallibrarycapacityPage extends AbstractLogicalLibraryCapacityPage {
  hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
    this.hwType = HwTypeKey.QUANTUMSCALAR;
  }

  /**
   * Get the hardware type for Quantum Scalar
   * @returns HwTypeKey.QUANTUMSCALAR
   */
  protected getHwType(): HwTypeKey {
    return HwTypeKey.QUANTUMSCALAR;
  }

  /**
   * Get the display name for Quantum Scalar
   * @returns "Quantum Scalar"
   */
  protected getHwTypeDisplayName(): string {
    return 'Quantum Scalar';
  }
}