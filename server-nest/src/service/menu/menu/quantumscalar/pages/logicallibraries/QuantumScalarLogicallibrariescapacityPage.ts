import { AbstractLogicalLibrariesCapacityPage } from '../../../tapelibrary/base/AbstractLogicalLibrariesCapacityPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Request } from 'express';

/**
 * Quantum Scalar Logical Libraries Capacity Page
 * Displays capacity graphs for all logical libraries
 * Shows both native and compressed capacity metrics for all logical libraries
 */
export class QuantumScalarLogicallibrariescapacityPage extends AbstractLogicalLibrariesCapacityPage {

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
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