import { Status } from "./utils";
import { Extractable } from "./Extractable";
import * as utils from "./utils";
import assert from "node:assert";

export class Item {

  hostcfg_id: string;
  hw_type: string;
  subsystem: string;
  data: any;
  schema: any;
  parents: string[] = [];

  static internalIdFromParams(hostcfg_id, subsystem, id) {
    return `${hostcfg_id}:${subsystem}:${id}`;
  }

  constructor (hostcfg_id, hw_type, schema, data, parentId?) {
    this.hostcfg_id = hostcfg_id;
    this.hw_type = hw_type;
    this.schema = schema;
    this.subsystem = schema.subsystem;
    this.data = data;

    let itemId = null;
    try {
      itemId = this.getItemId();
    } catch (ignore) {
      // callee handles invalid item ID
    }
    if (itemId !== hostcfg_id) {
      this.parents = [parentId ?? hostcfg_id]; // single parent in constructor; expanded in post-processing
    }
    if (schema.parent) {
      const p = schema.parent(this);
      if (p) {
        const hashes = utils.arrayify(p).map(x => utils.hash(x));
        this.parents.push(...hashes);
      }
    }
  }

  static extract(source, obj) {
    if (obj === undefined) {
      return null;
    }
    if (obj instanceof Extractable) {
      const ret = {};
      const strs = []; // TODO hack for status.data concatenation
      for (const def of obj.definitions) {
        const res = Item.extract(source, def);
        if (typeof res === "string") {
          strs.push(res);
          continue;
        }
        Object.assign(ret, Item.extract(source, def));
      }
      if (strs.length > 0) {
        return strs.filter(s => s).join("; ");
      }
      return ret;
    }
    if (typeof(obj) === "string") {
      obj = [obj];
    }
    if (Array.isArray(obj)) {
      return utils.extractLowercaseRecord(source, obj);
    }
    if (typeof obj === "function") {
      return obj(source);
    }
    const ret = {};
    for (const i in obj) {
      const path = obj[i];
      let val = null;

      if (typeof path === "function") {
        val = path(source);
      } else if (Array.isArray(path) || typeof path === "string") {
        val = utils.getByPath(source, path);
      } else {
        val = Item.extract(source, path);
      }
      if (i === "nghs") {
        val = String(val).toLowerCase();
      }
      ret[i] = val;
    }
    return ret;
  }

  getInternalItemId() {
    if (typeof this.schema.internalId === "function") {
      const internal = this.schema.internalId(this);
      if ((internal === undefined) || (internal === null)) {
        throw new TypeError(`Invalid custom internal id: ${internal}`);
      }
      return internal;
    }
    const internal = utils.getByPath(this.data, this.schema.internalId);
    if ((internal === undefined) || (internal === null)) {
      throw new TypeError(`Invalid internal id (${this.schema.internalId}): ${internal}`);
    }
    return Item.internalIdFromParams(
      this.hostcfg_id,
      this.schema.subsystem,
      utils.getByPath(this.data, this.schema.internalId)
    );
  }

  getItemId() {
    if (this.schema.id !== undefined) {
      if (typeof this.schema.id === "function") {
        return this.schema.id(this);
      }
      return utils.getByPath(this.data, this.schema.id);
    }
    return utils.hash(this.getInternalItemId());
  }

  getArch() {
    return {
      hostcfg_id: this.hostcfg_id,
      hw_type: this.hw_type,
      item_id: this.getItemId(),
      subsystem: this.schema.subsystem,
      parents: this.parents,
      label: utils.getByPath(this.data, this.schema.internalId),
      ...Item.extract(this.data, this.schema.arch),
    };
  }

  getPerf() {
    if ((this.schema.perf === undefined)
        || ((this.schema.perf instanceof Extractable) && (this.schema.perf.definitions.length === 0))) {
      return {};
    }
    return {
      [this.subsystem]: Item.extract(this.data, this.schema.perf)
    };
  }

  getConf() {
    if ((this.schema.conf === undefined)
        || ((this.schema.conf instanceof Extractable) && (this.schema.conf.definitions.length === 0))) {
      return {};
    }
    return Item.extract(this.data, this.schema.conf);
  }

  getHWInv() {
    const hwinv = this.schema.hwinv;
    if (hwinv === undefined) {
      return {};
    }
    if (hwinv.fn) {
      return hwinv.fn(this.data);
    }
    const { tabName, columns } = hwinv;
    return {
      [tabName]: utils.makeHWInvTable([Item.extract(this.data, columns)]),
    };
  }

  getBaseStatus() {
    return {
      label: "",
      item_id: this.getItemId(),
    };
  }

  getStatus() {
    const data = this.data;

    let status = null;

    if ((this.schema.status === undefined)
        || ((this.schema.status.status instanceof Extractable)
            && (this.schema.status.status.definitions.length === 0))) {
      if (data.Status === undefined) {
        return null;
      }
      if ((data.Status.Health !== undefined) && (data.Status.Health !== null)) {
        status = data.Status.Health;
      }
    } else {
      status = Item.extract(data, utils.pick(this.schema.status, "status"))?.status;
    }

    status = utils.mapHealthStatus(status);

    let msg = null;

    if (status === Status.UNKNOWN) {
      if (data?.Status?.State === "Enabled") {
        status = "OK";
      }
    } else if ((this.schema.status !== undefined)
        && ((this.schema.status.data instanceof Extractable)
            && (this.schema.status.data.definitions.length > 0))) {
      const extracted = Item.extract(data, utils.pick(this.schema.status, "data"))?.data;
      msg = extracted || null;
    }

    return {
      status: String(status).toLowerCase(),
      ...this.getBaseStatus(),
      ...((status !== Status.OK) && msg && { data: msg }),
    };
  }

  getStatusData() {
    if ((this.schema.statusData !== undefined)
        && ((this.schema.statusData instanceof Extractable)
            && (this.schema.statusData.definitions.length > 0))) {
      return Item.extract(this.data, this.schema.statusData);
    }

    const data = this.data;

    if (data.Status !== undefined) {
      let status = utils.tryExtract(
        data.Status,
        {
          status: [
            ["Health"],
            ["HealhRollUp"],
            ["HealhRollup"],
          ],
        }
      ).status;
      if (status === undefined) {
        if (data.Status?.State === "Enabled") {
          status = "OK";
        }
      }
      data.Status.nghs = String(utils.mapHealthStatus(status).toLowerCase());
    }

    return data.Status ?? null;
  }

  getLogs() {
    return this.data.logs ?? null;
  }

}