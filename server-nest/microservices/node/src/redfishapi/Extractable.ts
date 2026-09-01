export class Extractable {

  definitions: any[] = [];

  constructor (definition?) {
    if (definition) {
      this.add(definition);
    }
  }

  static from(obj) {
    if ((obj instanceof Extractable) && (obj.definitions.length === 0)) {
      return obj;
    }
    return new Extractable(obj);
  }

  add(definition) {
    this.definitions.push(definition);
    return this;
  }

}