import { AbstractTapeLibraryPage } from '../../../tapelibrary/base/AbstractTapeLibraryPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box, SummaryBox, TextBox, Page } from '@xormon/common/pageResponse.dto';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';
import { GenericTapeLibraryDeviceOverviewPage } from '../../../tapelibrary/base/GenericTapeLibraryDeviceOverviewPage';

/**
 * Quantum Scalar Device Overview Page
 */
export class QuantumScalarDeviceoverviewPage extends GenericTapeLibraryDeviceOverviewPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(HwTypeKey.QUANTUMSCALAR, itemId, request, group_id);
  }
}