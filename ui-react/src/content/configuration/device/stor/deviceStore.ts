import { create } from 'zustand';
import { HostCfgItem } from '../ConfigurationTypes';

interface DeviceState {
  devices: HostCfgItem[];
  add: (device: HostCfgItem) => void;
  remove: (id: string) => void;
  replace: (device: HostCfgItem) => void;
  replaceStore: (devices: HostCfgItem[]) => void;
}

export const useDeviceStore = create<DeviceState>((set) => ({
  devices: [],
  add: (device) =>
    set((state) => ({
      devices: [...state.devices, device]
    })),
  remove: (id) =>
    set((state) => ({
      devices: state.devices.filter((device) => device.hostcfg_id !== id)
    })),
  replace: (device) =>
    set((state) => ({
      devices: state.devices.map((d) =>
        d.hostcfg_id === device.hostcfg_id ? device : d
      )
    })),
  replaceStore: (devices) => set({ devices }),
}));