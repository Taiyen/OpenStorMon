import { createHash as _createHash } from "crypto";

export function createHash(hash) {
  const cryptojs = require('crypto-js');
  if (hash === "md5") {
    return {
      update: (text) => ({
        digest: (enc) => {
          const table = {
            "hex": cryptojs.enc.Hex,
            "base64": cryptojs.enc.Base64,
          };
          if (table[enc] === undefined) {
            return _createHash(hash).update(text).digest(enc);
          }
          return cryptojs.MD5(text).toString(table[enc]);
        },
      }),
    }
  }
  return _createHash(hash);
}