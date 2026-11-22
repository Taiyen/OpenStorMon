import { Layer, Tab, TopologyBox, TopologyConnection, TopologyGroup, TopologyItem, TopologyRequest, TopologyRequestItem } from "@dto/pageResponse.dto";
import { AxiosResponse } from "axios";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import { StateCreator } from "zustand";
import { Slice, TopologyState } from "../store";
import { getTopologyTypeString } from "./sideMenu";
import { DeviceRef, isDevice, isGroupGuard, isLeaf } from "../types";
// import * as debugData from "../../api/debug.json";

export interface ApiSlice {
  isLoading: boolean;
  isError: boolean;
  apiData: TopologyBox;
  _abortController: AbortController;
}

export const apiSlice: Slice<ApiSlice> = () => ({
  apiData: {
    type: undefined,
    connections: [],
    groups: [],
    layouts: [],
    limit: undefined,
    schema: 'default'
  },
  isLoading: true,
  isError: false,
  _abortController: undefined,
});

type CallBack = (data: TopologyBox) => void;
export const fetchTopologyData = (requestItem: TopologyRequestItem, set: Parameters<StateCreator<TopologyState>>[0], get: Parameters<StateCreator<TopologyState>>[1], callBack: CallBack) => {
  const { label, ...requestData } = requestItem;
  get()._abortController?.abort();
  const abortController = new AbortController();
  set(state => ({
    isLoading: true,
    _abortController: abortController,
    topologiesSelectProps: {
      ...state.topologiesSelectProps,
      value: getTopologyTypeString(requestItem),
    }
  }));

  return postTopologyRequest(requestData, abortController.signal).then(
    data => {
      // const apiCorrectedData = apiDataCorrector({ data: debugData } as any);
      const apiCorrectedData = apiDataCorrector(data);
      console.tag('API_CORRECTION', "Corrected data", apiCorrectedData);
      const { reset, topologiesSelectProps } = get();
      reset({
        isError: false,
        isLoading: false,
        topologiesSelectProps,
      });

      if (data.data.data.content[0].layouts)
        set({
          layoutSelectProps: {
            options: data.data.data.content[0].layouts.map(l => ({ value: l.label, label: l.label })).sort((a, b) => GLOB.naturalSort(a.label, b.label)),
            value: data.data.data.content[0].layouts.find(l => l.default).label || data.data.data.content[0].layouts[0].label
          }
        });

      if (!apiCorrectedData) { // incorrect BE data
        set({ isError: true });
        return;
      }

      const isFabric = apiCorrectedData.groups.length == 1 && !(SECOND_LEVEL_DEFAULT as readonly string[]).includes(apiCorrectedData.groups[0].type);
      set({ isFabric });
      callBack(apiCorrectedData);
      return data;
    },
    reason => {
      if (abortController.signal.aborted)
        return;

      Log.error('Failed to get Topology data', reason);
      set({
        isLoading: false,
        apiData: {
          schema: 'default',
          type: undefined,
          connections: [],
          groups: [],
          layouts: [],
          limit: undefined
        }
      });
    }
  );
};

export const SECOND_LEVEL_DEFAULT = ['server', 'host', 'cluster', 'volumegroup', 'vcenter'] as const;
const postTopologyRequest = (requestData: TopologyRequest, signal: AbortSignal) => postApi<{ data: Tab<TopologyBox>; }, TopologyRequest>('/api/menu/v1/topology', requestData, { signal });
const apiDataCorrector = ({ data: { data: { content: [data] } } }: AxiosResponse<{ data: Tab<TopologyBox>; }, TopologyRequest>): TopologyBox => {
  console.tag('API_CORRECTION', 'Data from API', data);
  data.groups = data.groups.filter(group => {
    if (!group.children.length) {
      console.tag('API_CORRECTION', `${group.type}: No data`);
      return false;
    }

    return true;
  });

  if (!data.groups.length || !data.connections.length) {
    console.tag('API_CORRECTION', "No correct data!");
    return;
  }

  // ?
  // data.order = data.groups.map(g => [g.type]);

  // standardization of data structure
  function dataCorrection(obj: TopologyGroup & { id?: string; } | TopologyItem, firstLevel = false) {
    if (!obj.id)
      obj.id = obj.label;

    if (isGroupGuard(obj)) {
      obj.id = obj.type;
      if (!obj.children.length)
        return;

      if (isLeaf(obj.children[0]) && firstLevel) { // e.g. datastore
        for (const ch of obj.children) {
          ch.children = [{ ...ch, id: ch.id }];
          ch.id = ch.id;
          delete ch.wwn; // TODO: necessary?
        }
      }
    }
  }

  for (const group of data.groups)
    dataCorrection(group, true);

  if (data.groups.length > 1 || (SECOND_LEVEL_DEFAULT as readonly string[]).includes(data.groups[0].type) && data.groups.length == 1)
    return data;

  const result = makeHwTypeMap({
    connections: data.connections,
    groups: data.groups,
    layout: [[data.groups[0].type]]
  });

  const newGroups: typeof data.groups = result.map((_, indx) => ({
    ...data.groups[0],
    label: data.groups[0].label,
    id: `${data.groups[0].type}-${indx}`,
    type: `${data.groups[0].type}-${indx}`,
    children: []
  }));

  const newConnections: TopologyConnection[] = [];
  function getClmIndex(id: string) {
    for (let i = 0; i < result.length; i++) {
      if (result[i][0].children.some(child => child == id))
        return i;
    }

    return -1;
  }

  function isConnectAble({ item: sourceDevice }: DeviceRef, { item: targetDevice }: DeviceRef): [connectAble: boolean, sourceClm: number, targetClm: number] | [connectAble: boolean] {
    if (!isGroupGuard(sourceDevice) && !isGroupGuard(targetDevice)) {
      const sourceClm = getClmIndex(sourceDevice.id);
      const targetClm = getClmIndex(targetDevice.id);

      if (sourceClm == -1 || targetClm == -1 || sourceClm !== targetClm + 1 && targetClm !== sourceClm + 1)
        return [false];

      return [true, sourceClm, targetClm];
    }

    return [false];
  }

  const deviceTmp: Record<string, DeviceRef> = {};
  function getDeviceRef(leafId: string) {
    if (deviceTmp[leafId])
      return deviceTmp[leafId];

    const device = getDeviceFromLeafId(data.groups[0], leafId);
    deviceTmp[leafId] = device;

    return device;
  }

  function addDeviceToGroup(device: DeviceRef, groupIndx: number) {
    const isDeviceAlreadyIn = newGroups[groupIndx].children.some(child => {
      if (!isGroupGuard(device.item)) {
        return child.id == device.item.id;
      }

      // The device is invalid. Pretend that it is already in a group.
      return true;
    });

    if (isDeviceAlreadyIn)
      return;

    newGroups[groupIndx].children.push(device.item as TopologyItem);
  }

  const keepWwns: string[] = [];
  for (const conn of data.connections) {
    const sourceDevice = getDeviceRef(conn.sourceId), targeteDevice = getDeviceRef(conn.destinationId);
    const [connectAble, sourceClm, targetClm] = isConnectAble(sourceDevice, targeteDevice);
    if (!connectAble) {
      continue;
    }

    // ! HOTFIX later use array to filer device/ports without connection
    keepWwns.push(conn.destinationId, conn.sourceId);
    newConnections.push({
      ...conn,
      sourceType: `${data.groups[0].type}-${sourceClm}`,
      destinationType: `${data.groups[0].type}-${targetClm}`,
    });

    addDeviceToGroup(sourceDevice, sourceClm);
    addDeviceToGroup(targeteDevice, targetClm);
  }

  // * It only except group-device-port depth!
  const filterGroup = (devices: TopologyItem[]): TopologyItem[] => {
    const filteredDevices: TopologyItem[] = [];

    for (const device of devices) {
      const ports = device.children.filter(port => keepWwns.includes(port.id));
      if (!ports.length)
        continue;

      filteredDevices.push({ ...device, children: ports });
    }

    return filteredDevices;
  };

  const originalType = data.groups[0].type;
  const splitLayer = (layer: Layer): Layer[] =>
    (typeof layer === 'string' ? layer : layer.type) !== originalType
      ? [layer]
      : newGroups.map<Layer>(g => typeof layer === 'string' ? g.type : { type: g.type, nest: layer.nest });

  const layouts = data.layouts?.map(l => ({ ...l, layout: l.layout.flatMap(splitLayer) }));

  return {
    ...data,
    layouts,
    connections: newConnections,
    groups: newGroups.map(g => ({ ...g, children: filterGroup(g.children) }))
  };
};

interface ObjectsByWWn { group: TopologyGroup, device: TopologyItem, port: TopologyItem; };
export const getObjectsByTypeAndWwnFromData = (groups: TopologyGroup[]) => (conn: TopologyConnection) => (wwnType: 'destinationId' | 'sourceId'): ObjectsByWWn => {
  const group = groups.find(findGroupType(wwnType === 'destinationId' ? conn.destinationType : conn.sourceType));
  for (const device of group.children) {
    for (const port of device.children) {
      if (port.id !== conn[wwnType])
        continue;

      return { group, device, port };
    }
  }
};

export const findGroupType = (groupType: string): Parameters<TopologyGroup[]['find']>[0] => group => group.type === groupType;
export interface HwMap { cls: string, children?: string[]; };
const isConnectedToSameClass = (type: string) => (conn: TopologyConnection) => {
  return conn.destinationType == type && conn.destinationType == conn.sourceType;
};

function makeHwTypeMap({ groups, layout, connections }: Pick<TopologyBox, 'connections' | 'groups'> & { layout: string[][]; }): HwMap[][] {
  const getObjectsByTypeAndWwn = getObjectsByTypeAndWwnFromData(groups);

  // column - class - devices
  const hwTypeMap: HwMap[][] = [];

  for (let columnIndx = 0; columnIndx < layout.length; ++columnIndx) {
    let additionalColumns: typeof hwTypeMap = [];
    const column: HwMap[] = [];
    layout[columnIndx].forEach(cls => {
      if (!connections.some(isConnectedToSameClass(cls))) {
        column.push({ cls });
        return;
      }

      // assumption: if any class should be divided into multiple columns, then these columns will follow each other
      // In the future, it will be necessary for additional devices to be present in api data order as well. Otherwise, there is no way to distinguish folding.
      const typesOnLeft: HwMap[] = [];
      hwTypeMap.forEach(col => {
        col.forEach(c => {
          const cls = typesOnLeft.find(({ cls }) => cls == c.cls);
          if (cls)
            cls.children.push(...c.children);

          typesOnLeft.push(c);
        });
      });

      const typesOnRight = [];
      for (let i = layout.length - 1; i > columnIndx; ++i)
        typesOnRight.push(...layout[i].map(cls => cls));

      const connectionsOfClass = [...connections.filter(conn => conn.destinationType == cls && conn.sourceType == cls)];
      const addedDevices: string[] = [];
      let deviceMap: string[][] = [];
      connectionsOfClass.forEach(conn => {
        const getObjectsByWwn = getObjectsByTypeAndWwn(conn);
        const source = getObjectsByWwn('sourceId');
        const destination = getObjectsByWwn('destinationId');
        if (addedDevices.includes(source.device.id) && addedDevices.includes(destination.device.id))
          return;

        if (!addedDevices.includes(source.device.id) && !addedDevices.includes(destination.device.id)) {
          if (deviceMap[0]) {
            deviceMap[0].push(source.device.id);
            deviceMap[1].push(destination.device.id);
          } else {
            deviceMap.push([source.device.id], [destination.device.id]);
          }

          addedDevices.push(source.device.id, destination.device.id);
          return;
        }

        // add destination
        if (addedDevices.includes(source.device.id) && !addedDevices.includes(destination.device.id)) {
          let colIndex = 0;
          for (let i = 0; i < deviceMap.length; ++i) {
            if (deviceMap[i].includes(source.device.id)) {
              colIndex = i + 1;
              break;
            }
          }

          if (deviceMap[colIndex]) {
            deviceMap[colIndex].push(destination.device.id);
          } else {
            deviceMap.push([destination.device.id]);
          }

          addedDevices.push(destination.device.id);

          return;
        }

        // add source
        let colIndex = 0;
        for (let i = 0; i < deviceMap.length; ++i) {
          if (deviceMap[i].includes(destination.device.id)) {
            colIndex = i - 1;
            break;
          }
        }

        if (colIndex < 0)
          deviceMap = [[source.device.id], ...deviceMap];
        else
          deviceMap[colIndex].push(source.device.id);

        addedDevices.push(source.device.id);
      });

      deviceMap.forEach((children, i) => {
        if (additionalColumns[i]) {
          additionalColumns[i].push({ cls, children });
          return;
        }

        additionalColumns.push([{ cls, children }]);
      });
    });

    if (additionalColumns.length) {
      additionalColumns[0].forEach(cls => {
        column.push(cls);
      });
    }

    hwTypeMap.push(column);
    if (additionalColumns.length) {
      additionalColumns = additionalColumns.splice(1, additionalColumns.length);
      hwTypeMap.push(...additionalColumns);
    }
  }

  return hwTypeMap;
}

function getDeviceFromLeafId(group: TopologyGroup, id: string) {
  function jsonFormObj(obj: TopologyGroup | TopologyItem, nestId: string[]): DeviceRef | undefined {
    if (isDevice(obj)) {
      const objId = 'id' in obj ? obj.id : obj.type;
      if (obj.children.some(ch => ch.id === id))
        return { item: obj, nestId: [...nestId, objId] };

      return;
    }

    if (isGroupGuard(obj)) {
      for (const child of obj.children) {
        const found = jsonFormObj(child, [...nestId, obj.type]);

        if (found)
          return found;
      }

      return;
    }

    const nestProp: keyof TopologyItem = 'groups' in obj ? 'groups' : 'children'; // keyof TopologyItem => just to ensure keys exists in interface
    const newNestId = [...nestId, obj.id];
    for (const child of obj[nestProp]) {
      const found = jsonFormObj(child, newNestId);

      if (found)
        return found;
    }
  }

  return jsonFormObj(group, []);
}