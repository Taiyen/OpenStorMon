import { create } from 'zustand';
import { sortCustomLinks } from 'src/content/tools/cmdb/customLinks/sortCustomLinks';
import { HostCfgItem } from '../ConfigurationTypes';

interface DeviceState {
  devices: HostCfgItem[];
  add: (device: HostCfgItem) => void;
  remove: (id: string) => void;
  replace: (device: HostCfgItem) => void;
  replaceStore: (devices: HostCfgItem[]) => void;
}

const withSortedLinks = (device: HostCfgItem): HostCfgItem => device.custom_links?.length ? { ...device, custom_links: sortCustomLinks(device.custom_links) } : device;

export const useDeviceStore = create<DeviceState>((set) => ({
  devices: [],
  add: (device) =>
    set((state) => ({
      devices: [...state.devices, withSortedLinks(device)]
    })),
  remove: (id) =>
    set((state) => ({
      devices: state.devices.filter((device) => device.hostcfg_id !== id)
    })),
  replace: (device) =>
    set((state) => ({
      devices: state.devices.map((d) =>
        d.hostcfg_id === device.hostcfg_id ? withSortedLinks(device) : d
      )
    })),
  replaceStore: (devices) => set({ devices: devices.map(withSortedLinks) }),
}));