import React from "react";

interface Change {
  version: string;
  content: React.ReactElement;
}

/**
 * Array ordered by version
 */
export const CHANGES: Change[] = [
  {
    version: '2.4',
    content: <div>
      <h2>2.4.0</h2>

      <h4>Support for new technologies</h4>
      <ul>
        <li><b>Server</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/server/monitoring/Huawei-FusionCompute/Huawei-FusionCompute-monitoring.php">Huawei FusionCompute</a></li>
          </ul>
          <br />
        </li>

        <li><b>Server Processor</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/Server-service-procesor-monitoring.php#DellOpenManage">Dell OpenManage</a></li>
            <li><a target="_blank" href="https://xormon.com/Server-service-procesor-monitoring.php#Supermicro">Supermicro BMC</a></li>
            <li><a target="_blank" href="https://xormon.com/Server-service-procesor-monitoring.php#CiscoUCS">Cisco UCS</a></li>
          </ul>
          <br />
        </li>


        <li><b>Storage</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#HitachiOpsCenter">Hitachi Ops Center</a></li>
            <li><a target="_blank" href="https://xormon.com/storage/monitoring/Cloudian/Cloudian-monitoring.php">Cloudian</a></li>
            <li><a target="_blank" href="https://xormon.com/storage/monitoring/iXsystems/FreeNAS-TrueNAS-monitoring.php#SCALE">TrueNAS SCALE</a></li>
          </ul>
          <br />
        </li>

        <li><b>LAN</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/LAN-performance-monitoring.php#HPEJuniper">HPE Juniper</a></li>
            <li><a target="_blank" href="https://xormon.com/LAN-performance-monitoring.php#F5BigIP">F5 Big-IP</a></li>
            <li><a target="_blank" href="https://xormon.com/LAN-performance-monitoring.php#PaloAlto">Palo Alto</a></li>
          </ul>
          <br />
        </li>

        <li><b>Tape</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#Cybernetics">Cybernetics ISAN VTL</a></li>
          </ul>
        </li>
      </ul>

      <h4>Major feature enhancements</h4>
      <ul>
        <li><a target="_blank" href="https://xormon.com/OpenTelemetry-monitoring.php">OpenTelemetry</a> exporter</li>
        <li><a target="_blank" href="https://xormon.com/AI.php">AI chat</a>: significantly enhanced</li>
        <li>Oracle DB: <a target="_blank" href="https://xormon.com/database/monitoring/Oracle-DB/Oracle-monitoring-XorMon-240.php">substantial enhancements and optimizations</a></li>
        <li><a target="_blank" href="https://xormon.com/Topology.php">Topology</a>: noticeably enhanced with the preview panel</li>
        <li>LAN: <a target="_blank" href="https://xormon.com/LAN-NetFlow.php">NetFlow / sFlow</a> support</li>
      </ul>

      <h4>Other feature enhancements</h4>
      <ul>
        <li><b>Server</b>
          <ul>
            <li>RHV/OLVM/oVirt: NIC utilization and drop graphs, VM counts in totals</li>
            <li>RHV/OLVM/oVirt: Topology added</li>
            <li>Linux: Topology added (physical SAN and logical server x volume)</li>
            <li>VMware has consolidated the vCenter and Cluster Total menus, grouping tabs under subtabs</li>
            <li>Windows: <a target="_blank" href="https://xormon.com/Windows-Topology.php">Topology</a> added (physical SAN and logical server vrs storage volume)</li>
            <li>XenServer / XCP-ng: Topology added</li>
            <li>Nutanix: host network throughput, memory usage %, host and VM NIC tables (Nutanix API v4)</li>
          </ul>
          <br />
        </li>
        <li><b>OS Agent</b>
          <ul>
            <li>XorMon agent:
              <ul>
                <li><a target="_blank" href="https://xormon.com/install-agent.php#AIX-XorMon">XorMon AIX agent</a> has been released</li>
                <li><a target="_blank" href="https://xormon.com/Process-list-snapshot.php">Process list snapshot</a> in new tab 'PS Snap' (once an hour, one week retention)</li>
                <li>Process "ps -ef" collector when a CPU alert threshold is reached</li>
              </ul>
            </li>
            <li>Solaris agent: Error log implemented</li>
            <li>Disk multipath error-based alerting was added</li>
            <li>New OS agent health status dashboard: UI &#10145; Dashboard &#10145; Health Status &#10145; OS agent</li>
            <li>Multipath topology</li>
            <br />
          </ul>

        </li>
        <li><b>Storage</b>
          <ul>
            <li>NetApp new metrics (tabs):
              <ul>
                <li>CIFS shares</li>
                <li>CIFS sessions</li>
                <li>NFS export policies</li>
                <li>NFS sessions</li>
                <li>Quotas with usage for Qtrees</li>
                <li>Mount path column in the Volume tab</li>
              </ul>
            </li>
            <li>Dell EMC PowerMAX / VMAX:
              <ul>
                <li>Volume (T-DEV) capacity added</li>
                <li><a target="_blank" href="https://xormon.com/copyservices-monitoring.php">Mirroring</a> support</li>
                <li>Mapping added: Pool &#10145; Volume, and Volume &#10145; T-DEV</li>
                <li>Replication lag monitoring (IO, Data, Cycle Time, RDF Response, Time Write Pending)</li>
                <li>Configuration tables added: T-DEV and volume details</li>
                <li>Mixed SRP (FBA/CKD) support added</li>
                <li>WWN information added: T-DEV (WWN) and Hosts (WWN)</li>
                <li>Backup IP support for data collection – backup IP used when instance switches from active to passive mode</li>
                <li>Added used_capacity_before_reduction for volumes in DRP Pools</li>
              </ul>
            </li>
            <li>Dell EMC Unity new metrics:
              <ul>
                <li>SMB (CIFS) and NFS protocol latency per Storage Processor — total, read and write — on the Node pages</li>
                <li>Filesystem latency (client response time) — total, read and write</li>
                <li>NAS server and NAS pool latency — total, read and write — aggregated from their file systems</li>
                <li>Write cache dirty data on the Node pages</li>
              </ul>
            </li>
            <li>IBM DS8000:
              <ul>
                <li>Data collection for pool virtual capacity fixed</li>
                <li>Separate physical and logical capacity metrics added for Pools, Volumes, Volume Groups and Devices</li>
              </ul>
            </li>
            <li>EverPure Storage FlashArray:
              <ul>
                <li>Added split latency metrics — SAN, Service, and Queue write latency</li>
                <li>Fixed ActiveCluster read metrics for hosts, host groups, volumes, and pods to correctly reflect local array activity. Previously, mirrored items from the remote array were counted twice, resulting in inflated read value</li>
              </ul>
            </li>
            <li>Dell EMC Unity fix: performance and capacity metrics were not collected on Unity OE 5.5 and newer due to a rejected metric path</li>
            <li>Dell EMC ECS: enhancements to bucket/namespace monitoring</li>
            <li>IBM FlashSystem: enhanced topology diagrams showing mdisks mapping to <a target="_blank" href="https://xormon.com/IBM-FlashSystem-back-end-storage-mapping.php">back-end storage volumes</a> (typically SVC setup)</li>
            <li>IBM Spectrum Scale (GPFS): CES service state and addresses in the node configuration, node IO, data and latency tabs</li>
            <li>Fujitsu ETERNUS: fixed SSH connection failure on RHEL 9 with old IPSSH-7.0.0 firmware (legacy SSH-RSA host key algorithm, AES128-CBC cipher)</li>
            <li>NetApp E/F-series: added snapshot monitoring</li>
          </ul>
          <br />
        </li>
        <li><b>Database</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/database/monitoring/Oracle-DB/Oracle-monitoring-XorMon-240.php">Oracle DB</a>:
              <ul>
                <li><a target="_blank" href="https://xormon.com/database/monitoring/Oracle-DB/Oracle-ASM-monitoring.php">ASM monitoring</a> includes topology</li>
                <li><a target="_blank" href="https://xormon.com/database/monitoring/Oracle-DB/Oracle-SQL-statements-monitoring.php">SQL statements</a></li>
                <li>70% of original metrics are saved as 1-minute samples instead of 5-minute samples as before</li>
                <li>Most queries have been adjusted and optimised, and the monitoring impact is much lower despite many new queries</li>
                <li>Latency graphs under 'Instances' have been completely rebuilt</li>
                <li>Added: Alert history, Session, Service, SQL Query, Waitclass, DataGuard</li>
              </ul>
            </li>
          </ul>
          <br />
        </li>
        <li><b>Network</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/LAN-Topology.php">LAN topology</a> (based on MAC address): Switch &#10145; Host</li>
            <li>LAN + SAN: a new 'Total' menu item where the graphs, which were previously in the 'Data', 'Packet' and 'System' tabs, are consolidated</li>
            <li>FortiGate: minor enhancements to alerting and FortiGate port aliases added to the UI presentation</li>
          </ul>
          <br />
        </li>
        <li><b>Cloud, Container</b>
          <ul>
            <li>AWS Cloud: refactored, no need to install awscli anymore, much faster data processing</li>
            <li>Docker grouping added</li>
          </ul>
          <br />
        </li>
        <li><b>Product</b>
          <ul>
            <li>Dashboard: possibility to put there alerting tables</li>
            <li>Dashboard: new device-based <a target="_blank" href="https://xormon.com/dashboard.php#dashboard-templates">templates</a></li>
            <li>Dashboard: <a target="_blank" href="https://xormon.com/dashboard.php#dashboard-autoplay">autoplay</a></li>
            <li>Alerting: new <a target="_blank" href="https://xormon.com/alerting.php#Timeline">timeline view</a> to see each alert activation over time</li>
            <li>CMDB: tags can be used for selections</li>
            <li>Custom groups: nested custom groups with their own total aggregated data</li>
            <li>Topology VM – Volume: Volumes that are not monitored storage devices in XorMon are presented in the topology under the 'Unknown Volumes' group with their volume ID</li>
            <li>AD/LDAP: support for items that are managed by a technical account</li>
            <li>Grouping: It is possible to switch between having an item in only the group or having it in the group and the main menu</li>
            <li><a target="_blank" href="https://xormon.com/alerting.php#CustomIP">Custom</a> Host and IP ping alerting</li>
            <li>A new <a target="_blank" href="https://xormon.com/Trends.php">trends summary</a> page for all clusters, nodes and VMs under each technology</li>
            <li><a target="_blank" href="https://xormon.com/tagging.php">Tags</a> can be selected using a regular expression, new items can be assigned to tags automatically then as they are created</li>
            <li>A new <a target="_blank" href="https://xormon.com/grafana.php">Grafana</a> integration way with a XorMon Grafana plugin and direct configuration of everything inside the Graphana UI</li>
            <li>A new feature called <a target="_blank" href="https://xormon.com/Performance-view.php">Performance Views</a> for Server, SAN, LAN, Storage</li>
          </ul>
          <br />
        </li>
      </ul >

      <p>
        Check the XorMon <a target="_blank" href="https://xormon.com/roadmap.php">roadmap</a> to see what else is coming soon
      </p>
    </div >
  },
  {
    version: '2.3',
    content: <div>
      <h2>2.3.0</h2>

      <h4>Support for new technologies</h4>
      <ul>
        <li><b>Server</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring.php">HPE Morpheus VM Essentials</a></li>
            <li>Linux <a target="_blank" href="https://xormon.com/Linux-NVIDIA-GPU-monitoring.php">NVIDIA GPU</a> (via the OS agent)</li>
            <li>VMware <a target="_blank" href="https://xormon.com/VMware-vSAN-monitoring.php">vSAN</a>: performance metrics have been added</li>
            <li>Nutanix v4</li>
          </ul>
          <br />
        </li>

        <li><b>LAN</b>
          <ul>
            <li>Cisco <a target="_blank" href="https://xormon.com/LAN-performance-monitoring.php#CiscoFW">firewall</a></li>
            <li>FortiNet <a target="_blank" href="https://xormon.com/LAN-performance-monitoring.php#FortiGate">FortiGate</a></li>
          </ul>
          <br />
        </li>

        <li><b>Backup</b>
          <ul>
            <li>Veeam Backup & Replication v13 using the native Veeam REST API v1.3 (no need Veeam One)</li>
          </ul>
        </li>
      </ul>

      <h4>Major feature enhancements</h4>
      <ul>
        <li>New <a target="_blank" href="https://xormon.com/timeline.php">timeline</a> component for graphical presentation of health status over time</li>
        <li>Dynamically defined <a target="_blank" href="https://xormon.com/dashboard.php#dashboard-builder">dashboards</a> based on <a target="_blank" href="https://xormon.com/regular_expression.php">RegEx</a>. New items can be automatically included in dashboard groups</li>
        <li><a target="_blank" href="https://xormon.com/alerting.php#Prediction">Prediction</a> alerting</li>
        <li>New UI <a target="_blank" href="https://xormon.com/UI.php">colour schemes</a> (blue and light)</li>
        <li>A <a target="_blank" href="https://xormon.com/external-links.php">custom link</a> allows you to assign a web link to any item in the tool (VM, volume, etc.)</li>
      </ul>

      <h4>Other feature enhancements</h4>
      <ul>
        <li><b>Server</b>
          <ul>
            <li>IBM Power Systems
              <ul>
                <li><a target="_blank" href="https://xormon.com/IBM-Power-Systems-Resource-Groups.php">Resource Groups</a> support</li>
                <li><a target="_blank" href="https://xormon.com/reporter.php">Reporter</a>: IBM Power Enterprise Pools 2.0 support</li>
                <li><a target="_blank" href="https://xormon.com/AIX-WLM-monitoring.php">AIX WLM</a> support (through the <a target="_blank" href="https://xormon.com/server/monitoring/AIX/AIX-monitoring-agent.php">OS agent</a>)</li>
              </ul>
            </li>
            <li>VMware
              <ul>
                <li>New menu tree</li>
                <li>Windows RDM disks have been added to <a target="_blank" href="https://xormon.com/VMware-Topology.php">Topology</a></li>
              </ul>
            </li>
            <li>RHV, oVirt, OLVM
              <ul>
                <li>Added capacity graphs, topology, datacenter totals and logs pages</li>
                <li>Data from OS agents running there is mapped under VMs in the menu tree</li>
              </ul>
            </li>
            <li>XenServer, Nutanix: added datastore and disk capacity</li>
            <li>VMware, Proxmox, Nutanix, XenServer: Capacity datastore/disk <a target="_blank" href="https://xormon.com/Enhanced-Predictions.php">trends</a> have been added</li>
            <li>Linux: <a target="_blank" href="https://xormon.com/Linux-Topology.php">LVM Topology</a> enhancements</li>
            <li>Proxmox: added OS disk used % capacity tab</li>
            <br />
          </ul>
        </li>
        <li><b>OS Agent</b>
          <ul>
            <li>Solaris: added summary page for each CDOM, LDOM and Zone</li>
            <li>A new <a target="_blank" href="https://xormon.com/install-agent.php#AIX-Linux-XorMon">XorMon Linux OS agent</a> written in "GO" language has been released as a replacement for LPAR2RRD OS agent</li>
          </ul>
          <br />
        </li>
        <li><b>Storage</b>
          <ul>
            <li>IBM FlashSystem
              <ul>
                <li>Redesigned and much enhanced capacity presentation</li>
                <li><a target="_blank" href="https://xormon.com/IBM-FlashSystem-PBR.php">Replication policies</a> support </li>
                <li>new <a target="_blank" href="https://xormon.com/IBM-FlashSystem-volume-analysis.php">volume analysis</a> table (based on CLI cmd: lsvdiskanalysis)</li>
              </ul>
            </li>
            <li>IBM DS8000
              <ul>
                <li>Implemented the enhanced HW check for newer models (89XX/8AXXX)</li>
                <li>Optimized data download for storage devices with thousands of volumes</li>
              </ul>
            </li>
            <li>Veritas NetBackup
              <ul>
                <li>added jobs</li>
                <li>added tape statistics</li>
              </ul>
            </li>
            <li>Netapp FAS / AFF: monitoring of copy services</li>
            <li>Ceph: enhanced <a target="_blank" href="https://xormon.com/ceph-health-monitoring.php">health status</a> monitoring</li>
            <li>Hitachi VSP: fixed health status by removing lanbSummary section which caused false HW alerts on certain arrays</li>
          </ul>
          <br />
        </li>
        <li><b>Network</b>
          <ul>
            <li>SAN: HW event alerting: A hardware alert is generated whenever a port changes from a healthy (green) state to any other status</li>
            <li>LAN: <a target="_blank" href="https://xormon.com/LAN-Topology.php">Topology</a> was enhanced by including data from CDP protocol</li>
          </ul>
          <br />
        </li>
        <li><b>Tape library</b>
          <ul>
            <li>New global configuration table with all devices</li>
            <li>Implemented <a target="_blank" href="https://xormon.com/storage-grouping.php">grouping</a> of libraries in the menu</li>
          </ul>
          <br />
        </li>
        <li><b>Other technologies</b>
          <ul>
            <li>OracleDB got new graphs and tables for datafiles and tablespaces as well as alerts for them</li>
            <li>Red Hat OpenShift, Kubernetes : new <a target="_blank" href="https://xormon.com/RedHat-OpenShift-Topology.php">topology</a> diagrams</li>
            <li>HPE OneView: support for domains users (before only Local domain users)</li>
          </ul>
          <br />
        </li>
        <li><b>Product</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/storage-grouping.php">Grouping</a>: enhanced about sharing and possibility to use more levels</li>
            <li><a target="_blank" href="https://xormon.com/alerting.php#Event">HW alerting</a>: ability to exclude devices</li>
            <li>You can put your own <a target="_blank" href="https://xormon.com/UI.php#Title">name</a> of the tab in the browser per XorMon instance</li>
            <li>Connection test for all defined devices per a HW class</li>
            <li><a target="_blank" href="https://xormon.com/Resource-Configuration-Advisor.php">Advisor</a>: total CPU and Memory savings have been added</li>
            <li><a target="_blank" href="https://xormon.com/alerting.php">Alerting</a>: HW events can be directed to all users (before only admins could receive them)</li>
            <li><a target="_blank" href="https://xormon.com/Anomaly-alerting.php">Anomaly alerting</a>: major performance optimizations</li>
            <li>The trial period has been extended to three months</li>
            <li>The free edition: number of backup devices has been reduced to two (from five)</li>
          </ul>
          <br />
        </li>
      </ul>
      <p>
        Check the XorMon <a target="_blank" href="https://xormon.com/roadmap.php">roadmap</a> to see what else is coming soon
      </p>
    </div>
  },
  {
    version: '2.2.50',
    content: <div>
      <h2>2.2.50</h2>
      <h4>Support for new technologies</h4>
      <ul>
        <li><a target="_blank" href="https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#VPLEX">Dell EMC VPLEX</a></li>
        <li><a target="_blank" href="https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#Metronode">Dell EMC Metro Node</a></li>
      </ul>

      <h4>Feature enhancements (since <a target="_blank" href="https://xormon.com/note220.php">v2.2.30</a>)</h4>
      <ul>
        <li>NetApp StorageGrid: added error description to HW event alerting</li>
        <li>Windows VM and server: heatmaps have been added in the global Dashboard &#10145; Heatmap</li>
        <li>The free edition device <a target="_blank" href="https://xormon.com/support-ng.php">limitations</a> have been changed to:
          <ul>
            <li>IBM Power System: 1 HMC</li>
            <li>VMware: 1 vCenter</li>
            <li>4 storage devices</li>
            <li>4 SAN switches</li>
            <li>8 LAN switches</li>
          </ul>
        </li>
      </ul>

      <h4>Fixes (since <a target="_blank" href="https://xormon.com/note220.php">v2.2.30</a>)</h4>
      <ul>
        <li>Anomaly alerting: failed with "Anomaly Check : internal error", fixed</li>
        <li>Oversubscription disappeared from Total/Global tables, fixed</li>
        <li>Oracle DB: tablespace details disappeared , fixed</li>
        <li>DELL EMC PowerScale / Isilon: fixed incorrect total disk latency units (seconds instead of milliseconds)</li>
        <li>Kuberentes/Openshift fix memory usage % metric</li>
        <li>Adjustable default log interval</li>
      </ul>
      <p>
        Check the XorMon  <a target="_blank" href="https://xormon.com/roadmap.php">roadmap</a> to see what else is coming soon
      </p>
    </div>
  },
  {
    version: '2.2',
    content: <div>
      <h2>2.2.0</h2>
      <h4>Support for new technologies</h4>
      <ul>
        <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#IBMTS2k">IBM TS3k</a></li>
        <li><a target="_blank" href="https://xormon.com/server/monitoring/XenServer/XenServer-Citrix-performance-monitoring.php">XenServer / Citrix / XCP-ng</a></li>
        <li><a target="_blank" href="https://xormon.com/Server-service-procesor-monitoring.php#HPEOneView">HPE OneView</a></li>
      </ul>
      <p>
        Note: <b>Node.js v24</b> is required for this XorMon version, upgrade to it before XorMon v2.2.0 upgrade as per<a target="_blank" href="https://xormon.com/upgrade-nodejs-v24.php">this docu</a>.
      </p>
      <br />
      <h4>Feature enhancements</h4>
      <ul>
        <li><b>Server</b>
          <ul>
            <li>IBM Power Systems:
              <ul>
                <li>Fixed LPAR CPU usage in % for capped LPARs</li>
                <li>LAN <a target="_blank" href="https://xormon.com/IBM-Power-SAN-Topology.php">Topology</a> has been enhanced</li>
                <li>OS agent works now even without attached HMC, before OS agent data required attached HMC</li>
              </ul>
            </li>
            <li>VMware:
              <ul>
                <li><a target="_blank" href="https://xormon.com/VMware-Topology.php">Topology</a> new view: VMware ESXi ➡ Switch</li>
                <li>Topology: new view datastore ➡ volume</li>
              </ul>
            </li>
            <li>Proxmox
              <ul>
                <li><a target="_blank" href="https://xormon.com/Proxmox-Topology.php">Topology</a> enhanced</li>
                <li>Added <a target="_blank" href="https://xormon.com/Linux-pressure.php">Pressure</a> CPU, IO and Memory for VM/hosts</li>
              </ul>
            </li>
            <li>oVirt, OLVM, RHV: LAN usage summary added to host and cluster totals</li>
            <li>Service processor: added into <a target="_blank" href="https://xormon.com/Server-service-processor-Topology.php">SAN Topology</a></li>
            <li><a target="_blank" href="https://xormon.com/Resource-Configuration-Advisor.php">Advisor</a>: added Total CPU and memory savings to each page</li>
          </ul>
          <br />
        </li>
        <li><b>OS Agent</b>
          <ul>
            <li>Linux: added <a target="_blank" href="https://xormon.com/Linux-pressure.php">Pressure</a> CPU, IO and Memory</li>
            <li>AIX: NVME over FC support</li>
            <li>AIX: FC and  Ethernet statistic support for VIO Server 4.1.1.10+</li>
            <li>Solaris: runtime optimization for environments with many disks and zones on a host</li>
            <li>Linux on Power: fixed a bug where the number of configured CPUs was reported incorrectly</li>
          </ul>
          <br />
        </li>
        <li><b>Storage</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/SAN_Topology-storage.php">Topology</a>: Storage ➡ Server VM</li>
            <li>Netapp FAS / AFF:
              <ul>
                <li>Storage VMs added (both performance and capacity)</li>
                <li>Improved health status monitoring</li>
                <li>Volume snapshots added</li>
                <li>Volume inode usage percentage added</li>
                <li>Qtrees added (performance and quotas)</li>
              </ul>
            </li>
            <li>Pure Storage FlashArray:
              <ul>
                <li>Added Pool metric total reduction</li>
                <li>Added replication in/out and lag metrics for Pods</li>
                <li>Added support for asynchronous POD replication (<a target="_blank" href="https://xormon.com/copyservices-monitoring.ahp">mirroring</a>)</li>
                <li>Added filesystem physical &amp; logical capacity</li>
              </ul>
            </li>
            <li>Hitachi VSP:
              <ul>
                <li>Added configuration tables for Journal, Local Mirror, Remote Path Group, and Quorum Disks with status monitoring and alerting</li>
                <li>Added support for copy services (<a target="_blank" href="https://xormon.com/copyservices-monitoring.php">mirroring</a>) </li>
                <li>Added Pool metric data reduction</li>
              </ul>
            </li>
            <li>HPE MSA, Dell EMC ME4/5: added health check optimization: now checking both nodes and adding the system table per node to health status</li>
            <li>Infinidat InfiniBox: added to SAN Topology</li>
          </ul>
          <br />
        </li>
        <li><b>Container (Kubernetes, Red Hat OpenShift)</b>
          <ul>
            <li>Menu changes</li>
            <li>Monitoring stateful sets, deployments, replica sets, cron jobs and jobs</li>
            <li>Health status added</li>
            <li>Event log added</li>
            <li>Alert can be set for number of events in the event logs</li>
          </ul>
          <br />
        </li>
        <li><b>Network</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/SAN_Topology.php">SAN Topology</a>: new view: Server ➡ Switch</li>
            <li><a target="_blank" href="https://xormon.com/SAN_Topology.php">SAN Topology</a>: SAN all (Server ➡ SAN ➡ Storage/Tape)</li>
            <li><a target="_blank" href="https://xormon.com/ping-test.php">Ping</a> alerting: enhanced even for SAN and LAN switches</li>
            <li>SAN Brocade (REST API):
              <ul>
                <li>Fix the speed values for ports and fix Data In/Out [%] graphs</li>
                <li>Add the apiPort to the device configuration form</li>
                <li>Add the switch IP to the device configuration form (in case a hostname is used for data collection or the switch is behind a NAT)</li>
                <li>Add new <a target="_blank" href="https://xormon.com/SAN-Host-HBA-details.php">configuration table</a> for Fabric Device Management Interface (FDMI) and for HBAs</li>
              </ul>
            </li>
            <li>SAN Cisco: fix the portChannel ports that were missing in the XorMon UI</li>
            <li>SAN / LAN:
              <ul>
                <li>TOP is implemented</li>
                <li>Some switches might not work properly via SNMP properly since v2.1.0, fixed</li>
                <li>Add the serial number to the summary view</li>
              </ul>
            </li>
            <li>SAN: HW alert when any port goes from online to any else status (user settings)</li>
            <li>LAN Cisco: add the SFP module model to the configuration table for physical ports</li>
          </ul>
          <br />
        </li>
        <li><b>Tape</b>
          <ul>
            <li>IBM TS4k: added support for media 3592</li>
            <li>IBM TS4300: implemented Bearer token caching to prevent memory leak caused by frequent authentication</li>
          </ul>
          <br />
        </li>
        <li><b>Product</b>
          <ul>
            <li>REST API: added all CMDB configuration tables, <a target="_blank" href="https://xormon.com/public-api-example4.php">example</a></li>
            <li>Self monitoring: the internal DB data size usage graph is now available for each hardware class</li>
            <li><a target="_blank" href="https://xormon.com/search-application.php">Search</a>: enhanced, all switch port client WWN's and server WWN's are now included</li>
            <li>XorMon host CPU issues fixed, high CPU load could appear in older versions under certain circumstances</li>
            <li>Aggregated graphs: the legend of all graphs contains a "Total AVG/MAX" header row</li>
            <li><a target="_blank" href="https://xormon.com/alerting.php#zabbix">Zabbix</a> alerting integration</li>
            <li>Fixed several security issues reported by third-party security penetration testing</li>
          </ul>
          <br />
        </li>
        <p>
          Check the XorMon  <a target="_blank" href="https://xormon.com/roadmap.php">roadmap</a> to see what else is coming soon
        </p>
      </ul>
    </div>
  },
  {
    version: '2.1',
    content: <div>
      <h3>2.1.0</h3>

      <h4>Support for new technologies</h4>
      <ul>
        <li><a target="_blank" href="https://xormon.com/Backup-performance-monitoring.php#Commvault">Commvault Backup and Recovery</a></li>
        <li><a target="_blank" href="https://xormon.com/database/monitoring/MongoDB/MongoDB-monitoring.php">MongoDB</a></li>
        <li><a target="_blank" href="https://xormon.com/Linux-ZFS-monitoring.php">OpenZFS</a></li>
        <li>Tape Library:</li>
        <ul>
          <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#IBMTS2k">IBM TS2/3k</a></li>
          <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#Imation">Imation LR</a></li>
          <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#DellPowerVault">Dell PowerVault TL</a></li>
          <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#OverlandNEO">Overland NEO</a></li>
        </ul>
      </ul>

      <h4>Major feature enhancements</h4>
      <ul>
        <li><b>Server</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/Resource-Configuration-Advisor.php">Resource Configuration Advisor</a>: oVirt, Windows, Cloud, Kubernetess, RedHat OpenShift</li>
            <li>Red Hat OpenShift, Kubernetes: support monitoring of virtual machines (VMs)</li>
            <li>IBM Power Systems: HMC <a target="_blank" href="https://xormon.com/error-log-monitoring.php#HMC">system log</a> presentation</li>
            <li>Windows: mapping under virtualization and cloud technologies</li>
            <li>Solaris: filesystem usage graphs for CDOM/LDOM/zone</li>
          </ul>
          <br />
        </li>
        <li><b>Storage</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/Storage-snapshot.php">Snapshot</a> monitoring</li>
            <li>Dell EMC DataDomain VTL statistics</li>
            <li>Dell EMC Isilon: presentation of quotas for individual directories</li>
            <li>IBM FlashSystem: optimized for large eight-node clusters that may have problems with data gathering</li>
            <li>Pure Storage, Dell Compellent: fixed an issue where replicated volumes had duplicate volume UIDS matching the source volumes, causing database write errors</li>
          </ul>
          <br />
        </li>
        <li><b>Network</b>
          <ul>
            <li>SAN Broadcom (Brocade) REST API: a bug that prevented it from working under certain conditions has been fixed</li>
            <li>SAN Broadcom (Brocade) REST API: the fabric view has been fixed</li>
            <li>SAN, LAN (via SNMP): back-end queries to monitored devices have been reduced</li>
          </ul>
          <br />
        </li>
        <li><b>Product</b>
          <ul>
            <li><a target="_blank" href="https://xormon.com/CMDB.php">CMDB</a></li>
            <li>XorMon UI <a target="_blank" href="https://xormon.com/Phone-access.php">phone</a> optimization</li>
            <li>Dashboard: support for capacity tables</li>
            <li><a target="_blank" href="https://xormon.com/welcome-banner.php">Welcome banner</a> added to login page</li>
            <li>XorMon <a target="_blank" href="https://xormon.com/self-health-status-check.php">self-health status</a> check and alerting</li>
            <li>Auditing: logging of any user change or setup in the application</li>
            <li>Settings menu includes a <a target="_blank" href="https://xormon.com/Topology.php">topology</a> item that provides quick access to all topology diagrams</li>
            <li>AI: <a target="_blank" href="https://xormon.com/AI.php#MCP">Model Context Protocol</a> (MCP) server support</li>
          </ul>
          <br />
        </li>
      </ul>

    </div>
  },
  {
    version: '2.0',
    content: <div>
      <h3>2.0.0</h3>

      <p>
        Note: Data in weekly graphs needs to be migrated, and it might appear after some time (like one hour max) after the upgrade.
      </p>

      <div className="text-center">
        <iframe width="500" height="300" src="https://www.youtube.com/embed/wvgsQ7ZSVRo?si=PBLBo3Sv7dqh0mzK" title="XorMon v2.0" style={{ border: 0 }} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowFullScreen></iframe>
      </div>
      <br />

      <h4>Support for new technologies</h4>
      <ul>
        <li>Storage
          <ul>
            <li>Qumulo</li>
            <li>Scality RING</li>
            <li>Hitachi HNAS</li>
            <li>Microsoft Storage Spaces Direct (S2D)</li>
            <li>IBM FlashSystem 900/840</li>
          </ul>
        </li>

        <li>Service processors
          <ul>
            <li><a target="_blank" href="https://xormon.com/Server-service-processor-monitoring-installation.php#DelliDRAC">Dell iDRAC</a></li>
            <li><a target="_blank" href="https://xormon.com/Server-service-processor-monitoring-installation.php#Xclarity">Lenovo XClarity</a></li>
          </ul>
        </li>

        <li>Tape libraries
          <ul>
            <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#IBM">IBM TS4500,4300</a></li>
            <li><a target="_blank" href="https://xormon.com/Tape-Library-monitoring.php#Quantum">Quantum Scalar</a></li>
          </ul>
        </li>
        <li>IBM Z Mainframe / IBM LinuxONE: DPM mode </li>
        <li>Broadcom (Brocade) SAN switch via <a target="_blank" href="https://xormon.com/install-network.php#SAN-RESTAPI">REST API</a></li>

      </ul>

      <h4>Major feature enhancements</h4>
      <ul>
        <li><a target="_blank" href="https://xormon.com/AI.php">AI agent</a></li>
        <li><a target="_blank" href="https://xormon.com/Anomaly-alerting.php">Anomaly</a> detection-based alerting</li>
        <li><a target="_blank" href="https://xormon.com/sso.php">Single sign-on</a> (SSO) support</li>
        <li><a target="_blank" href="https://xormon.com/favorites.php">Favorites</a>: new fast path to reach frequently used items</li>
        <li><a target="_blank" href="https://xormon.com/storage-grouping.php">Grouping</a> in the menu: IBM Power Systems, Linux, Windows, Server Service processor, LAN, SAN (Cisco only)</li>
        <li><a target="_blank" href="https://xormon.com/Resource-Configuration-Advisor.php">Resource Configuration Advisor</a>: new feature supported for IBM Power Systems, VMware, Proxmox, Nutanix</li>
        <li><a target="_blank" href="https://xormon.com/historical-reporting.php">Historical Reports</a>: a new, light and fast reporting feature</li>
        <li>IBM Power Systems: <a target="_blank" href="https://xormon.com/IBM-Power-CPU-Workload-Estimator.php">CPU Workload Estimator</a></li>
        <li>VMware: <a target="_blank" href="https://xormon.com/VMware-vSAN-monitoring.php">vSAN monitoring</a></li>
        <li>Broadcom (Brocade): Fabric and Zone configuration has been added (via the REST API)</li>
      </ul>

      <h4>Other feature enhancements</h4>
      <ul>
        <li>Server
          <ul>
            <li>IBM Power Systems: POWER11 and HMC 11 support</li>
            <li>IBM Power Systems: <a target="_blank" href="https://xormon.com/IBM-Power-SAN-Topology.htm">LAN Topology</a> has been added</li>
            <li>IBM Power Systems: enhanced LAN configuration (SRI-OV, vLAN, SEA, Link aggregation)</li>
            <li>IBM Power Systems: <a target="_blank" href="https://xormon.com/IBM-Power-CPU-monitoring.php#Pool">CPU Shared Pool</a> graphs have been enhanced</li>
            <li>IBM Power Systems: Virtual Ethernet performance graphs are now included in Total graphs (previously, only VIO were present) as well as VLAN under each LPAR</li>
            <li>VMware: vCenter 9.x support</li>
            <li>VMware: <a target="_blank" href="https://xormon.com/VMware-snapshot.php">snapshot</a> monitoring : list of all active snapshots their sizes and further details, VM snapshot size graphs</li>
            <li>VMware: <a target="_blank" href="https://xormon.com/VMware-Topology.htm">SAN HW topology</a> (ESXi to SAN switch)</li>
            <li>Proxmox: OS agent data mapping to VMs under Proxmox</li>
            <li>Consolidate tabs for VMs where all CPU, memory, disk, etc., tabs are grouped into sub-tabs to shorten the main tab menu</li>
          </ul>
        </li>

        <li>Storage
          <ul>
            <li>IBM FlashSystem: policy-based replication (PBR) and policy-based high availability (PBHA) support and its presentation</li>
            <li>IBM FlashSystem: new subsystems Host Cluster and Volume Groups</li>
            <li>Dell EMC² PowerMAX:</li>
            <ul>
              <li>Topology diagrams</li>
              <li>Alerts/Events</li>
              <li>Mapping between Host and Storage Group</li>
              <li>New capacity metrics Effective Total and Used Capacity (Unisphere V10+)</li>
            </ul>
            <li>Dell EMCÂ˛ PowerScale / Isilon: Pool: added spare capacity (VHS)</li>
            <li>Hitachi VSP: automatically groups port data into new 'Host Group' item</li>
            <li>Pure Storage: support for REST API 2.0 has been added, as well as for ports (Eth/FC) stats, volume group, and protection group</li>
            <li>The storage capacity table has been updated to include fill-in and growth rates, both of which are based on last week's data</li>
            <li>Oracle ZFS minor enhancements </li>
            <li>FreeNAS v25+ is now supported as the storage API has changed</li>
            <li>Storage grouping now allows for the creation of nested group levels, and storage can be in multiple groups</li>
          </ul>
        </li>
        <li>Network
          <ul>
            <li>SAN/LAN: Data in/out metrics are available in all graphs as Bytes/sec and, newly even as bits/sec</li>
            <li>SAN/LAN: added switch uptime</li>
            <li>SAN: added 'Total errors' graph</li>
            <li>LAN: new metrics 'Discards in/out'</li>
            <li>LAN: <a target="_blank" href="https://xormon.com/LAN_SFP-Power.php">SFP Power</a> graphs</li>
            <li>LAN: new interswitch link graphs (ISL), all ISLs from all switches in a single graph</li>
          </ul>
        </li>
        <li>OS agent
          <ul>
            <li>Linux: added presentation of <a target="_blank" href="https://xormon.com/error-log-monitoring.php#Linux">Linux error log</a> (dmesg)</li>
            <li>Linux: <a target="_blank" href="https://xormon.com/NFS-monitoring.php">NFS client/server</a> statistics  have been added based on the nfsiostat command</li>
            <li>Linux: <a target="_blank" href="https://xormon.com/Logical-Volume-Manager.php">LVM</a> configuration and topology have been added</li>
            <li>OS agent graphs are mapped under the database instances on which they are running</li>
          </ul>
        </li>

        <li>Service Processor
          <ul>
            <li>Service Processor (HPE iLO): has been enhanced about CPU, Memory Bus, I/O Bus usage graphs</li>
            <li>Service Processor: HW inventory greatly enhanced</li>
          </ul>
        </li>

        <li>Product
          <ul>
            <li>Summary pages: graph's legends are hidden by default and can be switched on by clicking a button in the top right</li>
            <li>Summary pages: a custom time range has been added</li>
            <li><a target="_blank" href="https://xormon.com/grafana.php">Grafana</a>: possibility to import tables and further minor enhancements</li>
            <li>VM TOP: a custom time range has been added</li>
            <li>Topology exports to PNG</li>
            <li>Search feature (top-right magnifier icon) has been extended</li>
            <li>Weekly and Monthly graphs have higher resolution, lower time aggregation is used</li>
            <li><a target="_blank" href="https://xormon.com/zoom.php">Zoom</a>: it is not only vertical, but even horizontal, useful especially for filtering huge peaks in graphs</li>
            <li>Reporter/Exporter: OS agent metrics are mapped to virtualization technology directly during report creation</li>
            <li>REST API has been extended
              <ul>
                <li>alerting: list active (triggered) and not active alerts</li>
                <li>certificate management</li>
                <li>storage capacity metrics have been enhanced</li>
              </ul>
            </li>
            <li>Reporter:
              <ul>
                <li>Ability to generate graphs with multiple metrics</li>
                <li>Option to sort tables by column</li>
                <li>Ability to generate more complicated tables</li>
              </ul>
            </li>
          </ul>
        </li>

        <li>
          Others
          <ul>
            <li>IBM Storage Protect (TSM): drive usage graph</li>
            <li>Oracle DB: improved menu layout</li>
          </ul>
        </li>
      </ul>
      ... and many many minor enhancements and bug fixes.
    </div>
  }

] as const;