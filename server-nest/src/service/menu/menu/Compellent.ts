import { StorPortTypePage } from "./Stor";

export class CompellentPortioPage extends StorPortTypePage {
    constructor(itemId: string) {
        super(itemId, 'io', 'compellent');
    }
}

export class CompellentPortdataPage extends StorPortTypePage {
  constructor(itemId: string) {
      super(itemId, 'data', 'compellent');
  }
}