/**
 * Ethernet Port Utilities for Tape Libraries
 * Shared functionality for processing ethernet port configurations across different tape library models
 */

export interface EthernetPortData {
  location?: string;
  macAddress?: string;

  // IPv4 Configuration
  ipv4Address?: string | null;
  ipv4Assignment?: 'static' | 'dynamic' | string;
  ipv4Gateway?: string | null;
  ipv4Primary?: string | null;
  ipv4Secondary?: string | null;
  ipv4Subnet?: string | null;

  // IPv6 Configuration
  ipv6Address?: string | null;
  ipv6DHCP?: string | null;
  ipv6Gateway?: string | null;
  ipv6Link?: string | null;
  ipv6PrefixLength?: string | null;
  ipv6Primary?: string | null;
  ipv6Secondary?: string | null;
  ipv6StatelessConfig?: string | null;
  ipv6Static?: string | null;

  // Enhanced location information
  frameId?: string;
  locationInfo?: any;
}

export interface EthernetPortConfiguration {
  timestamp: string;
  type: 'ethernet_port';
  location?: string;
  frameId?: string;
  locationInfo?: any;
  macAddress?: string;
  ipv4: {
    address?: string | null;
    assignment?: string;
    gateway?: string | null;
    subnet?: string | null;
    primaryDns?: string | null;
    secondaryDns?: string | null;
    enabled: boolean;
  };
  ipv6: {
    address?: string | null;
    gateway?: string | null;
    linkLocal?: string | null;
    prefixLength?: string | null;
    primaryDns?: string | null;
    secondaryDns?: string | null;
    dhcpEnabled: boolean;
    staticEnabled: boolean;
    statelessConfigEnabled: boolean;
    enabled: boolean;
  };
}

/**
 * Ethernet Port utilities class
 */
export class EthernetPortUtils {

  /**
   * Create standardized ethernet port configuration from raw port data
   */
  static createEthernetPortConfiguration(
    port: EthernetPortData,
    timestamp: string
  ): EthernetPortConfiguration {
    return {
      timestamp,
      type: 'ethernet_port',

      // Physical and network identification
      location: port.location,
      frameId: port.frameId,
      locationInfo: port.locationInfo,
      macAddress: port.macAddress,

      // IPv4 Configuration
      ipv4: {
        address: port.ipv4Address,
        assignment: port.ipv4Assignment,
        gateway: port.ipv4Gateway,
        subnet: port.ipv4Subnet,
        primaryDns: port.ipv4Primary,
        secondaryDns: port.ipv4Secondary,
        enabled: this.isEthernetConfigEnabled(port.ipv4Address)
      },

      // IPv6 Configuration
      ipv6: {
        address: port.ipv6Address,
        gateway: port.ipv6Gateway,
        linkLocal: port.ipv6Link,
        prefixLength: port.ipv6PrefixLength,
        primaryDns: port.ipv6Primary,
        secondaryDns: port.ipv6Secondary,
        dhcpEnabled: port.ipv6DHCP === 'enabled',
        staticEnabled: port.ipv6Static === 'enabled',
        statelessConfigEnabled: port.ipv6StatelessConfig === 'enabled',
        enabled: this.isEthernetConfigEnabled(port.ipv6Address)
      },

    };
  }

  /**
   * Process multiple ethernet ports into a configuration map
   */
  static processEthernetPorts(
    ports: EthernetPortData[],
    hostcfgId: string,
    timestamp: string
  ): Record<string, EthernetPortConfiguration> {
    const result: Record<string, EthernetPortConfiguration> = {};

    ports.forEach(port => {
      if (port.location) {
        const config = this.createEthernetPortConfiguration(port, timestamp);
        const portId = `${hostcfgId}_${port.location}`;
        result[portId] = config;
      }
    });

    return result;
  }

  /**
   * Check if ethernet configuration is enabled (not disabled or null)
   */
  private static isEthernetConfigEnabled(value: string | null | undefined): boolean {
    return value !== 'disabled' && value !== null && value !== undefined;
  }
}