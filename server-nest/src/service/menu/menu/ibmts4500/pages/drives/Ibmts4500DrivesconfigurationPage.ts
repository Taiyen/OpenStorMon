import { Ibmts4500UnifiedDrivesconfigurationPage } from './Ibmts4500UnifiedDrivesconfigurationPage';
import { Request } from 'express';

/**
 * IBM TS4500 Drives Configuration Page
 */
export class Ibmts4500DrivesconfigurationPage extends Ibmts4500UnifiedDrivesconfigurationPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}

