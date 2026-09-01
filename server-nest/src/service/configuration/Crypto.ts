import { PasswordUtil } from "../../common/util/PasswordUtil";
import { App } from "./App";

export class Crypto {

  private static CryptoJS = require('crypto-js');

  static async encrypt(text: string, secret?: string): Promise<string> {
    let encrypted = null;
    if (text === null) {
      return encrypted;
    }
    try {
      encrypted = await this.CryptoJS.AES.encrypt(text, secret ? secret : App.getSecret()).toString();
    } catch (e) {
      console.error("Encrypt error: " + e)
    }
    return encrypted;
  }

  static async decrypt(ciphertext: string, secret?: string): Promise<string> {
    let decrypted = null;
    if (ciphertext === null) {
      return decrypted;
    }
    try {
      const bytes = await this.CryptoJS.AES.decrypt(ciphertext, secret ? secret : App.getSecret());
      decrypted = bytes.toString(this.CryptoJS.enc.Utf8);
    } catch (e) {
      console.error("Decrypt error: " + e)
    }
    return decrypted;
  }

  static hidePasswords(params: {}): {} {
    for (const key in params) {
      if (typeof params[key] === 'object' && params[key] !== null) {
        params[key] = this.findInObject(params[key]);
      } else if (PasswordUtil.KEYS_TO_HIDE.includes(key)) {
        params[key] = null;
      }
    }
    return params;
  }

  static findInObject(obj: {}): {} {
    if (Object.keys(obj).length >= 1) {
      for (const key in obj) {
        if (typeof obj[key] === 'object' && obj[key] !== null) {
          obj[key] = this.findInObject(obj[key]);
        } else if (PasswordUtil.KEYS_TO_HIDE.includes(key)) {
          obj[key] = null;
        }
      }
    }
    return obj;
  }

  static async randomHash(bytes: number): Promise<string> {
    return await this.CryptoJS.lib.WordArray.random(bytes).toString(this.CryptoJS.enc.Hex);
  }

  static async md5(text: string): Promise<string> {
    return await this.CryptoJS.MD5(text).toString(this.CryptoJS.enc.Hex);
  }
}
