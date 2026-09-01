import { Ibmts3500UnifiedDrivesconfigurationPage } from './Ibmts3500UnifiedDrivesconfigurationPage';
import { Request } from 'express';

/**
 * IBM TS3500 Drives Configuration Page
 */
export class Ibmts3500DrivesconfigurationPage extends Ibmts3500UnifiedDrivesconfigurationPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}
