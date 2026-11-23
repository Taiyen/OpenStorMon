#!/usr/bin/env perl

use strict;
use warnings;
use Data::Dumper;
use Date::Parse;
$Data::Dumper::Sortkeys = 1;
use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "$FindBin::Bin/../../../perl-modules";
use Netapp;
use Xormon;
use POSIX;
use Digest::MD5 qw(md5_hex);
use JSON qw(encode_json decode_json);
use Sort::Naturally;
use Test;
use XormonLogger;
use Encode qw(encode_utf8);
use List::Util qw(uniq);

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

# microservice port
my $port = 3207;

my $server = IO::Socket->new(
  Domain    => AF_INET,
  Type      => SOCK_STREAM,
  Proto     => 'tcp',
  LocalHost => Xormon::getServiceHost(),
  LocalPort => $port,
  ReusePort => 1,
  Listen    => 5,
) || die "Can't open socket: $@";
Xormon::log("Service listening on port $port");

my $currentState;
my $currentCounters;
my $lastCounters = {};
my $allocated;          # use this to store allocated capacity per Tier (pool)
my $committed;          # use this to store committed capacity per Tier (pool)
my $svmSpace;           # use this to calculate SVM space metrics
my $volumeInodes;       # store volume inode usage percent
my $quota;              # store qtree quota usage


my $debug;
my $logger;

my $msdir = "$FindBin::Bin";

if ( !-d "$msdir/data" ) {
  mkdir "$msdir/data" || Xormon::log( "Cannot mkdir $msdir/data: $!" . __FILE__ . ":" . __LINE__ ) && return 0;
}
if ( !-d "$msdir/debug" ) {
  mkdir "$msdir/debug" || Xormon::log( "Cannot mkdir $msdir/debug $!" . __FILE__ . ":" . __LINE__ ) && return 0;
}

# waiting for a new client connection
my $client;
while ( $client = $server->accept() ) {

  my $pid;
  unless ( defined( $pid = fork() ) ) {
    Xormon::error("Wait for fork");
    sleep 5;
  }

  if ( $pid == 0 ) {

    # get information about a newly connected client
    my $client_address = $client->peerhost();
    my $client_port    = $client->peerport();
    Xormon::log("Connection from $client_address:$client_port");

    # received data template
    #
    # {
    #   "jwt"  : "<backendToken>",
    #   "task" : "<taskName>",
    #   "data" : {
    #     <configuration_from_hostcfg>
    #   }
    # }

    # read up to 2048 characters from the connected client
    my $data = "";
    $client->recv( $data, 2048 );

    my $decoded = Xormon::decode_json($data);

    Xormon::log( "Received task: " . $decoded->{task} );
    my $cfg = $decoded->{data};
    if ( exists $cfg->{debug} && $cfg->{debug} ) {
      $debug = $cfg->{debug};
    }
    $logger = XormonLogger->new( 'netapp', $cfg->{hostcfg_id}, $cfg->{hostalias} );

    # Netapp::file_write( "/tmp/naenv.dump", Dumper \%ENV );
    my $response = '';
    if ( $decoded->{task} eq "fetch" ) {

      $client->send("Task successfuly started");
      $client->shutdown(SHUT_WR);

      my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'netapp', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

      # target destinations check
      if (defined $decoded->{'destinations'}) {
          $xormon->setDestinations($decoded->{'destinations'});
      }

      process( $xormon, $cfg );

    }
    elsif ( $decoded->{task} eq "test" ) {

      # Xormon::log( "Decoded data: " . Dumper $cfg );
      $response = apitest( $client, $cfg );

      $client->send($response);
      $client->shutdown(SHUT_WR);

    }
    else {
      $response = "undefined task";

      $client->send($response);
      $client->shutdown(SHUT_WR);
    }

    exit();

  }
  else {
    $client->autoflush(1);
  }
}

sub process {
  my $xormon = shift;
  my $cfg    = shift;
  my @architecture;
  my $config;
  my $last_perf_timestamp;
  my $nodes;

  my $service_data_in  = $xormon->getData();
  my $service_data_out = {};
  if ( exists $service_data_in->{last_conf_timestamp} ) {
    $service_data_out->{last_conf_timestamp} = $service_data_in->{last_conf_timestamp};
  }

  $xormon->startJob( 'fetch', $cfg->{hostalias} );

  my $netapp = Netapp->new( { host => $cfg->{apiHost}, port => $cfg->{apiPort}, username => $cfg->{apiUsername}, password => $cfg->{apiPassword}, alias => $cfg->{hostalias} } );
  my $device = $netapp->readRestApi( { path => "/cluster", fields => "name,uuid" } );
  if ( !$device->{status} || !$device->{content}{uuid} ) {
    my $status = "Got no cluster UUID, skip stats processing.";
    $xormon->endJob( 'fetch', $cfg->{hostalias}, $status );
    $logger->error($status);
    Xormon::log( "Task [fetch] for " . $cfg->{hostalias} . " is done" );

    # apiPort optional → default conn-test port to 443 like Netapp->new does
    # (null apiPort would otherwise give IO::Socket PeerPort => undef and fail).
    my $connected = Test::connTest($cfg->{apiHost}, $cfg->{apiPort} || 443);
    if ($connected == 1) {
      $xormon->isConnected(1);
    }
    else {
      $xormon->isConnected(0, "Connection failed!");
      $xormon->hasData(-1);
      return "error";
    }
    exit;
  }
  else {
    $xormon->isConnected(1);
  }

  # device (cluster)
  my $device_arch = {
    "item_id"    => $cfg->{hostcfg_id},
    "cluster_id" => $device->{content}{uuid},
    "label"      => $cfg->{hostalias},
    "hw_type"    => "netapp",
    "subsystem"  => "device",
    "parents"    => [],
    "hostcfg_id" => $cfg->{hostcfg_id}
  };
  push( @architecture, $device_arch );

  use Storable;

  # Load old conters from file
  my $lastCountersFile = "$msdir/data/$cfg->{hostcfg_id}_lastCounters.file";
  if ( -r $lastCountersFile && -s $lastCountersFile ) {
    eval {
      $lastCounters = retrieve($lastCountersFile);
      1;
    }
      or do {
      $logger->error( "Could not retrieve data from '$lastCountersFile'. The file might be corrupted. Error: $@" );
      unlink($lastCountersFile);
    };
  }

  my $readCounters;

  # cluster
  $readCounters->{device} = [];
  my $cluster_api = $netapp->readRestApi( { path => "/cluster", fields => "name,uuid,statistics,version,location,contact,management_interfaces" } );
  if ( $cluster_api->{status} ) {
    # cluster space (merge keys with $currentState->{cluster} )
    my $cluster_space_api = $netapp->readRestApi( { path => "/storage/cluster", fields => "block_storage" } );
    if ( $cluster_space_api->{status} ) {
      @{ $cluster_api->{content} }{ keys %{ $cluster_space_api->{content} } } = values %{ $cluster_space_api->{content} };
    }
    push @{ $readCounters->{device} }, $cluster_api->{content};
    my $cluster_identity = $netapp->readRestApi( { path => "/private/cli/cluster/identity", fields => "" } );
    if ( $cluster_identity->{status} ) {
      $readCounters->{identity} = $cluster_identity->{content};
    }
    if ( $cluster_api->{content}{management_interfaces} ) {
      my $first_iface = $cluster_api->{content}{management_interfaces}[0];
      if ( $first_iface->{ip} && $first_iface->{ip}{address} ) {
        $readCounters->{ip_address} = $first_iface->{ip}{address};
      }
    }
  }
  my $apiResponse;

  # nodes
  $apiResponse = $netapp->readRestApi( { path => "/cluster/nodes", fields => "name,uuid,statistics,version,state,serial_number,model,system_id" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{system} = $apiResponse->{content};
  }

  # aggregates
  $apiResponse = $netapp->readRestApi( { path => "/storage/aggregates", fields => "statistics,node,space,state" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{pool} = $apiResponse->{content};
  }

  # snapmirrors
  if ( $cfg->{show_snapshot_table} ) {
    $apiResponse = $netapp->readRestApi( { path => "/snapmirror/relationships", fields => "source,destination,state,healthy,lag_time,group_type,exported_snapshot,transfer" } );
    if ( $apiResponse->{status} && $apiResponse->{records} ) {
      $readCounters->{snapmirror} = $apiResponse->{content};
    }
  }

  # volumes
  my $onlineVolumes = $netapp->readRestApi( { path => "/storage/volumes", fields => "name&state=online" } );
  if ( $onlineVolumes->{status} && $onlineVolumes->{records} ) {
    #Xormon::log( Dumper $apiResponse->{content} );
    foreach my $online_vol ( @{ $onlineVolumes->{content} } ) {
      my $vol_uuid = $online_vol->{uuid};
      my $volume = $netapp->readRestApi( { path => "/storage/volumes/$vol_uuid", fields => "statistics,space,aggregates,svm,autosize,snapshot_count,flexgroup,nas" } );
      if ( $volume->{status} ) {
        push @{ $readCounters->{volume} }, $volume->{content};
        if ( $cfg->{show_snapshot_table} ) {
          if ( $volume->{content}{snapshot_count} ) {
            # get volume snapshots if exist
            my $fields = "name,volume.uuid,create_time,size,delta";
            # reclaimable space disabled for now due to serious performance issues
            #if ( ! defined $volume->{content}{flexgroup} ) {
            #  $fields .= ",reclaimable_space";  # Calculating reclaimable space is not supported for FlexGroup volumes
            #}
            $apiResponse = $netapp->readRestApi( { path => "/storage/volumes/$vol_uuid/snapshots", fields => $fields } );
            if ( $apiResponse->{status} && $apiResponse->{records} ) {
              foreach my $snapshot ( @{ $apiResponse->{content} } ) {
                # exclude snapmirrors
                if ( $snapshot->{name} !~ /^snapmirror\./ ) {
                  push @{ $readCounters->{snapshot} }, $snapshot;
                }
              }
            }
          }
        }
      }
    }
  }
  # filter snapshot array for duplicate UUIDs
  my %seen;
  my @uniqueSnapshots = grep { !$seen{$_->{uuid}}++ } @{ $readCounters->{snapshot} };
  @{ $readCounters->{snapshot} } = @uniqueSnapshots;

  # qtrees
  $apiResponse = $netapp->readRestApi( { path => "/storage/qtrees", fields => "statistics,volume,svm,nas,path&name=!\"\"" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{qtree} = $apiResponse->{content};
  }

  # quotas
  $apiResponse = $netapp->readRestApi( { path => "/storage/quota/reports", fields => "volume,qtree,space&qtree.name=!\"\"" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $item ( @{ $apiResponse->{content} } ) {
      my $name = $item->{svm}{name}  . ":" . $item->{volume}{name} . "/" . $item->{qtree}{name};
      $quota->{ $name } = $item->{space};
    }
  }
  # Netapp::file_write( "debug/$device->{content}{uuid}-quota.dump", Dumper $quota );

  # luns
  $apiResponse = $netapp->readRestApi( { path => "/storage/luns", fields => "statistics,space,location,serial_number,os_type" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{lun} = $apiResponse->{content};
  }

  # eth ports
  $apiResponse = $netapp->readRestApi( { path => "/network/ethernet/ports", fields => "statistics,state,enabled,node" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{ethport} = $apiResponse->{content};
  }

  # fc ports
  $apiResponse = $netapp->readRestApi( { path => "/network/fc/ports", fields => "statistics,state,enabled,wwpn,wwnn" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{fcport} = $apiResponse->{content};
  }

  # drives
  $apiResponse = $netapp->readRestApi( { path => "/cluster/counter/tables/disk/rows", fields => "*", counters => "capacity|read_ops|write_ops|total_transfer_count|read_data|write_data|total_data|operation_latency" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{drive} = $apiResponse->{content};
  }

  # failed drives
  $apiResponse = $netapp->readRestApi( { path => "/storage/disks", fields => "outage,uid&container_type=broken" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{health}{broken_drives} = $apiResponse->{content};
  }

  # node stats
  $apiResponse = $netapp->readRestApi( { path => "/cluster/counter/tables/system:node/rows", fields => "*", counters => "time|cpu_elapsed_time|average_processor_busy_percent|read_ops|write_ops|other_ops|total_ops|iscsi_ops|fcp_ops|nfs_ops|cifs_ops|read_data|write_data|total_data|iscsi_data_sent|iscsi_data_received|network_data_sent|network_data_received|fcp_data_sent|fcp_data_received|read_latency|write_latency|other_latency|total_latency" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{node} = $apiResponse->{content};
  }

  # EMS for health status, get last 100 messages
  $apiResponse = $netapp->readRestApi( { path => "/support/ems/events", fields => "log_message,source,message.name,time&message.severity=emergency,alert,error&order_by=index", max_records => 100 } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    $readCounters->{ems} = $apiResponse->{content};
  }

  # SVMs
  my %svm;
  $apiResponse = $netapp->readRestApi( { path => "/protocols/san/iscsi/services", fields => "statistics" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $svm ( @{ $apiResponse->{content} } ) {
      my $svm_uuid = $svm->{svm}{uuid};
      $svm{ $svm_uuid }{name} ||= $svm->{svm}{name};
      $svm{ $svm_uuid }{iscsi}{statistics} = $svm->{statistics};
    }
  }
  $apiResponse = $netapp->readRestApi( { path => "/protocols/san/fcp/services", fields => "statistics" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $svm ( @{ $apiResponse->{content} } ) {
      my $svm_uuid = $svm->{svm}{uuid};
      $svm{ $svm_uuid }{name} ||= $svm->{svm}{name};
      $svm{ $svm_uuid }{fcp}{statistics} = $svm->{statistics};
    }
  }
  $apiResponse = $netapp->readRestApi( { path => "/protocols/cifs/services", fields => "statistics" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $svm ( @{ $apiResponse->{content} } ) {
      my $svm_uuid = $svm->{svm}{uuid};
      $svm{ $svm_uuid }{name} ||= $svm->{svm}{name};
      $svm{ $svm_uuid }{cifs}{statistics} = $svm->{statistics};
    }
  }
  $apiResponse = $netapp->readRestApi( { path => "/protocols/nfs/services", fields => "statistics" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $svm ( @{ $apiResponse->{content} } ) {
      my $svm_uuid = $svm->{svm}{uuid};
      $svm{ $svm_uuid }{name} ||= $svm->{svm}{name};
      $svm{ $svm_uuid }{nfs3}{statistics} = $svm->{statistics}{v3};
      $svm{ $svm_uuid }{nfs4}{statistics} = $svm->{statistics}{v4};
      $svm{ $svm_uuid }{nfs41}{statistics} = $svm->{statistics}{v41};
    }
  }
  if ( %svm ) {
    foreach my $svmuuid ( keys %svm ) {
      my $vserver = $svm{$svmuuid};
      $vserver->{uuid} = $svmuuid;
      push @{ $readCounters->{svm} }, $vserver;
    }
  }

  # volume inodes
  $apiResponse = $netapp->readRestApi( { path => "/private/cli/df", fields => "vserver,percent-inodes-used&fs-type=active" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $volume ( @{ $apiResponse->{content} } ) {
      $volumeInodes->{ $volume->{vserver} }{ $volume->{volume} } = $volume->{percent_inodes_used}
    }
  }

  Netapp::file_write( "debug/$device->{content}{uuid}.dump", Dumper $readCounters ) if $debug;
  # Netapp::file_write( "debug/$device->{content}{uuid}.dump", Dumper $readCounters->{svm} );

  my $status = "successful";

  my @healthStatus;
  my $globHS = "";
  my @statusReason = ();

  $apiResponse = $netapp->readRestApi( { path => "/private/cli/system/health/subsystem", fields => "health" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $subsys ( @{ $apiResponse->{content} } ) {
      if ( $subsys->{health} ne "ok" ) {
        $globHS = "error";
        push @statusReason, "subsystem $subsys->{subsystem}: $subsys->{health}";
      }
    }
  }

  if ( $readCounters->{health}{broken_drives} ) {
    $globHS = "error";
    foreach my $drive ( @{ $readCounters->{health}{broken_drives} } ) {
      push @statusReason, "Drive $drive->{name} failed";
    }
  }

  # Mediators check
  $apiResponse = $netapp->readRestApi( { path => "/cluster/mediators", fields => "reachable,peer_cluster.name" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    foreach my $item ( @{ $apiResponse->{content} } ) {
      if ( defined $item->{reachable} && ! $item->{reachable} ) {
        $globHS ||= "warning";
        push @statusReason, "Mediator $item->{peer_cluster}{name} unreachable";
      }
    }
  }

  foreach my $node ( @{ $readCounters->{system} } ) {
    my $state;
    if ( $node->{state} && $node->{state} eq "up" ) {
      $state = "ok";
      if ( $node->{model} ) {
        $nodes->{models}{$node->{model}} = 1;
      }
      if ( $node->{name} ) {
        $nodes->{names}{$node->{name}} = 1;
      }
      if ( $node->{serial_number} ) {
        $nodes->{serials}{$node->{serial_number}} = 1;
      }
    }
    else {
      $state  = "warning";
      if ( $globHS eq "ok" ) {
        $globHS = "warning";
      }
      push @statusReason, "Node $node->{name} is $node->{state}";
    }

    my $node_status = {
      "item_id" => $node->{uuid},
      "status"  => $state
    };
    push( @healthStatus, $node_status );

    my $arch = {
      item_id   => $node->{uuid},
      label     => $node->{name},
      hw_type   => "netapp",
      subsystem => "node",
      parents   => [ $cfg->{hostcfg_id} ],
      "hostcfg_id" => $cfg->{'hostcfg_id'}
    };
    push( @architecture, $arch );
  }

  foreach my $subsys (qw/device volume lun pool ethport fcport drive node snapshot svm qtree snapmirror/) {
    next unless $readCounters->{$subsys};

    foreach my $item ( @{ $readCounters->{$subsys} } ) {
      if ( $subsys eq "drive" ) {
        $item->{uuid} = $item->{id};
        $item->{name} = $item->{properties}{name};
      }
      elsif ( $subsys eq "node" ) {
        $item->{uuid} = $item->{properties}{uuid};
        $item->{name} = $item->{properties}{name};
      }
      elsif ( $subsys eq "qtree" ) {
        $item->{uuid} = Xormon::create_hash_key( encode_utf8($item->{svm}{name} . $item->{volume}{name} . $item->{name} ) );
        $item->{name} = $item->{svm}{name}  . ":" . $item->{volume}{name} . "/" . $item->{name};
      }
      if ( $item->{uuid} ) {
        my @parents = ( $cfg->{hostcfg_id} );
        if ( $subsys eq "device" ) {
          my $props;
          $props->{name}         = $item->{name}          if defined $item->{name};
          $props->{location}     = $item->{location}      if defined $item->{location};
          $props->{contact}      = $item->{contact}       if defined $item->{contact};
          # $props->{serial}       = $readCounters->{identity}{serialnumber} if defined $readCounters->{identity}{serialnumber};
          $props->{ip_address}   = $readCounters->{ip_address} if defined $readCounters->{ip_address};
          if ( defined $item->{version}{full} ) {
            # ( $props->{version} ) = split ":", $item->{version}{full};
            $props->{version} = "$item->{version}{generation}.$item->{version}{major}.$item->{version}{minor}";
          }
          if ( exists $nodes->{models} ) {
            $props->{model} = join ", ", sort keys %{ $nodes->{models} };
          }
          if ( exists $nodes->{names} ) {
            $props->{node_name} = join ", ", sort keys %{ $nodes->{names} };
          }
          if ( exists $nodes->{serials} ) {
            $props->{serial} = join ", ", sort keys %{ $nodes->{serials} };
          }
          $config->{ $cfg->{hostcfg_id} } = $props;
        }
        elsif ( $subsys eq "system" ) {
          my $props;
          $props->{serial}  = $item->{serial_number};
          if ($item->{model}) {
            $props->{model} = $item->{model};
          }
          if ( defined $item->{version}{full} ) {
            # ( $props->{version} ) = split ":", $item->{version}{full};
            $props->{version} = "$item->{version}{generation}.$item->{version}{major}.$item->{version}{minor}";
          }
          # $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "pool" ) {
          my $props;
          $props->{state}            = $item->{state}                               if defined $item->{state};
          $props->{physical_used}    = $item->{space}{block_storage}{physical_used} if defined $item->{space}{block_storage}{physical_used};
          $props->{efficiency_ratio} = sprintf( "%.3g", $item->{space}{efficiency}{ratio} ) if defined $item->{space}{efficiency}{ratio};
          $props->{efficiency_logical_used} = $item->{space}{efficiency}{logical_used}     if defined $item->{space}{efficiency}{logical_used};
          $props->{committed}        = $committed->{ $item->{uuid} }                 if defined $committed->{ $item->{uuid} };
          $props->{allocated}        = $allocated->{ $item->{uuid} }                 if defined $allocated->{ $item->{uuid} };

          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "volume" ) {
          if ( defined $item->{aggregates} ) {
            foreach my $aggr ( @{ $item->{aggregates} } ) {
              if ( $aggr->{uuid} ) {
                push @parents, $aggr->{uuid};
                if ( defined $item->{autosize} )  {
                  if ( $item->{autosize}{mode} ne "off" ) {
                    $committed->{ $aggr->{uuid} } += $item->{autosize}{maximum};
                  }
                  else {
                    $committed->{ $aggr->{uuid} } += $item->{space}{afs_total};
                  }
                }
                $allocated->{ $aggr->{uuid} } += $item->{space}{afs_total};
              }
            }
          }
          if ( defined $item->{svm} ) {

            # push @parents, $item->{svm}{uuid};
            if ( defined $item->{space} ) {
              my $space = $item->{space};
              $svmSpace->{ $item->{svm}{uuid} }{size}  += $item->{space}{size};
              $svmSpace->{ $item->{svm}{uuid} }{afs_total}  += $item->{space}{afs_total};
              $svmSpace->{ $item->{svm}{uuid} }{available}  += $item->{space}{available};
              $svmSpace->{ $item->{svm}{uuid} }{used}  += $item->{space}{used};
            }
          }
          if ( defined $item->{space}{snapshot} ) {
            my $props;
            $props->{snap_used_size} = $item->{space}{snapshot}{used} if defined $item->{space}{snapshot}{used};
            $props->{snap_reserved_size} = $item->{space}{snapshot}{reserve_size} if defined $item->{space}{snapshot}{reserve_size};
            $config->{ $item->{uuid} } = $props if $props;
          }
          if ( defined $item->{nas}{path} ) {
            $config->{ $item->{uuid} }{junction_path} = $item->{nas}{path};
          }
        }
        elsif ( $subsys eq "lun" ) {
          my $props;
          if ( defined $item->{serial_number} ) {
            $props->{serial}  = $item->{serial_number};
            $props->{lun_id}  = Xormon::formatWWN( lun_serial_to_naa( $item->{serial_number}) );
          }
          $props->{os_type} = $item->{os_type} if defined $item->{os_type};
          if ( exists $item->{location}{node} ) {
            push @parents, $item->{location}{node}{uuid};
            $props->{node} = $item->{location}{node}{name};
          }
          if ( exists $item->{location}{volume} ) {
            push @parents, $item->{location}{volume}{uuid};
            $props->{volume} = $item->{location}{volume}{name};
          }
          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "fcport" ) {
          next unless ( exists $item->{statistics} && exists $item->{statistics}{status} && $item->{statistics}{status} eq 'ok' );
          my $props;
          $props->{enabled} = $item->{enabled} if defined $item->{enabled};
          $props->{state}   = $item->{state} if defined $item->{state};
          $props->{wwn}     = $item->{wwpn} if defined $item->{wwpn};
          if ( defined $item->{node} ) {
            push @parents, $item->{node}{uuid};
          }

          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "ethport" ) {
          my $props;
          $props->{enabled} = $item->{enabled} if defined $item->{enabled};
          $props->{state}   = $item->{state}   if defined $item->{state};
          if ( defined $item->{node} ) {
            push @parents, $item->{node}{uuid};
            $item->{name} = $item->{node}{name} . "-" . $item->{name};
          }

          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "drive" && $item->{uuid} !~ "multiple-values" ) {
          my $props;
          $props->{speed} = $item->{properties}{speed} if defined $item->{properties}{speed};
          if ( defined $item->{properties}{'node.name'} ) {

            # push @parents, $item->{node}{uuid};
          }

          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "snapshot" ) {
          # push @parents, $item->{volume}{uuid};

          my $props;
          $props->{name} = $item->{name} if defined $item->{name};
          $props->{physical_capacity_used} = $item->{size} if defined $item->{size};
          # $props->{reclaimable_space} = $item->{reclaimable_space} if defined $item->{reclaimable_space};
          $props->{start_time} = $item->{create_time} if defined $item->{create_time};
          $props->{start_time} = substr $props->{start_time}, 0, -6;
          $props->{start_time} =~ s/T/ /;
          $props->{source_volume} = $item->{volume}{name} if defined $item->{volume}{name};
          $props->{size_consumed} = $item->{delta}{size_consumed} if defined $item->{delta}{size_consumed};
          $props->{status} = "n/a";
          if ( exists $config->{ $item->{volume}{uuid} } ) {
            $props->{logical_capacity_total} = $config->{ $item->{volume}{uuid} }{snap_reserved_size} if defined $config->{ $item->{volume}{uuid} }{snap_reserved_size};
          }

          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "qtree" ) {
          # push @parents, $item->{svm}{uuid};
          push @parents, $item->{volume}{uuid};
          my $props;
          $props->{svm_name} = $item->{svm}{name};
          $props->{svm_uuid} = $item->{svm}{uuid};
          $props->{mount_path} = $item->{path};
          $config->{ $item->{uuid} } = $props;
        }
        elsif ( $subsys eq "snapmirror" ) {
          my $props;
          $item->{name} = Xormon::create_hash_key( $item->{uuid} );
          $props->{source_path} = $item->{source}{path};
          $props->{destination_path} = $item->{destination}{path};
          $props->{state} = $item->{state};
          $props->{snapshot} = $item->{exported_snapshot};
          $props->{group_type} = $item->{group_type};
          $props->{bytes_transferred} = $item->{transfer}{bytes_transferred};
          if ( defined $item->{transfer}{total_duration} ) {
            $props->{transfer_duration} = seconds_to_human( iso8601_to_seconds( $item->{transfer}{total_duration} ) );
          }
          if ( defined $item->{lag_time} ) {
            $props->{lag_time} = seconds_to_human( iso8601_to_seconds( $item->{lag_time} ) );
          }
          $config->{ $item->{uuid} } = $props;
        }

        if ( $subsys ne "device" && $subsys ne "node" && $subsys ne "system") {
          my $arch = {
            item_id   => $item->{uuid},
            label     => $item->{name},
            hw_type   => "netapp",
            subsystem => $subsys,
            "hostcfg_id" => $cfg->{'hostcfg_id'},
            parents   => \@parents
          };
          if ( exists $item->{wwpn} ) {
            $arch->{wwn} = Xormon::formatWWN($item->{wwpn});
          }
          # A LUN's SCSI device identifier (NAA) is what hosts (e.g. ESXi) see
          # as naa.600a0980<serial-in-hex>. ONTAP's REST API exposes only the
          # ASCII serial_number, so derive the NAA here and publish it as the
          # LUN's wwn — this lets the Mapping page join a VMware datastore
          # extent (naa.<id>) to the backing NetApp LUN.
          if ( $subsys eq "lun" && defined $item->{serial_number} ) {
            my $naa = lun_serial_to_naa( $item->{serial_number} );
            $arch->{lun_id} = Xormon::formatWWN($naa) if defined $naa;
            $arch->{wwn} = ($arch->{lun_id}) if defined $naa;
          }
          push( @architecture, $arch );
        }
      }
    }

    if ( $subsys ne "system" ) {
      my $csv = countDeltas( $subsys, $readCounters->{$subsys}, $cfg->{hostcfg_id} );
      if ($csv) {
        my $timestamp = time;
        $last_perf_timestamp = $timestamp;
        # Netapp::file_write( "debug/$device->{content}{uuid}_${timestamp}_$subsys.csv", $csv ) if $debug;
        my $rc = $xormon->saveCSV( $csv, "netapp", $subsys );
        $logger->info("Save $subsys perf: $rc");
        if ( $rc eq "401" ) {
          $status = "unauthorized";
        }
        elsif ( $rc ne "201" ) {
          $status = "error";
        }
      }
    }

    # Netapp::file_write( "netapp.perf", "\n$subsys\n" . $csv );
  }

  $globHS ||= "ok";
  my $gStatus = {
    "item_id" => $cfg->{hostcfg_id},
    "status"  => $globHS,
    "data" => join( "\n", @statusReason )
  };
  push( @healthStatus, $gStatus );

  #save health status
  $xormon->saveStatus( \@healthStatus );


  if ( $last_perf_timestamp ) {
    $service_data_out->{last_perf_timestamp} = $last_perf_timestamp;
    $xormon->hasData(1);
  }
  else {
    # check current data
    if ( $service_data_out->{last_perf_timestamp} && ( ( time() - $service_data_out->{last_perf_timestamp} ) > 10800 ) ) {
      $xormon->hasData(0, "last available stats are older than 3 hours: " . localtime($service_data_out->{last_perf_timestamp}));
    }
    else {
      $xormon->hasData(0, "no available stats");
    }
  }

  # send architecture and conf data (only twice per hour)
  #
  if ( ! $service_data_in->{last_conf_timestamp} || ( time() - $service_data_in->{last_conf_timestamp} > 1800 ) || $debug ) {
    $service_data_out->{last_conf_timestamp} = time();

    getExtendedConfig( $cfg, $config, $netapp );

    #save architecture (must be FIRST — creates object_items needed by conf/events FK)
    my $rc_arch = $xormon->saveArchitecture( \@architecture );
    $logger->info("save architecture: $rc_arch");

    #save configuration
    my $rc_conf = $xormon->saveConfJSON($config);
    $logger->info("save configuration: $rc_conf");

    # save EMS events (after architecture — needs device item_id in object_items)
    if ( $readCounters->{ems} ) {
      my @events;
      my $hsdata;
      foreach my $event ( @{ $readCounters->{ems} } ) {
        my %alert = (
          level   => $event->{message}{severity} // "",
          time    => str2time($event->{time}) // "",
          id      => $event->{index} // "",
          type    => $event->{source} // "",
          code    => $event->{message}{name} // "",
          node    => $event->{node}{name} // "",
          message => $event->{log_message} // "",
        );
        push( @events, \%alert );
      }
      $hsdata->{ $cfg->{hostcfg_id} }{health_status_data} = encode_json( { events => \@events } );
      my $rc_hs = $xormon->saveConfJSON( $hsdata, 1 );
      $logger->info("save health status: $rc_hs");
    }
  }

  #
  # save microservice data
  #
  $xormon->saveData( $service_data_out );

  store( $currentCounters, $lastCountersFile );

  # Netapp::file_write( "data/$cfg->{hostcfg_id}_lastCounters.dump", Dumper $currentCounters );

  $xormon->endJob( 'fetch', $cfg->{hostalias}, $status );

  Xormon::log( "Task [fetch] for " . $cfg->{hostalias} . " is done" );

}

sub apitest {
  my $client    = shift;
  my $cfg       = shift;
  my $test      = Test->new($client);
  my @variables = ( "hostcfg_id", "hostalias", "apiHost", "apiPort", "apiUsername", "apiPassword" );
  foreach my $variable (@variables) {
    unless ( exists $cfg->{$variable} ) {
      $test->addSection( "Configuration check", 0, "Cannot continue, $variable is not configured!" );
      return test->stop();
    }
  }
  $test->addSection( "Configuration check", 1, "" );

  # apiPort is optional for NetApp (real ONTAP API is 443; the simulator runs
  # on a custom port). Netapp->new defaults the fetch port to 443 when unset,
  # so the conn-test must default the same way — otherwise a null apiPort makes
  # IO::Socket get PeerPort => undef and the test fails even though fetch works.
  my $connected = Test::connTest($cfg->{apiHost}, $cfg->{apiPort} || 443);
  if ($connected == 1) {
    $test->addSection("Connection test", 1, "TCP connection to " . $cfg->{apiHost} . ":" . ( $cfg->{apiPort} || 443 ) . " is OK");
  }
  else {
    $test->addSection("Connection test", 0, "TCP connection to " . $cfg->{apiHost} . ":" . ( $cfg->{apiPort} || 443 ) . " has failed!");
    $test->stop();
  }

  my $netapp = Netapp->new( { host => $cfg->{apiHost}, port => $cfg->{apiPort}, username => $cfg->{apiUsername}, password => $cfg->{apiPassword} } );

  my $cluster = $netapp->readRestApi( { path => "/cluster", fields => "version" } );

  #warn Dumper $cluster;
  if ( !$cluster->{status} ) {
    $test->addSection( "Cluster version", 0, $cluster->{content} );
    return $test->stop();
  }
  else {
    $test->addSection( "Cluster version", 1, $cluster->{content}{version}{full} );
  }

  my $nodes = $netapp->readRestApi( { path => "/cluster/nodes", fields => "name,serial-number,uptime" } );
  my @rows;
  if ( $nodes->{records} ) {
    foreach my $node ( sort { ncmp( $a->{name}, $b->{name} ) } @{ $nodes->{content} } ) {
      my @parts  = gmtime( $node->{uptime} );
      my $uptime = sprintf( "%d day(s), %d:%02d:%02d", @parts[ 7, 2, 1, 0 ] );
      push( @rows, "$node->{name}: uptime $uptime\n" );
    }
    $test->addSection( "Cluster nodes", 1, \@rows );

  }
  else {
    $test->addSection( "Cluster nodes", 0, "Cannot get node info" );
    return test->stop();
  }
  return $test->stop();
}

sub countDeltas {
  my ( $subsys, $itemList, $cfg_id ) = @_;
  my $lines;

  if ( grep { $_ eq $subsys } qw/device volume lun pool fcport qtree/ ) {
    if ( $subsys eq 'pool' ) {
      push @$lines, "item_id;time;io_rate;read_io;write_io;data_rate;read;write;resp_t;resp_t_r;resp_t_w;capacity_total;capacity_used;capacity_free;virtual_capacity_total;capacity_oversubscr;capacity_oversubscr_percent;capacity_used_percent;block_size;block_size_r;block_size_w";
    }
    elsif ( $subsys eq 'volume') {
      push @$lines, "item_id;time;io_rate;read_io;write_io;data_rate;read;write;resp_t;resp_t_r;resp_t_w;capacity_total;capacity_used;capacity_free;capacity_used_percent;block_size;block_size_r;block_size_w;snapshot_capacity_used;snapshot_capacity_used_percent;snapshot_reserve_used_percent;inodes_allocated_percent";
    }
    elsif ( $subsys eq 'fcport' ) {
      push @$lines, "item_id;time;io_rate;read_io;write_io;data_rate;read;write;resp_t;resp_t_r;resp_t_w";
    }
    elsif ( $subsys eq 'qtree' ) {
      push @$lines, "item_id;time;io_rate;read_io;write_io;data_rate;read;write;capacity_total;capacity_used;capacity_used_percent";
    }
    else {
      push @$lines, "item_id;time;io_rate;read_io;write_io;data_rate;read;write;resp_t;resp_t_r;resp_t_w;capacity_total;capacity_used;capacity_free;capacity_used_percent";
    }
    foreach my $item ( @{$itemList} ) {
      if ( $item->{uuid} ) {
        if ( defined $item->{statistics} && $item->{statistics}{status} ne "error" ) {
          # statistics status enum:
          #   ok, error, partial_no_data, partial_no_uuid, partial_no_response, partial_other_error, negative_delta, backfilled_data, inconsistent_delta_time, inconsistent_old_data
          #
          if ( $subsys eq "device" ) {
            $item->{uuid} = $cfg_id;
            # $logger->info("####### DEVICE UUID: $item->{uuid}");
          }
          $currentCounters->{$subsys}{ $item->{uuid} } = $item;
          if ( exists $lastCounters->{$subsys}{ $item->{uuid} } ) {
            my $currstats = $item->{statistics};
            my $laststats = $lastCounters->{$subsys}{ $item->{uuid} }{statistics};
            my $calculated;
            my $currtime = str2time( $currstats->{timestamp} );
            my $lasttime = str2time( $laststats->{timestamp} );
            my $delta    = $currtime - $lasttime;
            next if ! $delta;

            # warn "$currtime, $lasttime, $delta";
            my $line = "$item->{uuid};$currtime";

            my @categories = qw/iops_raw throughput_raw/;
            if ( $subsys ne "qtree" ) {
              push @categories, "latency_raw";
            }

            foreach my $category ( @categories ) {
              foreach my $metric (qw/total read write/) {
                if ( !( ( defined $currstats->{$category}{$metric} && $currstats->{$category}{$metric} > 0 ) && ( defined $laststats->{$category}{$metric} && $laststats->{$category}{$metric} >= 0 ) ) ) {
                  $line .= ";";
                  next;
                }
                if ( $currstats->{$category}{$metric} == $laststats->{$category}{$metric} ) {
                  $calculated->{$category}{$metric} = 0;
                }
                elsif ( $currstats->{$category}{$metric} > $laststats->{$category}{$metric} ) {
                  if ( $category eq 'latency_raw' ) {
                    if ( $calculated->{iops_raw}{$metric} > 0 ) {
                      $calculated->{$category}{$metric} = sprintf( "%.4g", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta / $calculated->{iops_raw}{$metric} / 1e3 );
                    }
                    else {
                      $calculated->{$category}{$metric} = "";
                    }
                  }

                  # elsif ( $category eq 'throughput_raw' ) {
                  #   $calculated->{$category}{$metric} = sprintf( "%.2f", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta / 1024 );
                  # }
                  else {
                    $calculated->{$category}{$metric} = sprintf( "%.4g", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta );
                  }
                }
                else {
                  $calculated->{$category}{$metric} = "";
                }
                $line .= ";$calculated->{$category}{$metric}";
              }
            }
            if ( $subsys eq "device" ) {
              if ( $item->{block_storage} ) {
                foreach my $metric (qw/size used available/) {
                  if ( defined $item->{block_storage}{$metric} ) {
                    $line .= ";" . sprintf( "%.4g", $item->{block_storage}{$metric} );
                  }
                  elsif ( $metric eq "available" && defined $item->{block_storage}{size} && defined $item->{block_storage}{used} ) {
                    $line .= ";" . sprintf( "%.4g", $item->{block_storage}{size} - $item->{block_storage}{used} );
                  }
                  else {
                    $line .= ";";
                  }
                }
                if ( $item->{block_storage}{size} > 0 ) {
                  $line .= ";" . sprintf( "%.5g", ( $item->{block_storage}{used} / $item->{block_storage}{size} ) * 100 );
                }
                else {
                  $line .= ";";
                }
              }
            }
            elsif ( $subsys eq "pool" ) {
              if ( $item->{space} && $item->{space}{block_storage} ) {
                foreach my $metric (qw/size used available/) {
                  if ( defined $item->{space}{block_storage}{$metric} ) {
                    $line .= ";" . sprintf( "%.4g", $item->{space}{block_storage}{$metric} );
                  }
                  else {
                    $line .= ";";
                  }
                }
                if ( defined $allocated->{ $item->{uuid} } && $item->{space}{block_storage}{size} > 0 && $allocated->{ $item->{uuid} } > $item->{space}{block_storage}{size} ) {
                  $line .= ";" . sprintf( "%.5g", $allocated->{ $item->{uuid} } );
                  $line .= ";" . sprintf( "%.5g", $allocated->{ $item->{uuid} } - $item->{space}{block_storage}{size} );
                  $line .= ";" . sprintf( "%.5g", ( $allocated->{ $item->{uuid} } / $item->{space}{block_storage}{size} ) * 100 );
                }
                else {
                  $line .= ";;;";
                }
                if ( $item->{space}{block_storage}{size} > 0 ) {
                  $line .= ";" . sprintf( "%.5g", ( $item->{space}{block_storage}{used} / $item->{space}{block_storage}{size} ) * 100 );
                }
                else {
                  $line .= ";";
                }
              }
              foreach my $metric (qw/total read write/) {
                $line .= ";" . calculate_block_size( $calculated->{iops_raw}{$metric}, $calculated->{throughput_raw}{$metric} );
              }
            }
            elsif ( $subsys eq "volume" ) {
              my $rsize;
              if ( $item->{space} ) {
                foreach my $metric (qw/size used available/) {
                  $rsize->{$metric} = $item->{space}{$metric};
                }
                $rsize->{used} = $rsize->{size} - $rsize->{available};

                foreach my $metric (qw/size used available/) {
                  if ( defined $rsize->{$metric} ) {
                    $line .= ";" . sprintf( "%.4g", $rsize->{$metric} );
                  }
                  else {
                    $line .= ";";
                  }
                }
                if ( $item->{space}{size} > 0 ) {
                  $line .= ";" . sprintf( "%.5g", ( $rsize->{used} / $rsize->{size} ) * 100 );
                }
                else {
                  $line .= ";";
                }
              }
              foreach my $metric (qw/total read write/) {
                $line .= ";";
                if ( defined $calculated->{iops_raw}{$metric} && defined $calculated->{throughput_raw}{$metric} ) {
                  $line .= calculate_block_size( $calculated->{iops_raw}{$metric}, $calculated->{throughput_raw}{$metric} );
                }
              }
              if ( $item->{space}{snapshot} ) {
                $line .= ";" . sprintf( "%.4g", $item->{space}{snapshot}{used} );
                $line .= ";" . sprintf( "%.3g", ( $item->{space}{snapshot}{used} / $rsize->{size} ) * 100 );
                $line .= ";" . sprintf( "%.3g", $item->{space}{snapshot}{space_used_percent} );
              }
              else {
                $line .= ";" x 3;
              }
              if ( $item->{svm}{uuid} && defined $volumeInodes->{ $item->{svm}{name} } && defined $volumeInodes->{ $item->{svm}{name} }{ $item->{name} } ) {
                $line .= ";" . $volumeInodes->{ $item->{svm}{name} }{ $item->{name} };
              }
              else {
                $line .= ";";
              }
            }
            elsif ( $subsys eq "lun" ) {
              if ( $item->{space} ) {
                if ( defined $item->{space}{size} && defined $item->{space}{used} ) {
                  $line .= ";" . sprintf( "%.4g;", $item->{space}{size} ) . sprintf( "%.4g;", $item->{space}{used} ) . sprintf( "%.4g", $item->{space}{size} - $item->{space}{used} );
                }
              }
            }
            elsif ( $subsys eq "qtree" ) {
              if ( defined $quota->{ $item->{name} } ) {
                my $space = $quota->{ $item->{name} };
                $line .= ";" . ( defined $space->{hard_limit} ? sprintf( "%.4g", $space->{hard_limit} ) : "" );
                if ( exists $space->{used} ) {
                  $line .= ";" . ( defined $space->{used}{total} ? sprintf( "%.4g", $space->{used}{total} ) : "" );
                  $line .= ";" . ( defined $space->{used}{hard_limit_percent} ? sprintf( "%.4g", $space->{used}{hard_limit_percent} ) : "" );
                }
                else {
                  $line .= ";" x 2;
                }
              }
              else {
                $line .= ";" x 3;
              }
            }
            push @$lines, $line;
          }
        }
      }
    }
  }
  elsif ( $subsys eq "ethport" ) {
    push @$lines, "item_id;time;data_rate;read;write;read_packet;read_error;write_packet;write_error;packet_rate";
    foreach my $item ( @{$itemList} ) {
      if ( $item->{uuid} ) {
        if ( exists $item->{statistics} && defined $item->{statistics}{timestamp} ) {
          $currentCounters->{$subsys}{ $item->{uuid} } = $item;
          if ( exists $lastCounters->{$subsys}{ $item->{uuid} } ) {
            my $currstats = $item->{statistics};
            my $laststats = $lastCounters->{$subsys}{ $item->{uuid} }{statistics};
            my $calculated;
            my $currtime = str2time( $currstats->{timestamp} );
            my $lasttime = str2time( $laststats->{timestamp} );
            my $delta    = $currtime - $lasttime;
            # warn "$currtime, $lasttime, $delta";
            next if ! $delta;

            my $line = "$item->{uuid};$currtime";

            foreach my $category (qw/throughput_raw device/) {
              if ( $category eq "throughput_raw" ) {
                foreach my $metric (qw/total read write/) {
                  if ( !( ( defined $currstats->{$category}{$metric} && $currstats->{$category}{$metric} > 0 ) && ( defined $laststats->{$category}{$metric} && $laststats->{$category}{$metric} >= 0 ) ) ) {
                    $line .= ";";
                    next;
                  }
                  if ( $currstats->{$category}{$metric} == $laststats->{$category}{$metric} ) {
                    $calculated->{$category}{$metric} = 0;
                  }
                  elsif ( $currstats->{$category}{$metric} > $laststats->{$category}{$metric} ) {
                    $calculated->{$category}{$metric} = sprintf( "%.4g", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta );
                  }
                  else {
                    $calculated->{$category}{$metric} = "";
                  }
                  $line .= ";$calculated->{$category}{$metric}";
                }
              }
              elsif ( $category eq "device" ) {
                foreach my $direction (qw/receive_raw transmit_raw/) {
                  foreach my $metric (qw/packets errors/) {
                    if ( !( ( defined $currstats->{$category}{$direction}{$metric} && $currstats->{$category}{$direction}{$metric} > 0 ) && ( defined $laststats->{$category}{$direction}{$metric} && $laststats->{$category}{$direction}{$metric} >= 0 ) ) ) {
                      $line .= ";";
                      next;
                    }
                    if ( $currstats->{$category}{$direction}{$metric} == $laststats->{$category}{$direction}{$metric} ) {
                      $calculated->{$category}{$direction}{$metric} = 0;
                    }
                    elsif ( $currstats->{$category}{$direction}{$metric} > $laststats->{$category}{$direction}{$metric} ) {
                      $calculated->{$category}{$direction}{$metric} = sprintf( "%.4g", ( $currstats->{$category}{$direction}{$metric} - $laststats->{$category}{$direction}{$metric} ) / $delta );
                    }
                    else {
                      $calculated->{$category}{$direction}{$metric} = "";
                    }
                    $line .= ";$calculated->{$category}{$direction}{$metric}";
                  }
                }
                {
                  no warnings 'uninitialized';
                  $line .= ";" . ( $calculated->{$category}{receive_raw}{packets} + $calculated->{$category}{transmit_raw}{packets} );
                }
              }
            }
            push @$lines, $line;
          }
        }
      }
    }
  }
  elsif ( $subsys eq 'node' ) {
    push @$lines, "item_id;time;io_rate;read_io;write_io;data_rate;read;write;resp_t;resp_t_r;resp_t_w;iscsi_ops;fcp_ops;nfs_ops;cifs_ops;iscsi_data_sent;iscsi_data_received;network_data_sent;network_data_received;fcp_data_sent;fcp_data_received;cpu_busy";

    foreach my $item ( @{$itemList} ) {
      if ( defined $item->{properties} && defined $item->{properties}{uuid} ) {
        my $uuid = $item->{properties}{uuid};
        $currentCounters->{$subsys}{$uuid}       = $item;
        $currentCounters->{$subsys}{$uuid}{uuid} = $uuid;
        $currentCounters->{$subsys}{$uuid}{name} = $item->{properties}{name};
        if ( exists $lastCounters->{$subsys}{$uuid} && ref $lastCounters->{$subsys}{$uuid} eq "HASH" ) {
          my $currstats = $item->{counters};
          my $laststats = $lastCounters->{$subsys}{$uuid}{counters};
          my $calculated;
          my $currtime = $item->{counters}{time};
          my $lasttime = $lastCounters->{$subsys}{$uuid}{counters}{time};
          my $delta    = $currtime - $lasttime;
          next if ! $delta;

          # warn "$currtime, $lasttime, $delta";
          my $line = "$uuid;$currtime";

          foreach my $metric (qw/total_ops read_ops write_ops total_data read_data write_data total_latency read_latency write_latency iscsi_ops fcp_ops nfs_ops cifs_ops iscsi_data_sent iscsi_data_received network_data_sent network_data_received fcp_data_sent fcp_data_received average_processor_busy_percent cpu_elapsed_time/) {
            if ( !( ( defined $currstats->{$metric} && $currstats->{$metric} > 0 ) && ( defined $laststats->{$metric} && $laststats->{$metric} >= 0 ) ) ) {
              $line .= ";";
              next;
            }
            if ( $currstats->{$metric} == $laststats->{$metric} ) {
              $calculated->{$metric} = 0;
            }
            elsif ( $currstats->{$metric} > $laststats->{$metric} ) {
              if ( $metric eq 'read_latency' ) {
                if ( $calculated->{read_ops} > 0 ) {
                  $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta / $calculated->{read_ops} / 1e3 );
                }
                else {
                  $calculated->{$metric} = "";
                }
              }
              elsif ( $metric eq 'write_latency' ) {
                if ( $calculated->{write_ops} > 0 ) {
                  $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta / $calculated->{write_ops} / 1e3 );
                }
                else {
                  $calculated->{$metric} = "";
                }
              }
              elsif ( $metric eq 'other_latency' ) {
                if ( $calculated->{other_ops} > 0 ) {
                  $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta / $calculated->{other_ops} / 1e3 );
                }
                else {
                  $calculated->{$metric} = "";
                }
              }
              elsif ( $metric eq 'total_latency' ) {
                if ( $calculated->{total_ops} > 0 ) {
                  $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta / $calculated->{total_ops} / 1e3 );
                }
                else {
                  $calculated->{$metric} = "";
                }
              }
              else {
                $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta );
              }
            }
            else {
              $calculated->{$metric} = "";
            }
            if ( $metric eq 'average_processor_busy_percent' ) {
              next;
            }
            if ( $metric eq 'cpu_elapsed_time' && $calculated->{$metric} > 0 ) {
              $line .= ";" . sprintf( "%.4g", ( $calculated->{average_processor_busy_percent} / $calculated->{$metric} * 100 ) );
            }
            else {
              $line .= ";$calculated->{$metric}";
            }
          }

          #if ( $item->{capacity} ) {
          #  if ( defined $item->{space}{$metric} ) {
          #    $line .= ";" . sprintf( "%.4g", $item->{space}{$metric} );
          #  }
          #  else {
          #    $line .= ";";
          #  }
          #}
          push @$lines, $line;
        }
      }
    }
  }
  elsif ( $subsys eq 'svm' ) {
    push @$lines, "item_id;time;iscsi_io_rate;iscsi_read_io;iscsi_write_io;iscsi_data_rate;iscsi_read;iscsi_write;iscsi_resp_t;iscsi_resp_t_r;iscsi_resp_t_w;fcp_io_rate;fcp_read_io;fcp_write_io;fcp_data_rate;fcp_read;fcp_write;fcp_resp_t;fcp_resp_t_r;fcp_resp_t_w;cifs_io_rate;cifs_read_io;cifs_write_io;cifs_data_rate;cifs_read;cifs_write;cifs_resp_t;cifs_resp_t_r;cifs_resp_t_w;nfs3_io_rate;nfs3_read_io;nfs3_write_io;nfs3_data_rate;nfs3_read;nfs3_write;nfs3_resp_t;nfs3_resp_t_r;nfs3_resp_t_w;nfs4_io_rate;nfs4_read_io;nfs4_write_io;nfs4_data_rate;nfs4_read;nfs4_write;nfs4_resp_t;nfs4_resp_t_r;nfs4_resp_t_w;nfs41_io_rate;nfs41_read_io;nfs41_write_io;nfs41_data_rate;nfs41_read;nfs41_write;nfs41_resp_t;nfs41_resp_t_r;nfs41_resp_t_w;capacity_used;capacity_free;capacity_used_percent";

    foreach my $item ( @{$itemList} ) {
      if ( defined $item->{uuid} ) {
        # warn $item->{uuid};
        my $lineBegin;
        my $line;
        $currentCounters->{$subsys}{ $item->{uuid} } = $item;
        foreach my $proto ( qw/iscsi fcp cifs nfs3 nfs4 nfs41/ ) {
          if ( defined $item->{$proto}{statistics} && $item->{$proto}{statistics}{status} ne "error" ) {
            # warn "has $proto stats";
            if ( exists $lastCounters->{$subsys}{ $item->{uuid} } ) {
              # warn "has $proto last counters";
              my $currstats = $item->{$proto}{statistics};
              my $laststats = $lastCounters->{$subsys}{ $item->{uuid} }{$proto}{statistics};
              my $calculated;
              my $currtime = str2time( $currstats->{timestamp} );
              my $lasttime = str2time( $laststats->{timestamp} );
              my $delta    = $currtime - $lasttime;
              next if ! $delta;

              # warn "$currtime, $lasttime, $delta";
              $lineBegin ||= "$item->{uuid};$currtime";

              foreach my $category (qw/iops_raw throughput_raw latency_raw/) {
                foreach my $metric (qw/total read write/) {
                  if ( !( ( defined $currstats->{$category}{$metric} && $currstats->{$category}{$metric} > 0 ) && ( defined $laststats->{$category}{$metric} && $laststats->{$category}{$metric} >= 0 ) ) ) {
                    $calculated->{$category}{$metric} = "";
                  }
                  elsif ( $currstats->{$category}{$metric} == $laststats->{$category}{$metric} ) {
                    if ( $category eq 'latency_raw' ) {
                      $calculated->{$category}{$metric} = "";
                    }
                     else {
                      $calculated->{$category}{$metric} = 0;
                    }
                  }
                  elsif ( $currstats->{$category}{$metric} > $laststats->{$category}{$metric} ) {
                    if ( $category eq 'latency_raw' ) {
                      if ( $calculated->{iops_raw}{$metric} > 0 ) {
                        $calculated->{$category}{$metric} = sprintf( "%.4g", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta / $calculated->{iops_raw}{$metric} / 1e3 );
                      }
                      else {
                        $calculated->{$category}{$metric} = "";
                      }
                    }

                    # elsif ( $category eq 'throughput_raw' ) {
                    #   $calculated->{$category}{$metric} = sprintf( "%.2f", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta / 1024 );
                    # }
                    else {
                      $calculated->{$category}{$metric} = sprintf( "%.4g", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta );
                    }
                  }
                  else {
                    $calculated->{$category}{$metric} = "";
                  }
                  $line .= ";$calculated->{$category}{$metric}";
                }
              }
            }
            else {
              $line .= ";" x 9;
            }
          }
          else {
            $line .= ";" x 9;
          }
        }
        if ( defined $svmSpace->{ $item->{uuid} } ) {
          $line .= ";" . sprintf( "%.3g", $svmSpace->{ $item->{uuid} }{used} );
          $line .= ";" . sprintf( "%.3g", $svmSpace->{ $item->{uuid} }{available} );
          $line .= ";" . sprintf( "%.3g", ( $svmSpace->{ $item->{uuid} }{used} / $svmSpace->{ $item->{uuid} }{afs_total} ) * 100 );
          # $svm->{$ssvm}{percent_afs} = sprintf "%.3g", $svm->{$ssvm}{used_by_afs} / $svm->{$ssvm}{afs_total} * 100;
          # $svm->{$ssvm}{size} = format_capacity($svm->{$ssvm}{size});
          # $svm->{$ssvm}{available} = format_capacity($svm->{$ssvm}{available});
          # $svm->{$ssvm}{used} = format_capacity($svm->{$ssvm}{used});
          # $svm->{$ssvm}{afs_total} = format_capacity($svm->{$ssvm}{afs_total});
        }
        else {
          $line .= ";" x 3;
        }
        if ( $lineBegin && $line ) {
          push @$lines, $lineBegin . $line;
        }
      }
    }
  }
  elsif ( $subsys eq "drive" ) {
    push @$lines, "item_id;time;read_io;write_io;io_rate;read;write;data_rate;resp_t";
    foreach my $item ( @{$itemList} ) {
      if ( defined $item->{id} && $item->{id} !~ "multiple-values" ) {
        $currentCounters->{$subsys}{ $item->{id} } = $item;
        my $currtime = time();
        $currentCounters->{$subsys}{ $item->{id} }{timestamp} = $currtime;
        $currentCounters->{$subsys}{ $item->{id} }{uuid}      = $item->{id};
        $currentCounters->{$subsys}{ $item->{id} }{name}      = $item->{properties}{name};
        if ( exists $lastCounters->{$subsys}{ $item->{id} } && ref $lastCounters->{$subsys}{ $item->{id} } eq "HASH" ) {
          my $currstats = $item->{counters};
          my $laststats = $lastCounters->{$subsys}{ $item->{id} }{counters};
          my $calculated;
          my $lasttime = $lastCounters->{$subsys}{ $item->{id} }{timestamp};
          my $delta    = $currtime - $lasttime;
          next if ! $delta;

          # warn "$currtime, $lasttime, $delta";
          my $line = "$item->{id};$currtime";

          foreach my $metric (qw/read_ops write_ops total_transfer_count read_data write_data total_data operation_latency/) {
            if ( !( ( defined $currstats->{$metric} && $currstats->{$metric} > 0 ) && ( defined $laststats->{$metric} && $laststats->{$metric} >= 0 ) ) ) {
              $line .= ";";
              next;
            }
            if ( $currstats->{$metric} == $laststats->{$metric} ) {
              $calculated->{$metric} = 0;
            }
            elsif ( $currstats->{$metric} > $laststats->{$metric} ) {
              if ( $metric eq 'operation_latency' ) {
                if ( $calculated->{total_transfer_count} > 0 ) {
                  $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta / $calculated->{total_transfer_count} / 1e3 );
                }
                else {
                  $calculated->{$metric} = "";
                }
              }

              # elsif ( $category eq 'throughput_raw' ) {
              #   $calculated->{$category}{$metric} = sprintf( "%.2f", ( $currstats->{$category}{$metric} - $laststats->{$category}{$metric} ) / $delta / 1024 );
              # }
              else {
                $calculated->{$metric} = sprintf( "%.4g", ( $currstats->{$metric} - $laststats->{$metric} ) / $delta );
              }
            }
            else {
              $calculated->{$metric} = "";
            }
            $line .= ";$calculated->{$metric}";
          }

          #if ( $item->{capacity} ) {
          #  if ( defined $item->{space}{$metric} ) {
          #    $line .= ";" . sprintf( "%.4g", $item->{space}{$metric} );
          #  }
          #  else {
          #    $line .= ";";
          #  }
          #}
          push @$lines, $line;
        }
      }
    }
  }
  if ( defined $lines && scalar @$lines > 1 ) {
    return join( "\n", @$lines );
  }
  else {
    return "";
  }
}


sub getExtendedConfig {
  my ( $cfg, $config, $netapp ) = @_;
  my $apiResponse;

  # CIFS shares
  $apiResponse = $netapp->readRestApi( { path => "/protocols/cifs/shares", fields => "svm,volume,name,path" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    my @records;
    foreach my $item ( @{ $apiResponse->{content} } ) {
      push @records, { name => $item->{name}, path => $item->{path}, svm_name => $item->{svm}{name}, svm_uuid => $item->{svm}{uuid}, volume_name => $item->{volume}{name}, volume_uuid => $item->{volume}{uuid} };
    }
    $config->{ $cfg->{hostcfg_id} }{cifs_shares} = encode_json(\@records) ;
  }

  # CIFS sessions
  $apiResponse = $netapp->readRestApi( { path => "/protocols/cifs/sessions", fields => "authentication,protocol,client_ip,user,open_shares,open_files,connected_duration,idle_duration" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    my @records;
    foreach my $item ( @{ $apiResponse->{content} } ) {
      push @records, { user => $item->{user}, client_ip => $item->{client_ip}, protocol => $item->{protocol}, connected_duration => iso8601_to_seconds( $item->{connected_duration} ), idle_duration => iso8601_to_seconds( $item->{idle_duration} ), open_shares => $item->{open_shares}, open_files => $item->{open_files} };
    }
    $config->{ $cfg->{hostcfg_id} }{cifs_sessions} = encode_json(\@records);
  }

  # NFS export policies
  $apiResponse = $netapp->readRestApi( { path => "/protocols/nfs/export-policies", fields => "name,rules.clients,rules.protocols,svm&rules.protocols=nfs*|any" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    my @records;
    foreach my $item ( @{ $apiResponse->{content} } ) {
      my @matches   = map { $_->{match} } map { @{ $_->{clients} } } @{ $item->{rules} };
      my @protocols = map { @{ $_->{protocols} } } @{ $item->{rules} };
      @protocols    = uniq @protocols;

      push @records, { name => $item->{name}, protocols => join( ", ", @protocols ), clients => join( ", ", @matches ), svm_name => $item->{svm}{name}, svm_uuid => $item->{svm}{uuid} };
    }
    $config->{ $cfg->{hostcfg_id} }{nfs_export_policies} = encode_json(\@records);
  }

  # NFS connected
  $apiResponse = $netapp->readRestApi( { path => "/protocols/nfs/connected-clients", fields => "client_ip,volume,svm,protocol,idle_duration,export_policy" } );
  if ( $apiResponse->{status} && $apiResponse->{records} ) {
    my @records;
    foreach my $item ( @{ $apiResponse->{content} } ) {
      push @records, { client_ip => $item->{client_ip}, protocol => $item->{protocol}, export_policy => $item->{export_policy}{name}, idle_duration => iso8601_to_seconds( $item->{idle_duration} ),  svm_name => $item->{svm}{name}, svm_uuid => $item->{svm}{uuid}, volume_name => $item->{volume}{name}, volume_uuid => $item->{volume}{uuid} };
    }
    $config->{ $cfg->{hostcfg_id} }{nfs_sessions} = encode_json(\@records);
  }
}


sub calculate_block_size {
  my ( $io_rate, $data_rate ) = @_;
  my $block_size;

  if ( defined $io_rate && Xormon::isdigit($io_rate) && defined $data_rate ) {
    $block_size = $io_rate == 0 ? 0 : Xormon::formatNumberByType( "float4", $data_rate / $io_rate );
  }

  return $block_size;
}
# $currentState->{volumes} = $netapp->readRestApi( { path => "/storage/volumes", fields => "statistics,space,aggregates,svm" } );

sub iso8601_to_seconds {
  my $formatted_date = shift;
  return "" if ! defined $formatted_date;
  if ( $formatted_date =~ /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/ ) {
    my ($hours, $minutes, $seconds) = ($1 // 0, $2 // 0, $3 // 0);
    my $total_seconds = ($hours * 3600) + ($minutes * 60) + $seconds;
    return $total_seconds;
  }
}

sub seconds_to_human {
    my $s = shift;
    return "" if ! defined $s;

    return "0s" if $s == 0;

    my $h = int($s / 3600);
    my $m = int(($s % 3600) / 60);
    my $sec = $s % 60;

    my @parts;
    push @parts, "${h}h"   if $h > 0;
    push @parts, "${m}m"   if $m > 0;
    push @parts, "${sec}s" if $sec > 0;

    return join(" ", @parts);
}

# Convert an ONTAP LUN serial_number to the SCSI NAA identifier that SAN hosts
# report for the LUN. NetApp uses an IEEE Registered Extended (NAA type 6)
# identifier: the fixed NetApp prefix 600a0980 followed by the hex encoding of
# the 12-character ASCII serial_number (12 bytes -> 24 hex), giving the full
# 16-byte / 32-hex naa.6... id (e.g. serial "2FiVN]FUgN+E" ->
# naa.600a0980324669564e5d4655674e2b45). Returns undef for an empty serial.
sub lun_serial_to_naa {
    my ($serial) = @_;
    return undef if ! defined $serial || $serial eq "";
    my $hex = join "", map { sprintf( "%02x", ord($_) ) } split //, $serial;
    return "600a0980" . $hex;
}

$server->close();
