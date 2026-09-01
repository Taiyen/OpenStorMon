
export enum CacheKeys {
    HEALTH_STATUS = "health_status",
    MIRROR = "mirror",
    SNAPSHOTS = "snapshots",
    LICENSE = "license",
    HS_OBJECT_ITEMS = "hs_object_items"
}

export class CacheItem<T> {
    value: T;
    interval: NodeJS.Timeout;
    onInterval: () => Promise<any>;

    constructor(value: T, ttl: number, onInterval: () => Promise<any>) {
        this.value = value;
        this.onInterval = onInterval;
        this.interval = setInterval(() => {
            this.onInterval().then(val => {
                if (val) {
                    this.value = val;
                }
            });
        }, ttl);
    }

    cancelTimeout() {
        clearTimeout(this.interval);
        this.interval = null;
    }
    setValue(value: T) {
        this.value = value;
        return this;
    }
}

export class Cache<K, V> {
    private cache: Map<K, any>;

    constructor() {
        this.cache = new Map<K, V>();
    }

    set(key: K, value: V): void {
        // If the item already exists, cancel the existing interval

        // Add the new item to the cachew
        this.cache.delete(key);
        this.cache.set(key, value);
    }

    /*cancelInterval(key: K){
        if (this.cache.has(key)) {
            this.cache.get(key)?.cancelTimeout();
        }
    }*/

    get(key: K): any | undefined {
        return this.cache.get(key);
    }

    update(key: K, value: V) {
        this.cache.delete(key);
        this.cache.set(key, value);
    }

    getValue(key: K): V | undefined {
        return this.cache.get(key);
    }

    delete(key: K): void {
        const cacheItem = this.cache.delete(key);
        /*if (cacheItem) {
            cacheItem.cancelTimeout();
            this.cache.delete(key);
        }*/
    }

    /*clear(): void {
        this.cache.forEach((item) => item.cancelTimeout());
        this.cache.clear();
    }/*/
}


export const createGlobalTaskCache = () => {
    global.taskCache = null;
    return global.taskCache = new Cache<string, any>();
};

export const getGlobalTaskCache = (): Cache<string, any> => { return global.taskCache; };