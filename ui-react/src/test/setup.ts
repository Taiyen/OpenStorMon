// Vitest's setup file (config.vitest.ts setupFiles), loaded before any test module: the tests run in Node, which has
// no browser storage, yet the app reads the theme and the chat its history from it. An in-memory stand-in for each.

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

const scope = globalThis as unknown as { localStorage?: Storage; sessionStorage?: Storage };
scope.localStorage ??= memoryStorage();
scope.sessionStorage ??= memoryStorage();
