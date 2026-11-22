import { RedfishClient } from "./RedfishClient";
import { Item } from "./Item";
import * as utils from "./utils";

export class RedfishScraper {

  hostcfg_id: string;
  hw_type: string;
  client: RedfishClient;

  constructor (hostcfg_id, hw_type, client) {
    this.hostcfg_id = hostcfg_id;
    this.hw_type = hw_type;
    this.client = client;
  }

  async extract(schema, parent?) {
    /**
     * Returns array of item data.
     */
    const getItems = async (url, link) => {
      const ret = [];

      // handle items without explicit URL (eg. device)
      if (url === undefined && link === undefined) {
        return [{}]; // return single empty item data
      }

      let candidates = [];

      if (link !== undefined) {
        for (const l of utils.arrayify(link)) {
          const l2 = utils.getByPath(parent.data, l);
          for (const l3 of utils.arrayify(l2)) {
            const l4 = (l3 ?? {})["@odata.id"] ?? l3?.href ?? ((typeof l3 === "string") ? l3 : undefined);
            if (l4 !== undefined) {
              candidates.push(l4);
            }
          }
        }
      }

      if (url !== undefined) {
        for (const u of utils.arrayify(url)) {
          candidates.push(u);
        }
      }

      // handle items with missing data
      if (candidates.length === 0) {
        return null;
      }

      // handle relative paths
      candidates = candidates.map(
        (url) => url.startsWith("/")
            ? url
            : utils.combineUrls(parent.data["@odata.id"], url)
      )

      let data = null;
      for (const u of candidates) {
        data = await this.client.tryGetData(u);
        if (Object.keys(data).length > 0) {
          break;
        }
      }

      // user data selection
      if (schema.data) {
        try {
          const d = (typeof schema.data === "function")
              ? schema.data(data)
              : utils.getByPath(data, schema.data);
          if (!d) {
            throw new Error("Unknown failure");
          }
          data = d;
        } catch (err) {
          const dataStr = (typeof schema.data === "function") ? "custom function" : schema.data;
          this.client.logger.error(`Couldn't get data for ${schema.subsystem} (${dataStr}): ${err.message}`);
          return [];
        }
      }

      // iterate over members
      if (data.Members !== undefined) {
        for (const d of data.Members) {
          Object.assign(d, await this.client.tryGetData(d["@odata.id"]));
          ret.push(d);
        }
      } else if (Array.isArray(data)) {
        ret.push(...data);
      } else {
        ret.push(data); // single item data
      }

      return schema.filter
          ? ret.filter(schema.filter)
          : ret;
    };

    const extendItem = async (item, extensions) => {
      const ret: any = {...item};
      for (const extension of extensions) {
        const { key } = extension;

        ret[key] = {}; // initial value

        const urls = [];
        if (extension.url) {
          urls.push(...utils.arrayify(extension.url).map((url) => url.startsWith("/") ? url : utils.combineUrls(item["@odata.id"], url)));
        }
        if (extension.link) {
          const link = utils.getByPath(ret, extension.link, true);
          const url = (link ?? {})["@odata.id"] ?? link?.href;
          if (url !== undefined) {
            urls.push(url);
          }
        }

        // no URLs, function gets source data
        if (urls.length === 0 && extension.fn !== undefined) {
          try {
            ret[key] = await extension.fn(
              this.client,
              ret
            );
          } catch (err) {
            this.client.logger.error(`Couldn't execute custom extension for '${key}': ${err.message}`);
            ret[key] = {};
          }
          continue;
        }

        // function present, gets URL(s)
        if (extension.fn !== undefined) {
          try {
            ret[key] = await extension.fn(
              this.client,
              (urls.length === 1) ? urls[0] : urls
            );
          } catch (err) {
            this.client.logger.error(`Couldn't execute custom extension for '${key}': ${err.message}`);
            ret[key] = {};
          }
          continue;
        }

        // fetch data from URLs
        for (const url of urls) {
          ret[key] = await this.client.tryGetData(url);
          if (Object.keys(ret[key]).length > 0) {
            break;
          }
        }

        // fetch missing data in collection
        for (const m of ret[key]?.Members ?? []) {
          if (Object.keys(m).length > 1) {
            continue;
          }
          const url = m["@odata.id"] ?? m.href;
          Object.assign(m, await this.client.tryGetData(url));
        }
      }
      return ret;
    };

    const ret = [];
    const items = await getItems(schema.url, schema.link);
    if (items === null) {
      this.client.logger.error(`Couldn't get items for ${schema.subsystem} (${(parent?.data ?? {})["@odata.id"]}) due to missing data`);
      return [];
    }
    if (schema.extensions !== undefined) {
      for (const i in items) {
        items[i] = await extendItem(items[i], schema.extensions);
      }
    }
    for (const data of items) {
      const item = new Item(
        this.hostcfg_id,
        this.hw_type,
        schema,
        data,
        parent && parent.getItemId()
      );
      try {
        try {
          item.getItemId();
        } catch (err) {
          throw { idError: err };
        }

        const arch = item.getArch();
        if (arch.label === undefined || arch.label === null) {
          throw { labelError: item.data };
        };

        ret.push(item);
        for (const child of schema.children ?? []) {
          ret.push(...await this.extract(child, item));
        }
      } catch (err) {
        if (err.idError) {
          this.client.logger.error(`Couldn't get ID for '${data["@odata.id"]}' (${schema.subsystem}): ${err.idError.message}`);
          continue;
        }
        if (err.labelError) {
          this.client.logger.error(`Couldn't get label for '${data["@odata.id"]}' (${schema.subsystem}): ${JSON.stringify(err.labelError)}`);
          continue;
        }
        throw err;
      }
    }
    return ret;
  }

  async extractAll(schemas) {
    const ret = [];
    for (const schema of schemas) {
      ret.push(...(await this.extract(schema)));
    }
    this.addRecursiveParents(ret);
    const unique = this.removeDuplicites(ret);
    return unique;
  }

  private addRecursiveParents(items) {
    const parentsTable = {};
    for (const item of items) {
      const item_id = item.getItemId();
      parentsTable[item_id] = item.parents;
    }

    const getAllParents = (item_id, table, processed = undefined) => {
      if (processed === undefined) {
        processed = new Set<string>();
      }
      if (processed.has(item_id)) {
        return table[item_id];
      }
      const parents = table[item_id];
      const found = parents;
      for (const parent of parents) {
        const p = getAllParents(parent, table, processed);
        found.push(...p);
      }
      table[item_id] = [...new Set(found)];
      processed.add(item_id);
      return table[item_id];
    };

    const processed = new Set();
    for (const item_id in parentsTable) {
      getAllParents(item_id, parentsTable, processed);
    }

    for (const o of items) {
      const item_id = o.getItemId();
      o.parents = parentsTable[item_id];
    }
  }

  private removeDuplicites(items) {
    const processed = new Set();
    const ret = [];
    for (const d of items) {
      const item_id = d.getItemId();
      if (processed.has(item_id)) {
        continue;
      }
      processed.add(item_id);
      ret.push(d);
    }
    return ret;
  }

}