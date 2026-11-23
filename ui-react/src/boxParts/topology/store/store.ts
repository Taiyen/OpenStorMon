import { TopologyRequestItem } from '@dto/pageResponse.dto';
import { create, StateCreator } from 'zustand';
import { apiSlice, ApiSlice, fetchTopologyData } from './slice/api';
import { sideMenuSlice, SideMenuSlice } from './slice/sideMenu';
import { summarySlice, SummarySlice } from './slice/summary';
import { setTopologyDataNewData, TopologySlice, topologySlice } from './slice/topology';

export type TopologyState = TopologySlice & ApiSlice & SideMenuSlice & SummarySlice & {
  reset: (data?: Partial<TopologyState>) => void;
  set: Parameters<StateCreator<TopologyState>>[0];
};

export type Slice<T> = StateCreator<TopologyState, [], [], T>;
export type TopologyStatePublic = { [K in keyof TopologyState as K extends `_${string}` ? never : K]: TopologyState[K] };
export type SlideHandle<T, R = void> = (value: T, set: Parameters<StateCreator<TopologyState>>[0], get: Parameters<StateCreator<TopologyState>>[1]) => R;

export const createTopologyStore = (topologies: TopologyRequestItem[]) => {
  const store = create<TopologyState>((...parm) => ({
    ...apiSlice(...parm),
    ...sideMenuSlice(topologies, ...parm),
    ...topologySlice(...parm),
    ...summarySlice(...parm),
    reset: data => {
      const [set, , store] = parm;
      set({
        ...store.getInitialState(),
        ...data
      });
    },
    set: parm[0]
  }));

  return store;
};

export const loadTopologyData = ({ setState, getState }: ReturnType<typeof createTopologyStore>) => {
  void fetchTopologyData(getState().topologies[0], setState, getState, setTopologyDataNewData(setState, getState));
  return () => getState()._abortController?.abort();
};

export default createTopologyStore;