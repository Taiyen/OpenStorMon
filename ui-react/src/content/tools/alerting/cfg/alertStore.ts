import { Key } from 'react';
import { create, StateCreator } from 'zustand';
import { AlertTableData } from '../AlertingTypes';
import { AlertGroupTableData } from './AlertingTable';

export class AlertTab {
  key: string;
  label: string;
  class: string;
  alertGroups: AlertGroupTableData[];
  expandRowKey: Key;
}

export interface AlertStore {
  alertTabs: AlertTab[];
  addTab: (tab: AlertTab) => void;
  removeTab: (id: string) => void;
  setRowKeyToExpand: (tabIndex: number, key: Key) => void;
  addGroup: (tabIndex: number, group: AlertGroupTableData) => void;
  removeGroup: (tabIndex: number, groupIndex: number) => void;
  mergeGroup: (tabIndex: number, group: AlertGroupTableData) => void;
  addAlert: (tabIndex: number, group: AlertGroupTableData, alert: AlertTableData) => void;
  removeAlert: (tabIndex: number, group: AlertGroupTableData, alertIndex: number) => void;
  replaceGroups: (tabIndex: number, groups: AlertGroupTableData[]) => void;
  replaceStore: (replacement: AlertTab[]) => void;
  setGroup: (tabIndex: number, group: AlertGroupTableData) => void;
}

const storeCreator: StateCreator<AlertStore> = (set) => ({
  alertTabs: [],

  addTab: (tab) => set((state) => ({
    alertTabs: [...state.alertTabs, tab]
  })),

  removeTab: (id) => set((state) => ({
    alertTabs: state.alertTabs.filter(tab => tab.key !== id)
  })),

  setRowKeyToExpand: (tabIndex, key) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) =>
      index === tabIndex ? { ...tab, expandRowKey: key } : tab
    )
  })),

  addGroup: (tabIndex, group) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) =>
      index === tabIndex
        ? { ...tab, alertGroups: [...tab.alertGroups, group] }
        : tab
    )
  })),

  removeGroup: (tabIndex, groupIndex) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) =>
      index === tabIndex
        ? {
          ...tab,
          alertGroups: tab.alertGroups.filter((_, idx) => idx !== groupIndex)
        }
        : tab
    )
  })),

  mergeGroup: (tabIndex, group) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) => {
      if (index !== tabIndex) return tab;
      const groupIndex = tab.alertGroups.findIndex(g => g.key === group.key);
      if (groupIndex === -1) return tab;

      return {
        ...tab,
        alertGroups: tab.alertGroups.map((g, idx) =>
          idx === groupIndex ? { ...group, touched: group.touched || g.touched } : g
        )
      };
    })
  })),

  addAlert: (tabIndex, group, alert) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) => {
      if (index !== tabIndex) return tab;
      const groupIndex = tab.alertGroups.findIndex(g => g.key === group.key);
      if (groupIndex === -1) return tab;

      return {
        ...tab,
        alertGroups: tab.alertGroups.map((g, idx) =>
          idx === groupIndex
            ? { ...g, alerts: [...g.alerts, alert] }
            : g
        )
      };
    })
  })),

  removeAlert: (tabIndex, group, alertIndex) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) => {
      if (index !== tabIndex) return tab;
      const groupIndex = tab.alertGroups.findIndex(g => g.key === group.key);
      if (groupIndex === -1) return tab;

      const currentGroup = tab.alertGroups[groupIndex];
      if (currentGroup.alerts.length < 2) {
        return {
          ...tab,
          alertGroups: tab.alertGroups.filter((_, idx) => idx !== groupIndex)
        };
      }

      return {
        ...tab,
        alertGroups: tab.alertGroups.map((g, idx) =>
          idx === groupIndex
            ? { ...g, alerts: g.alerts.filter((_, idx) => idx !== alertIndex) }
            : g
        )
      };
    })
  })),

  replaceGroups: (tabIndex, groups) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) =>
      index === tabIndex ? { ...tab, alertGroups: [...groups] } : tab
    )
  })),

  replaceStore: (replacement) => set(() => ({
    alertTabs: replacement
  })),

  setGroup: (tabIndex, group) => set((state) => ({
    alertTabs: state.alertTabs.map((tab, index) =>
      index === tabIndex
        ? {
          ...tab,
          alertGroups: tab.alertGroups.map(ag =>
            ag.key === group.key ? group : ag
          )
        }
        : tab
    )
  }))
});

export const useAlertLimitStore = create<AlertStore>(storeCreator);

export const useAlertAnomalyStore = create<AlertStore>(storeCreator);

export const useAlertPingStore = create<AlertStore>(storeCreator);

export const useAlertPredictionStore = create<AlertStore>(storeCreator);

export type AlertStoreHook = typeof useAlertLimitStore;