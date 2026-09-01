import { UtilityFunctions } from "../ts-modules/UtilityFunctions";

// FIXME TS importing fails somehow
// import { Status } from '@xormon/entity/healthStatus.entity';
export enum Status {
  OK = 'ok',
  WARNING = 'warning',
  ERROR = 'error',
  UNKNOWN = 'unknown',
  IGNORED = 'ignored',
}

export function combineUrls(...urls) {
  return ["", ...urls, ""].join("/").replace(/\/+/g, "/");
}

export function getByPath(obj, path, optionalChaining = false) {
  let o = obj;
  path = arrayify(path);
  for (let p of path) {
    if (optionalChaining && ((o === undefined) || (o === null))) {
      return undefined;
    }
    let t = p;
    if (Array.isArray(p)) {
      let found = undefined;
      for (const sk of p) {
        if (o[sk] !== undefined) {
          found = sk;
          break;
        }
      }
      if (found === undefined) {
        if (optionalChaining) {
          return undefined;
        }
        throw new TypeError(`No matching candidate in [${p}]`);
      }
      t = found;
    }
    o = o[t];
  }
  return o;
}

export function setByPath(obj, path, value) {
  let o = obj;
  path = arrayify(path);
  for (const p of path.slice(0, -1)) {
    if (o[p] === undefined) {
      o[p] = {};
    }
    o = o[p];
  }
  o[path.slice(-1)] = value;
  return value;
}

export function hash(s: string) {
  return UtilityFunctions.createHashKeyLong(s);
}

export function extractLowercaseRecord(obj, paths, fn?) {
  if (fn === undefined) {
    fn = getByPath;
  }
  const ret = {};
  for (const path of paths) {
    const key = arrayify(path).slice(-1)[0].toLowerCase();
    ret[key] = fn(obj, path);
  }
  return ret;
}

export function mapHealthStatus(status) {
  const table = {
    [Status.ERROR]: ["Critical", "Degraded", "Failed", "error", "Bad"],
    [Status.WARNING]: ["Warning"],
    [Status.UNKNOWN]: [],
    [Status.IGNORED]: ["Informational"],
    [Status.OK]: ["OK", "Good"],
  };

  status = String(status);

  for (const st in table) {
    if (table[st].map((s) => s.toLowerCase()).includes(status.toLowerCase())) {
      return st;
    }
  }

  return Status.UNKNOWN;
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

export function tryExtract(data, schema) {
  const ret: any = {};
  for (const key in schema) {
    let found = undefined;
    for (const candidate of schema[key]) {
      try {
        found = getByPath(data, candidate);
        if (found !== undefined) {
          break;
        }
      } catch (ignore) {
      }
    }
    if (found !== undefined) {
      ret[key] = found;
    }
  }
  return ret;
}

export function getCaseInsensitive(obj, path) {
  path = arrayify(path);
  if (path.length === 0) {
    return obj;
  }
  const o: any = {};
  for (const k in obj) {
    const key = k.toLowerCase();
    if (o[key] !== undefined) {
      throw new TypeError(`Lowercasing '${k}' makes duplicate key '${key}' in {${Object.keys(obj)}}`);
    }
    o[key] = obj[k];
  }
  const top = path.length > 0 ? o[path[0].toLowerCase()] : undefined;
  return getCaseInsensitive(top, path.slice(1));
}

export async function getFromCollection(client, url, keys) {
  const data = await client.getData(url);
  const ret = [];
  const key = keys.find((key) => data[key]);
  for (const m of data[key] ?? []) {
    const d = await client.getData(m["@odata.id"] ?? m.href);
    if (d) {
      ret.push(d);
    }
  }
  return ret;
}

export async function getMembers(client, url) {
  return await getFromCollection(client, url, ["Members"]);
}

export function arrayify(value) {
  return Array.isArray(value) ? value : [value];
}

export function union<T>(a: Set<T>, b: Set<T>) {
  const ret: Set<T> = new Set<T>(a);
  for (const element of b) {
    ret.add(element);
  }
  return ret;
}

export function makeHWInvTable(rows) {
  const ret = {
    data: [],
    columns: new Set(),
  };
  for (const row of rows) {
    const keys = Object.keys(row).filter((key) => (!key.includes("@") && !["links", "Links"].includes(key)));
    const data = pick(row, keys);
    for (const key in data) {
      try {
        data[key] = (typeof data[key] === "string") ? data[key] : JSON.stringify(data[key]);
      } catch (err) {
        console.log(err);
        data[key] = String(data[key]);
      }
    }
    ret.data.push(data);
    ret.columns = union(
      ret.columns,
      new Set(keys)
    );
  }
  return {
    data: ret.data,
    columns: [...ret.columns],
  };
}

export function defaultHWInv(tabName) {
  return (data) => ({
    [tabName]: makeHWInvTable(
      arrayify(data).map(
        (o) => pick(
          o,
          Object.keys(o).filter(
            (k) => ["boolean", "number"].includes(typeof o[k])
              || ((typeof o[k] === "string") && (o[k].length > 0))
          )
        )
      )
    )
  });
}