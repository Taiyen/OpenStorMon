import { Ibmts4300UnifiedDrivesconfigurationPage } from './Ibmts4300UnifiedDrivesconfigurationPage';
import { Request } from 'express';

/**
 * IBM TS4300 Drives Configuration Page
 */
export class Ibmts4300DrivesconfigurationPage extends Ibmts4300UnifiedDrivesconfigurationPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}