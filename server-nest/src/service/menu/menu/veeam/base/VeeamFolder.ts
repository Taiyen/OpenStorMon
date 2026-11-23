import { AbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@const/hwTypeKey.constants';

/// Todo save as veeampage
export class VeeamFolder extends AbstractFolder {
  hwType: string = HwTypeKey.VEEAM;
}