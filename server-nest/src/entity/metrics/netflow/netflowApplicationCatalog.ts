// Fixed, known-in-advance service list for the "Application" tab — typical
// traffic on an enterprise corporate LAN, NOT a dynamic top-N-by-volume
// ranking (the old bespoke Application tab did that; dropped because it
// needs a per-request query and can't back a fixed item_ids list the way
// Flow Count/Bandwidth/Throughput/Protocol already do). Shared between the
// collector (netflow-collector/main.ts, classifies each flow into one of
// these ids) and the menu (NetflowTraffic.ts, lists all ids for
// TabFactory) so the two can't drift apart — unlike PROTOCOL_GROUP_IDS,
// which is small enough that both sides plus the migration just duplicate
// it inline. The migration (1789200000000-Netflow) still keeps its own
// inline id+label copy, matching every other migration in this codebase
// never importing application code.
export type ProtocolGroup = 'tcp' | 'udp' | 'icmp' | 'other';

export interface ApplicationCatalogEntry {
  port: number;
  protocol: 'tcp' | 'udp';
  id: string;
  label: string;
}

export const APPLICATION_CATALOG: ApplicationCatalogEntry[] = [
  // Web
  { port: 80,    protocol: 'tcp', id: 'netflow_app_http',            label: 'HTTP' },
  { port: 443,   protocol: 'tcp', id: 'netflow_app_https',           label: 'HTTPS' },
  { port: 8080,  protocol: 'tcp', id: 'netflow_app_http_alt',        label: 'HTTP-Alt' },
  { port: 443,   protocol: 'udp', id: 'netflow_app_quic',            label: 'QUIC' },
  { port: 3128,  protocol: 'tcp', id: 'netflow_app_http_proxy',      label: 'HTTP-Proxy' },
  // DNS
  { port: 53,    protocol: 'tcp', id: 'netflow_app_dns_tcp',         label: 'DNS-TCP' },
  { port: 53,    protocol: 'udp', id: 'netflow_app_dns',             label: 'DNS' },
  // Directory / auth
  { port: 389,   protocol: 'tcp', id: 'netflow_app_ldap',            label: 'LDAP' },
  { port: 636,   protocol: 'tcp', id: 'netflow_app_ldaps',           label: 'LDAPS' },
  { port: 88,    protocol: 'tcp', id: 'netflow_app_kerberos_tcp',    label: 'Kerberos' },
  { port: 88,    protocol: 'udp', id: 'netflow_app_kerberos_udp',    label: 'Kerberos' },
  { port: 3268,  protocol: 'tcp', id: 'netflow_app_ldap_gc',         label: 'LDAP-GC' },
  { port: 464,   protocol: 'tcp', id: 'netflow_app_kerberos_pwd',    label: 'Kerberos-Password' },
  { port: 1812,  protocol: 'udp', id: 'netflow_app_radius',          label: 'RADIUS' },
  // File sharing
  { port: 445,   protocol: 'tcp', id: 'netflow_app_smb',             label: 'SMB' },
  { port: 139,   protocol: 'tcp', id: 'netflow_app_netbios_ssn',     label: 'NetBIOS-SSN' },
  { port: 137,   protocol: 'udp', id: 'netflow_app_netbios_ns',      label: 'NetBIOS-NS' },
  { port: 2049,  protocol: 'tcp', id: 'netflow_app_nfs',             label: 'NFS' },
  { port: 21,    protocol: 'tcp', id: 'netflow_app_ftp',             label: 'FTP' },
  { port: 20,    protocol: 'tcp', id: 'netflow_app_ftp_data',        label: 'FTP-Data' },
  // Remote access
  { port: 22,    protocol: 'tcp', id: 'netflow_app_ssh',             label: 'SSH' },
  { port: 3389,  protocol: 'tcp', id: 'netflow_app_rdp',             label: 'RDP' },
  { port: 5900,  protocol: 'tcp', id: 'netflow_app_vnc',             label: 'VNC' },
  { port: 5985,  protocol: 'tcp', id: 'netflow_app_winrm',           label: 'WinRM' },
  { port: 5986,  protocol: 'tcp', id: 'netflow_app_winrm_ssl',       label: 'WinRM-SSL' },
  { port: 23,    protocol: 'tcp', id: 'netflow_app_telnet',          label: 'Telnet' },
  // Mail
  { port: 25,    protocol: 'tcp', id: 'netflow_app_smtp',            label: 'SMTP' },
  { port: 587,   protocol: 'tcp', id: 'netflow_app_smtp_submission', label: 'SMTP-Submission' },
  { port: 465,   protocol: 'tcp', id: 'netflow_app_smtps',           label: 'SMTPS' },
  { port: 110,   protocol: 'tcp', id: 'netflow_app_pop3',            label: 'POP3' },
  { port: 995,   protocol: 'tcp', id: 'netflow_app_pop3s',           label: 'POP3S' },
  { port: 143,   protocol: 'tcp', id: 'netflow_app_imap',            label: 'IMAP' },
  { port: 993,   protocol: 'tcp', id: 'netflow_app_imaps',           label: 'IMAPS' },
  // Databases
  { port: 1433,  protocol: 'tcp', id: 'netflow_app_mssql',           label: 'MSSQL' },
  { port: 3306,  protocol: 'tcp', id: 'netflow_app_mysql',           label: 'MySQL' },
  { port: 5432,  protocol: 'tcp', id: 'netflow_app_postgresql',      label: 'PostgreSQL' },
  { port: 1521,  protocol: 'tcp', id: 'netflow_app_oracle',          label: 'Oracle' },
  { port: 27017, protocol: 'tcp', id: 'netflow_app_mongodb',         label: 'MongoDB' },
  { port: 6379,  protocol: 'tcp', id: 'netflow_app_redis',           label: 'Redis' },
  // Infra / management
  { port: 161,   protocol: 'udp', id: 'netflow_app_snmp',            label: 'SNMP' },
  { port: 162,   protocol: 'udp', id: 'netflow_app_snmp_trap',       label: 'SNMP-Trap' },
  { port: 514,   protocol: 'udp', id: 'netflow_app_syslog',          label: 'Syslog' },
  { port: 123,   protocol: 'udp', id: 'netflow_app_ntp',             label: 'NTP' },
  { port: 67,    protocol: 'udp', id: 'netflow_app_dhcp_server',     label: 'DHCP-Server' },
  { port: 68,    protocol: 'udp', id: 'netflow_app_dhcp_client',     label: 'DHCP-Client' },
  { port: 69,    protocol: 'udp', id: 'netflow_app_tftp',            label: 'TFTP' },
  { port: 6443,  protocol: 'tcp', id: 'netflow_app_k8s_api',         label: 'Kubernetes-API' },
  // VPN / tunneling
  { port: 500,   protocol: 'udp', id: 'netflow_app_ipsec_ike',       label: 'IPsec-IKE' },
  { port: 4500,  protocol: 'udp', id: 'netflow_app_ipsec_natt',      label: 'IPsec-NAT-T' },
  { port: 1194,  protocol: 'udp', id: 'netflow_app_openvpn',         label: 'OpenVPN' },
  { port: 51820, protocol: 'udp', id: 'netflow_app_wireguard',       label: 'WireGuard' },
  { port: 5060,  protocol: 'udp', id: 'netflow_app_sip',             label: 'SIP' },
];

// Catch-all for anything not in APPLICATION_CATALOG, bucketed by the same
// protocolGroup() classifier the Protocol tab uses. Labels follow the
// "<category>/<protocol>" order (matching the port-then-protocol
// convention elsewhere) so both read consistently — never a
// dynamically-created per-port bucket, so cardinality stays fixed
// regardless of what actually appears on the wire.
export const APPLICATION_FALLBACK_IDS: Record<ProtocolGroup, string> = {
  tcp: 'netflow_app_other_tcp',
  udp: 'netflow_app_other_udp',
  icmp: 'netflow_app_other_icmp',
  other: 'netflow_app_other',
};

export const APPLICATION_FALLBACK_LABELS: Record<ProtocolGroup, string> = {
  tcp: 'Other/TCP',
  udp: 'Other/UDP',
  icmp: 'Other/ICMP',
  other: 'Other',
};
