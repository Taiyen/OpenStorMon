import { AbstractFolder } from '../../AbstractMenu';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusRepository } from '../repositories/MorpheusRepository';
import { Request } from 'express';

const HWTYPE = HwTypeKey.MORPHEUS;

export abstract class MorpheusFolder extends AbstractFolder {
  hwType: string = HWTYPE;
  protected repository: MorpheusRepository;

  constructor(itemId?: string, request?: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new MorpheusRepository(this.objectItemsRepository);
  }
}
