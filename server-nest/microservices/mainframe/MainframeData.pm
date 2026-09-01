package MainframeData;

use strict;
use warnings;

use JSON;
use Data::Dumper;
use HTTP::Request;

#-----------------------------------------------------------------------------------
# Load static data.
#
# Think about endpoints map for scan.
#
#-----------------------------------------------------------------------------------

sub get_group_renames {
  return (
    "dpm-system-usage-overview" => {
      "processor-usage" => "cpc-processor-usage",
    }
  );
}

sub get_group_subsystem_map {
    # Purpose: performance metrics parsing specifier
    # Connect metric group with relevant section
    #   CPC
    #   LPAR
    #   Processor
    #
    my %METRIC_GROUP_SECTION = (
        #
        # CORE RESOURCES
        #
        "cpc-usage-overview"            => "cpc",
        "zcpc-environmentals-and-power" => "cpc",

        "logical-partition-usage"       => "lpar",
        "channel-usage"                 => "channel",
        "zcpc-processor-usage"          => "processor",

        #"workload-service-class" => "",
        #"virtual-server-cpu-memory-usage" => "",
        #"virtualization-host-cpu-memory-usage" => "",
        #"top-of-rack-switch-ports" => "",
        #"flash-memory-usage" => "",

        #
        # DPM Only
        #
        "dpm-system-usage-overview" => "cpc",
        "partition-usage"           => "lpar",
        "adapter-usage"             => "adapter",

        #"crypto-usage" => "",
        #"roce-usage" => "",

        #"ensemble-power" => "",

        #
        # BLADES/ZBX
        #
        #"zbx-node-usage-overview" => "",
        #"blade-cpu-memory-usage" => "",
        #"bladecenter-temperature-and-power" => "",
        #
        #
        # NETWORK
        #
        "partition-attached-network-interface" => "nic",
        #"network-virtualization-host-uplink" => "",
        #"network-vswitch-by-virtual-network" => "",
        #"network-virtual-server-attached-network-adapter" => "",
        #"network-optimizer-attached-iedn-interface" => "",

        # OSA and RoCE network adapters have up to two physical ports that connect to the network.
        #"optimizer-physical-network-adapter" => "",

        #"network-physical-adapter-port" => "",
        #"ethernet-switch-module-ports" => ""
    );

    return %METRIC_GROUP_SECTION;
}


sub available_metric_groups {
    return (
        #
        # CORE RESOURCES
        #
        "cpc-usage-overview",
        "zcpc-environmentals-and-power",

        "logical-partition-usage",
        "channel-usage",
        "zcpc-processor-usage",

        "workload-service-class",
        "virtual-server-cpu-memory-usage",
        "virtualization-host-cpu-memory-usage",
        "top-of-rack-switch-ports",
        "flash-memory-usage",

        #
        # DPM Only
        #
        "dpm-system-usage-overview",
        "partition-usage",

        "adapter-usage",
        "crypto-usage",

        "roce-usage",
        "ensemble-power",

        #
        # BLADES/ZBX
        #
        "zbx-node-usage-overview",
        "blade-cpu-memory-usage",
        "bladecenter-temperature-and-power",

        #
        # NETWORK
        #
        "network-virtualization-host-uplink",
        "network-vswitch-by-virtual-network",
        "network-virtual-server-attached-network-adapter",
        "network-optimizer-attached-iedn-interface",
        "optimizer-physical-network-adapter",
        "network-physical-adapter-port",
        "partition-attached-network-interface",
        "ethernet-switch-module-ports" 
    );
}


sub get_performance_metrics_template {
    # Purpose: performance metrics filter
    # similiar to entities
    # simplifies parsing
    my %SAVE_SUBSYS_METRICS = (
        "cpc" => [
            # shared core metrics
            "cpc-processor-usage","channel-usage",
            "power-consumption-watts","temperature-celsius",

            "cp-shared-processor-usage","cp-dedicated-processor-usage",

            "ifl-shared-processor-usage","ifl-dedicated-processor-usage",
            "icf-shared-processor-usage","icf-dedicated-processor-usage",
            "iip-shared-processor-usage","iip-dedicated-processor-usage",
            "aap-shared-processor-usage","aap-dedicated-processor-usage",
            "all-shared-processor-usage","all-dedicated-processor-usage",

            "cp-all-processor-usage","ifl-all-processor-usage",
            "icf-all-processor-usage","iip-all-processor-usage",
            #
            # DPM: from dpm-system-usage-overview
            "network-usage",
            "storage-usage",
            "accelerator-usage",
            "crypto-usage",
        ],
        "lpar" => [
            "processor-usage",
            # CORE METRICS - logical-partition
            "zvm-paging-rate",
            "cp-processor-usage","ifl-processor-usage",
            "icf-processor-usage","iip-processor-usage",
            # partition-usage
            'network-usage',
            'storage-usage',
            'accelerator-usage',
            'crypto-usage'
        ],
        "channel" => [
            "channel-usage",
        ],
        "adapter" => [
            "adapter-usage",
        ],
        "processor" => [
            "processor-usage",
            "smt-usage",
            "thread-0-usage",
            "thread-1-usage",
        ],
        "nic" => [
            #'partition-id',
            #"bytes-sent",
            #"bytes-received",
            #"packets-sent",
            #"packets-received",
            #"packets-sent-dropped",
            #"packets-received-dropped",
            #"packets-sent-discarded",
            #"packets-received-discarded",
            #"multicast-packets-sent",
            #"multicast-packets-received",
            #"broadcast-packets-sent",
            #"broadcast-packets-received",
            #"interval-bytes-sent",
            #"interval-bytes-received",
            "bytes-per-second-sent",
            "bytes-per-second-received",
            #"flags"
        ],
    );

    return %SAVE_SUBSYS_METRICS;
}

sub get_conf_multipliers {
    my $mb = 1024*1024;
    my $gb = 1024*1024*1024;
    my $btu_h_watt = 0.29307;

    my %SUBSYSTEM_CONF_MULTIPLIER = (
        "cpc"   => {
            "storage_customer_central"      => $mb,
            "storage_hardware_system_area"  => $mb,
            "storage_customer_available"    => $mb,
            "storage_customer_expanded"     => $mb,
            "storage_total_installed"       => $mb,
            "storage_customer"              => $mb,

            'zcpc_heat_load'                  => $btu_h_watt,
            'zcpc_heat_load_forced_air'       => $btu_h_watt,
            'zcpc_heat_load_water'            => $btu_h_watt,
            'zcpc_maximum_potential_heat_load'=> $btu_h_watt,
        },
        "lpar"  => {
            "storage_central_allocation_current"    => $mb,
            "storage_central_allocation"            => $mb,
            "storage_expanded_allocation"           => $mb,

            "initial_memory"    => $mb,
            "reserved_memory"   => $mb,
            "maximum_memory"    => $mb,
            "os_current_memory" => $mb,
        },
        "storage_volume"  => {
            "size"          => $gb,
            "active_size"   => $gb,
        },
    );

    return  %SUBSYSTEM_CONF_MULTIPLIER;
}

#-----------------------------------------------------------------------------------

#sub load_persistent_data {
#    # All available API perf stats.
#    # list of metric groups, return of maximal context
#    my %group_metric_names = ();
#    my $MS_DIR = '/home/xormon/nextgen/server-nest/microservices/mainframe';
#
#    my %total_context = %{decode_json(file_to_string("$MS_DIR/context-all.json"))};
#
#    for my $single_context (@{$total_context{'metric-group-infos'}}) {
#        
#        my @line_metric_names = ();
#        for my $group_metric_info (@{$single_context->{'metric-infos'}}) {
#            push (@line_metric_names, $group_metric_info->{'metric-name'});
#        }
#
#        my $group_name = $single_context->{'group-name'};
#        $group_metric_names{$group_name} = \@line_metric_names;
#    }
#
#    print Dumper \%group_metric_names;
#
#    # group - system name
#    return \%group_metric_names;
#}
#
#sub file_to_string {
#  my $filename = shift;
#  my $json;
#
#  #print("READING FILE: ${filename} \n");
#  open(FH, '<', $filename) || print("open error - file $filename \n") && return 0;
#
#  while(<FH>){
#     $json .= $_;
#  }
#
#  close(FH);
#  return $json;
#}

sub load_persistent_data {
    # Only templates for perf parsing
    # alternatively use initial context call response to get group template
    my %parsing_template = (
        'blade-cpu-memory-usage' => [
                                      'processor-usage',
                                      'memory-usage'
                                    ],
        'cpc-usage-overview' => [
                                  'cpc-processor-usage',
                                  'channel-usage',
                                  'power-consumption-watts',
                                  'temperature-celsius',
                                  'cp-shared-processor-usage',
                                  'cp-dedicated-processor-usage',
                                  'ifl-shared-processor-usage',
                                  'ifl-dedicated-processor-usage',
                                  'icf-shared-processor-usage',
                                  'icf-dedicated-processor-usage',
                                  'iip-shared-processor-usage',
                                  'iip-dedicated-processor-usage',
                                  'aap-shared-processor-usage',
                                  'aap-dedicated-processor-usage',
                                  'all-shared-processor-usage',
                                  'all-dedicated-processor-usage',
                                  'cp-all-processor-usage',
                                  'ifl-all-processor-usage',
                                  'icf-all-processor-usage',
                                  'iip-all-processor-usage'
                                ],
        'ethernet-switch-module-ports' => [
                                            'switch-location-info',
                                            'port-num',
                                            'type',
                                            'remote-partner-info',
                                            'bytes-sent',
                                            'bytes-received',
                                            'packets-sent',
                                            'packets-received',
                                            'packets-sent-dropped',
                                            'packets-received-dropped',
                                            'packets-sent-discarded',
                                            'packets-received-discarded',
                                            'multicast-packets-sent',
                                            'multicast-packets-received',
                                            'broadcast-packets-sent',
                                            'broadcast-packets-received',
                                            'interval-bytes-sent',
                                            'interval-bytes-received',
                                            'bytes-per-second-sent',
                                            'bytes-per-second-received',
                                            'flags'
                                          ],
        'crypto-usage' => [
                            'channel-id',
                            'crypto-id',
                            'adapter-usage'
                          ],
        'adapter-usage' => [
                             'adapter-usage'
                           ],
        'zbx-node-usage-overview' => [
                                       'processor-usage',
                                       'io-usage',
                                       'power-consumption-watts',
                                       'temperature-celsius'
                                     ],
        'channel-usage' => [
                             'channel-name',
                             'shared-channel',
                             'logical-partition-name',
                             'channel-usage'
                           ],
        'optimizer-physical-network-adapter' => [
                                                  'network-adapter-id',
                                                  'mac-address',
                                                  'bytes-sent',
                                                  'bytes-received',
                                                  'packets-sent',
                                                  'packets-received',
                                                  'packets-sent-dropped',
                                                  'packets-received-dropped',
                                                  'packets-sent-discarded',
                                                  'packets-received-discarded',
                                                  'multicast-packets-sent',
                                                  'multicast-packets-received',
                                                  'broadcast-packets-sent',
                                                  'broadcast-packets-received',
                                                  'interval-bytes-sent',
                                                  'interval-bytes-received',
                                                  'bytes-per-second-sent',
                                                  'bytes-per-second-received',
                                                  'flags'
                                                ],
        'virtualization-host-cpu-memory-usage' => [
                                                    'processor-usage',
                                                    'memory-usage',
                                                    'network-usage',
                                                    'storage-rate',
                                                    'physical-cpu-time',
                                                    'memory-used',
                                                    'virt-host-management-cpu-time-used',
                                                    'virt-host-page-ins',
                                                    'virt-host-page-outs',
                                                    'cp-cpu-time',
                                                    'ifl-cpu-time',
                                                    'zaap-cpu-time',
                                                    'ziip-cpu-time',
                                                    'icf-cpu-time'
                                                  ],
        'roce-usage' => [
                          'channel-id',
                          'adapter-usage'
                        ],
        'partition-usage' => [
                               'processor-usage',
                               'network-usage',
                               'storage-usage',
                               'accelerator-usage',
                               'crypto-usage'
                             ],
        'workload-service-class' => [
                                      'policy-activation-time',
                                      'service-class-name',
                                      'velocity-numerator',
                                      'velocity-denominator'
                                    ],
        'zcpc-environmentals-and-power' => [
                                             'temperature-celsius',
                                             'humidity',
                                             'dew-point-celsius',
                                             'power-consumption-watts',
                                             'heat-load',
                                             'heat-load-forced-air',
                                             'heat-load-water',
                                             'exhaust-temperature-celsius'
                                           ],
        'network-optimizer-attached-iedn-interface' => [
                                                         'iedn-interface-id',
                                                         'vlan-id',
                                                         'mac-address',
                                                         'bytes-sent',
                                                         'bytes-received',
                                                         'packets-sent',
                                                         'packets-received',
                                                         'packets-sent-dropped',
                                                         'packets-received-dropped',
                                                         'packets-sent-discarded',
                                                         'packets-received-discarded',
                                                         'multicast-packets-sent',
                                                         'multicast-packets-received',
                                                         'broadcast-packets-sent',
                                                         'broadcast-packets-received',
                                                         'interval-bytes-sent',
                                                         'interval-bytes-received',
                                                         'bytes-per-second-sent',
                                                         'bytes-per-second-received',
                                                         'flags'
                                                       ],
        'network-virtualization-host-uplink' => [
                                                  'uplink-id',
                                                  'uplink-type',
                                                  'vswitch-name',
                                                  'bytes-sent',
                                                  'bytes-received',
                                                  'packets-sent',
                                                  'packets-received',
                                                  'packets-sent-dropped',
                                                  'packets-received-dropped',
                                                  'packets-sent-discarded',
                                                  'packets-received-discarded',
                                                  'multicast-packets-sent',
                                                  'multicast-packets-received',
                                                  'broadcast-packets-sent',
                                                  'broadcast-packets-received',
                                                  'interval-bytes-sent',
                                                  'interval-bytes-received',
                                                  'bytes-per-second-sent',
                                                  'bytes-per-second-received',
                                                  'mac-address',
                                                  'flags'
                                                ],
        'top-of-rack-switch-ports' => [
                                        'switch-location-info',
                                        'port-num',
                                        'type',
                                        'remote-partner-info',
                                        'bytes-sent',
                                        'bytes-received',
                                        'packets-sent',
                                        'packets-received',
                                        'packets-sent-dropped',
                                        'packets-received-dropped',
                                        'packets-sent-discarded',
                                        'packets-received-discarded',
                                        'multicast-packets-sent',
                                        'multicast-packets-received',
                                        'broadcast-packets-sent',
                                        'broadcast-packets-received',
                                        'interval-bytes-sent',
                                        'interval-bytes-received',
                                        'bytes-per-second-sent',
                                        'bytes-per-second-received',
                                        'flags'
                                      ],
        'virtual-server-cpu-memory-usage' => [
                                               'processor-usage',
                                               'memory-usage',
                                               'up-time',
                                               'physical-cpu-time',
                                               'virt-host-cpu-delay-time',
                                               'elapsed-time',
                                               'cpu-allocation',
                                               'current-physical-memory-used',
                                               'os-total-cpu-using-samples',
                                               'os-total-cpu-delay-samples',
                                               'os-total-paging-delay-samples',
                                               'os-total-io-delay-samples',
                                               'os-sampling-rate',
                                               'os-total-other-samples',
                                               'gpmp-active',
                                               'other-time',
                                               'idle-time',
                                               'virtual-cpu-count'
                                             ],
        'network-physical-adapter-port' => [
                                             'network-port-id',
                                             'bytes-sent',
                                             'bytes-received',
                                             'packets-sent',
                                             'packets-received',
                                             'packets-sent-dropped',
                                             'packets-received-dropped',
                                             'packets-sent-discarded',
                                             'packets-received-discarded',
                                             'multicast-packets-sent',
                                             'multicast-packets-received',
                                             'broadcast-packets-sent',
                                             'broadcast-packets-received',
                                             'interval-bytes-sent',
                                             'interval-bytes-received',
                                             'bytes-per-second-sent',
                                             'bytes-per-second-received',
                                             'utilization',
                                             'mac-address',
                                             'flags'
                                           ],
        'bladecenter-temperature-and-power' => [
                                                 'temperature-celsius',
                                                 'power-consumption-watts'
                                               ],
        'logical-partition-usage' => [
                                       'processor-usage',
                                       'zvm-paging-rate',
                                       'cp-processor-usage',
                                       'ifl-processor-usage',
                                       'icf-processor-usage',
                                       'iip-processor-usage'
                                     ],
        'network-vswitch-by-virtual-network' => [
                                                  'vswitch-name',
                                                  'vlan-id',
                                                  'bytes-sent',
                                                  'bytes-received',
                                                  'packets-sent',
                                                  'packets-received',
                                                  'packets-sent-dropped',
                                                  'packets-received-dropped',
                                                  'packets-sent-discarded',
                                                  'packets-received-discarded',
                                                  'multicast-packets-sent',
                                                  'multicast-packets-received',
                                                  'broadcast-packets-sent',
                                                  'broadcast-packets-received',
                                                  'interval-bytes-sent',
                                                  'interval-bytes-received',
                                                  'bytes-per-second-sent',
                                                  'bytes-per-second-received',
                                                  'flags'
                                                ],
        'network-virtual-server-attached-network-adapter' => [
                                                               'network-adapter-id',
                                                               'vlan-id',
                                                               'mac-address',
                                                               'bytes-sent',
                                                               'bytes-received',
                                                               'packets-sent',
                                                               'packets-received',
                                                               'packets-sent-dropped',
                                                               'packets-received-dropped',
                                                               'packets-sent-discarded',
                                                               'packets-received-discarded',
                                                               'multicast-packets-sent',
                                                               'multicast-packets-received',
                                                               'broadcast-packets-sent',
                                                               'broadcast-packets-received',
                                                               'interval-bytes-sent',
                                                               'interval-bytes-received',
                                                               'bytes-per-second-sent',
                                                               'bytes-per-second-received',
                                                               'flags'
                                                             ],
        'flash-memory-usage' => [
                                  'channel-id',
                                  'adapter-usage'
                                ],
        'zcpc-processor-usage' => [
                                    'processor-name',
                                    'processor-type',
                                    'processor-usage',
                                    'smt-usage',
                                    'thread-0-usage',
                                    'thread-1-usage'
                                  ],
        'dpm-system-usage-overview' => [
                                         'processor-usage', # renamed to cpc-processor-usage during run - should be equivalent to group 'cpc-usage-overview' - 'cpc-processor-usage'
                                         'network-usage',
                                         'storage-usage',
                                         'accelerator-usage',
                                         'crypto-usage',
                                         'power-consumption-watts',
                                         'temperature-celsius',
                                         'cp-shared-processor-usage',
                                         'cp-all-processor-usage',
                                         'ifl-shared-processor-usage',
                                         'ifl-all-processor-usage',
                                         'all-shared-processor-usage'
                                       ],
        'ensemble-power' => [
                              'power-consumption-watts'
                            ],
        'partition-attached-network-interface' => [
                                                    'partition-id',
                                                    'bytes-sent',
                                                    'bytes-received',
                                                    'packets-sent',
                                                    'packets-received',
                                                    'packets-sent-dropped',
                                                    'packets-received-dropped',
                                                    'packets-sent-discarded',
                                                    'packets-received-discarded',
                                                    'multicast-packets-sent',
                                                    'multicast-packets-received',
                                                    'broadcast-packets-sent',
                                                    'broadcast-packets-received',
                                                    'interval-bytes-sent',
                                                    'interval-bytes-received',
                                                    'bytes-per-second-sent',
                                                    'bytes-per-second-received',
                                                    'flags'
                                                  ]
    );

    return %parsing_template;
}

1;