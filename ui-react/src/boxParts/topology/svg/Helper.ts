import { NodeSize as ObjectSize } from "../store/types";
import { DeviceProps, PortProps } from "./component/Basic";
type CalculateRedirect<T> = (baseHeight: number, baseWidth: number) => (data: T) => ObjectSize;

export const calculateNodeSize: CalculateRedirect<PortProps['connectionPoints']> = (baseHeight, baseWidth) => (connectionPoints) => {
  const numberOfConnections = connectionPoints.source >= connectionPoints.target ? connectionPoints.source : connectionPoints.target;

  return { height: baseHeight * numberOfConnections, width: baseWidth };
};

export const calculateDeviceSize: CalculateRedirect<DeviceProps['children']> = (baseHeight, baseWidth) => (ports) => {
  let height = baseHeight;
  ports.forEach(port => {
    const size = calculateNodeSize(baseHeight, baseWidth)(port.connectionPoints);
    height += size.height;
  })

  return { height, width: baseWidth };
};