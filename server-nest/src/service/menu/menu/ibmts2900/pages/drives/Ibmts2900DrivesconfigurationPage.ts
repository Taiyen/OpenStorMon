import { Ibmts2900UnifiedDrivesconfigurationPage } from './Ibmts2900UnifiedDrivesconfigurationPage';
import { Request } from 'express';

/**
 * IBM TS2900 Drives Configuration Page
 */
export class Ibmts2900DrivesconfigurationPage extends Ibmts2900UnifiedDrivesconfigurationPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }
}
