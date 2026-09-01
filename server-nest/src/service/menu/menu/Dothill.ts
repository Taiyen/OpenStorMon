import { StorPortTypePage } from './Stor';

export class DothillPortioPage extends StorPortTypePage {
    constructor(itemId: string) {
        super(itemId, 'io', 'dothill');
    }
}

export class DothillPortdataPage extends StorPortTypePage {
  constructor(itemId: string) {
      super(itemId, 'data', 'dothill');
  }
}