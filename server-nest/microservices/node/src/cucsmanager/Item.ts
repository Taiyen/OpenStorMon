import * as utils from './utils';

import { Schema } from "./Schema";

export class Item {

  hostcfg_id: string;
  schema: Schema;
  dn: string;
  subsystem: string;
  data: any;
  parents: any;
  label: string;

  constructor (hostcfg_id, schema, dn, data) {
    this.hostcfg_id = hostcfg_id;
    this.schema = schema;
    this.dn = dn;
    this.subsystem = this.schema.subsystem;
    this.data = data;
    this.parents = null;

    if (this.subsystem === "device") {
      this.parents = [];
    }
  }

  addParent(parent, hashed?) {
    if (hashed === undefined) {
      hashed = true;
    }
    if (this.parents === null) {
      this.parents = [];
    }
    if (this.subsystem === "device") {
      return;
    }
    if (!hashed) {
      parent = utils.hash(utils.getItemId(this.hostcfg_id, parent));
    }
    this.parents.push(parent);
  }

  getDn() {
    return this.dn;
  }

  getInternalItemId () {
    if (this.subsystem === "device") {
      return this.hostcfg_id;
    }
    return utils.getItemId(this.hostcfg_id, this.dn);
  }

  getItemId() {
    if (this.subsystem === "device") {
      return this.hostcfg_id;
    }
    return utils.hash(this.getInternalItemId());
  }

  getArch() {
    if (this.parents === null) {
      throw new Error("Parents not set");
    }
    return {
      hostcfg_id: this.hostcfg_id,
      hw_type: "cucsmanager",
      item_id: this.getItemId(),
      subsystem: this.subsystem,
      parents: this.parents,
      label: (this.schema.label ?? ((_) => `${this.getDn()}`))(this.data),
    };
  }

  getPerf() {
    const data = (typeof this.schema.perf === "function")
        ? this.schema.perf(this.data)
        : this.data;
    const keys = (typeof this.schema.perf === "function")
        ? Object.keys(data)
        : this.schema.perf ?? [];
    const perfs = utils.filterObject(
      utils.tryNumberify(
        utils.pick(data, keys)
      ),
      (value) => (typeof value === "number")
    );
    return {
      [this.subsystem]: perfs,
    };
  }

  getConf() {
    const data = (typeof this.schema.conf === "function")
        ? this.schema.conf(this.data)
        : this.data;
    const keys = (typeof this.schema.conf === "function")
        ? Object.keys(data)
        : this.schema.conf ?? [];
    const conf = utils.tryNumberify(
      utils.pick(data, keys)
    );
    return conf;
  }

  getStatus() {
    const sensorThresholdStatus = {
      ok: [
        "ok",
      ],
      warning: [
        "upper-non-critical",
        "lower-non-critical",
      ],
      error: [
        "upper-critical",
        "upper-non-recoverable",
        "lower-critical",
        "lower-non-recoverable",
      ],
      unknown: [
        "unknown",
      ],
      ignored: [
        "not-supported",
      ],
    };
    const statuses = {
      operStatus: {
        ok: [
          "operable",
        ],
        warning: [
          "powered-off",
          "voltage-problem",
          "thermal-problem",
          "performance-problem",
          "accessibility-problem",
          "bios-post-timeout",
          "malformed-fru",
          "backplane-port-problem",
          "chassis-intrusion",
          "non-optimal",
          "unsupported-config",
          "fabric-conn-problem",
          "fabric-unsupported-conn",
          "equipment-problem",
          "decomissioning",
          "chassis-limit-exceeded",
          "upgrade-problem",
          "peer-comm-problem",
          "link-activate-blocked",
        ],
        error: [
          "non-optimal-severe",
          "degraded",
          "post-failure",
        ],
        unknown: [
          "unknown",
          "identity-unestablishable",
        ],
        ignored: [
          "power-problem",
          "removed",
          "disabled",
          "config",
          "not-supported",
          "discovery",
          "discovery-failed",
          "identify",
          "auto-upgrade",
        ],
      },
      perf: sensorThresholdStatus,
      thermal: sensorThresholdStatus,
      voltage: sensorThresholdStatus,
      power: {
        ok: [
          "on",
          "ok",
          "online",
        ],
        warning: [
          "offline",
        ],
        error: [
          "failed",
          "error",
          "degraded",
        ],
        unknown: [
          "offduty",
          "off",
          "unknown",
          "test",
        ],
        ignored: [
          "not-supported",
          "power-save",
        ],
      },
    };
    const statusOrder = ["ignored", "unknown", "ok", "warning", "error"];
    const table: Record<string, string> = {};
    let worst = -1;
    for (const key in statuses) {
      if (this.data[key] === undefined) {
        continue;
      }
      const st = this.data[key];
      for (const i in statusOrder) {
        const t = statusOrder[i];
        if (statuses[key][t]?.includes(st)) {
          table[key] = t;
          if (Number(i) > worst) {
            worst = Number(i);
          }
          break;
        }
      }
    }
    if (worst === -1) {
      return null;
    }
    return {
      status: statusOrder[worst],
      // TODO message
    };
  }

  getStatusData() {
    // TODO
    return null;
  }

  getHWInv() {
    // TODO
    return {};
  }

}