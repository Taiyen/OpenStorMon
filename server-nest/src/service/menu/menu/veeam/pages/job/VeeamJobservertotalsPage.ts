import { VeeamJobDeviceDataPage } from "../../base/VeeamJobDeviceDataPage";
import { Request } from 'express';

export class VeeamJobservertotalsPage extends VeeamJobDeviceDataPage {
  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
  }
}