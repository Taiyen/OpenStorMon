export function polyfillAt() {
  if (!Array.prototype.at) {
    Array.prototype.at = function (n: number) {
      n = Math.trunc(n) || 0;
      if (n < 0) n += this.length;
      return this[n];
    };
  }

  if (!String.prototype.at) {
    String.prototype.at = function (n: number) {
      n = Math.trunc(n) || 0;
      if (n < 0) n += this.length;
      return this[n];
    };
  }
}