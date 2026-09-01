interface Array<T> {
  at(index: number): T | undefined;
}

interface String {
  at(index: number): string | undefined;
}