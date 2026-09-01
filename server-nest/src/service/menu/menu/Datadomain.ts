import { StorPortTypePage } from './Stor';

export class DatadomainPortioPage extends StorPortTypePage {
    constructor(itemId: string) {
        super(itemId, 'io', 'datadomain');
    }
}

export class DatadomainPortdataPage extends StorPortTypePage {
  constructor(itemId: string) {
      super(itemId, 'data', 'datadomain');
  }
}