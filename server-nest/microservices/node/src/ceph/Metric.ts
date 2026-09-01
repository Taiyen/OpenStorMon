export class Metric {
  name: string;
  type: 'gauge' | 'counter' | 'fake counter' | 'untyped';
  value: number;

  constructor(name: string, type: 'gauge' | 'counter' | 'fake counter' | 'untyped', value: number) {
    this.name = name;
    this.type = type;
    this.value = value;
  }
}
