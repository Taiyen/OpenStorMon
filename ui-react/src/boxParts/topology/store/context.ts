import { createContext, useContext } from "react";
import { useStore } from "zustand";
import { createTopologyStore, TopologyStatePublic } from "./store";

export type TopologyStore = ReturnType<typeof createTopologyStore>;

export const TopologyContext = createContext<TopologyStore>(undefined);

export const useTopologyStore = <T,>(selector: (state: TopologyStatePublic) => T): T => {
  const store = useContext(TopologyContext);

  if (!store)
    throw new Error('Missing TopologyStore.Provider in the tree');

  return useStore(store, selector);
};
