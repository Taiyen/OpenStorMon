import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

export function arrayify(value) {
  return Array.isArray(value) ? value : [value];
}

export function getItemId(hostcfg_id, dn) {
  return `${hostcfg_id}:${dn}`;
}

export function hash(str) {
  return UtilityFunctions.createHashKeyLong(str);
}

export function pick(obj, keys) {
  const ret: any = {};
  keys = arrayify(keys)
  for (let keyArr of keys) {
    keyArr = arrayify(keyArr);
    if (Array.isArray(keyArr[0])) {
      let found = undefined;
      for (const sk of keyArr[0]) {
        if (obj[sk] !== undefined) {
          found = sk;
          break;
        }
      }
      keyArr[0] = found;
    }
    const value = (keyArr.length > 1)
      ? pick(obj[keyArr[0]], [keyArr.slice(1)])
      : obj[keyArr[0]];
    if (value !== undefined) {
      ret[keyArr[0]] = value;
    }
  }
  return ret;
}

export function tryNumberify(value) {
  if (Array.isArray(value)) {
    return value.map(tryNumberify);
  }
  if (typeof value === "object") {
    const ret = {};
    for (const i in value) {
      ret[i] = tryNumberify(value[i]);
    }
    return ret;
  }
  if (typeof value === "string" && value.trim() === "") {
    return "";
  }
  const n = Number(value);
  return Number.isNaN(n) ? value : n;
}

export function filterObject(obj, filter?) {
  if (filter === undefined) {
    filter = (x) => x;
  }

  const ret = {};
  for (const key in obj) {
    const value = obj[key];
    if (filter(value)) {
      ret[key] = value;
    }
  }
  return ret;
}


export function getOrDefault(data, keys, fallback) {
  for (const key of arrayify(keys)) {
    const value = data[key];
    if ((value ?? "").trim() !== "") {
      return value;
    }
  }
  return fallback;
}