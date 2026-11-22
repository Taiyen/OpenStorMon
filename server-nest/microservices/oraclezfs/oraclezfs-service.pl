use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib '../../../perl-modules';
use OracleZFS;
use Xormon;
use File::Temp qw(tempfile);
use File::Copy;

use LWP::UserAgent();
use HTTP::Request;
use JSON qw(encode_json decode_json);
use XormonLogger;
use Test;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);


my $time      = time();
my $datatime  = "";   #"2019-09-13T08:54:00Z"
my $starttime = "";#start_time($time);
my $endtime   = "";#end_time($time);
my $ft        = filetime();

my $version   = "";
my $storpath  = "api/storage";
my $analytics = "";
my $start     = "data?start=";
my $span      = "span=hour&granularity=minute";

my %stats;
my %pools;
my %drives;           # serial => { label, chassis, chassis_serial, disk_data, disk_iops, timestamp }, summed over both nodes
my %disk_lookup;      # per node: analytics [disk] key candidate => serial
my %devices;
my %igs;
my %datasets;
my %worksheet_uuid;
my %volume_pool;      # lunguid => pool stats id, survives the per-node reset of %pools
my %volume_hosts;     # lunguid => [ host stats ids ]
my %chassis;          #%chassis  = get_chassis();
my %node_info;
my $cookie    = "";   #$cookie = login();
my $ip        = "";
my $nodename  = "";   #$nodename = get_nodename();
my $asn       = "";
my %device_conf;
my $skipped   = 0;
my $api_check = 0;

my $io = 0;
my $data_t = 0;
my $resp_t = 0;
my $used = 0;
my $free = 0;
my $total = 1;
my $replication = 0;
my $snapshot = 0;


my %protocol_unit = (
  fc    => "bytes",
  iscsi => "bytes",

  #  sftp   => "kilobytes",
);

my %stor = (
  "STOR2RRD_node" => [
    "cpu.utilization",       "cpu.utilization[cpu]", "nic.kilobytes",
    "nic.kilobytes[device]", "nic.kilobytes[direction]"
  ],

  #"net.kilobytes", "net.kilobytes[interface]", "net.kilobytes[direction]"],

  "STOR2RRD_iscsi" => [
    "iscsi.ops",            "iscsi.ops[op]",      "iscsi.ops[lun]",         "iscsi.ops[initiator]",
    "iscsi.bytes",          "iscsi.bytes[lun]",   "iscsi.bytes[initiator]", "iscsi.avglatency",
    "iscsi.avglatency[op]", "iscsi.ops[latency]"
  ],

  #"iscsi.avglatency[pool]",

  "STOR2RRD_fc" => [
    "fc.ops",        "fc.ops[op]",          "fc.ops[lun]",   "fc.ops[initiator]", "fc.bytes",
    "fc.bytes[lun]", "fc.bytes[initiator]", "fc.avglatency", "fc.avglatency[op]", "fc.ops[latency]",
    "fc.ops[target]", "fc.bytes[target]"
  ],

  "STOR2RRD_nfs" => [
    "nfs3.bytes",   "nfs3.bytes[op]",   "nfs3.bytes[share]",
    "nfs4-1.bytes", "nfs4-1.bytes[op]", "nfs4-1.bytes[share]",
    "nfs4.bytes", "nfs4.bytes[op]", "nfs4.bytes[share]", "nfs4.ops[project]"
  ],

  #"nfs2.bytes", "nfs2.bytes[op]", "nfs2.bytes[share]",

  "STOR2RRD_smb" => [
    "smb2.bytes", "smb2.bytes[op]", "smb2.bytes[share]",
    "smb3.bytes", "smb3.bytes[op]", "smb3.bytes[share]"
  ],

  "STOR2RRD_disk" => [ "io.ops", "io.ops[op]", "io.ops[disk]", "io.bytes", "io.bytes[op]", "io.bytes[disk]" ],

  "STOR2RRD_arc" => [
    "arc.size",    "arc.size[component]", "arc.hitratio", "arc.accesses[hit/miss]",
    "arc.l2_size", "arc.l2_accesses[hit/miss]"
  ],
);

my $DEFAULT_PORT = 3208;
my $port = Xormon::checkPrefixPort($DEFAULT_PORT);
my $logger;
my $server = IO::Socket->new(
    Domain => AF_INET,
    Type => SOCK_STREAM,
    Proto => 'tcp',
    LocalHost => Xormon::getServiceHost(),
    LocalPort => $port,
    ReusePort => 1,
    Listen => 5,
) || die "Can't open socket: $@";
Xormon::log("Service listening on port $port");

my $client;

 # waiting for a new client connection
while ($client = $server->accept()) {
  my $pid;
  unless ( defined( $pid = fork() ) ) {
      Xormon::error("Wait for fork");
      $client->close();
      sleep 5;
      next;
  }

  if ($pid == 0) {
    # get information about a newly connected client
    my $client_address = $client->peerhost();
    my $client_port = $client->peerport();
    Xormon::log("Connection from $client_address:$client_port");
    #received data template
    #
    #{
    #  "jwt"  : "<backendToken>",
    #  "task" : "<taskName>"
    #  "data" : {
    #    <configuration_from_hostcfg>
    #  }
    #}

    #read up to 2048 characters from the connected client
    my $data = "";
    $client->recv($data, 2048);

    my $decoded = decode_json($data);
    my $cfg = $decoded->{data};
    $logger = XormonLogger->new( 'oraclezfs', $cfg->{hostcfg_id}, $cfg->{hostalias} );
    $logger->info("Connection from $client_address:$client_port");
    $logger->info("Received task: ".$decoded->{task});
    my $response = '';
    if ($decoded->{task} eq "fetch") {

      $client->send("Task successfuly started");
      $client->shutdown(SHUT_WR);

      my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'oraclezfs', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

      $xormon->startJob($decoded->{task}, $cfg->{hostalias}, $$);

      ############################### AGENT SECTION ###############################

      # target destinations check
      if (defined $decoded->{'destinations'}) {
        $xormon->setDestinations($decoded->{'destinations'});
      }

      #print Dumper $cfg;
      # get data from technology
      my $dataToBackend = api2json($xormon, $cfg);
      #print Dumper $dataToBackend;

      # send data to backend
      my $rc = $xormon->saveJSON2($dataToBackend);

      ############################### END AGENT SECTION ###############################

      # status code
      my $status;
      if ($rc eq "201") {
        $status = "successful";
      } elsif ($rc eq "401") {
        $status = "unauthorized";
      } else {
        $status = "error";
      }

      $xormon->endJob($decoded->{task}, $cfg->{hostalias}, $status, $$);

      $logger->info("Task [$decoded->{task}] for ".$cfg->{hostalias}." is done");

      }
      elsif ($decoded->{task} eq "test") {
        $response = apitest($client, $cfg);

        $client->send($response);
        $client->shutdown(SHUT_WR);
      } else {
        $response = "undefined task";

        $client->send($response);
        $client->shutdown(SHUT_WR);
      }

    exit();

    } else {
      $client->autoflush(1);
    }
}





sub api2json {
  my $xormon = shift;
  my $data   = shift;

  my $mvc_dir      = $FindBin::Bin;
  my $username     = $data->{apiUsername};
  my $password     = $data->{apiPassword};
  my $ipone        = $data->{node1Host};
  my $iptwo        = $data->{node2Host};
  my $alias        = $data->{hostalias};
  my $hostcfg_id   = $data->{hostcfg_id};
  my $api_port     = $data->{apiPort} || 215;
  $starttime       = start_time($time);
  $endtime         = end_time($time);
  $time            = time();
  $ft              = filetime();
  my %weird_perf;
  my @versions  = ( "v2.0", "v1" );

  my @health_status;
  my $cluster_conf;
  my $parent_id = OracleZFS::md5_string("$hostcfg_id-$alias");
  #>debug
  my $debug = 1;

  #>

  my $ms_data = $xormon->getData();
  my %ms_data_out;

  my $setup;

  my @ips = ( $ipone, $iptwo );

  #print Dumper \@ips;


  unless ( -d "$mvc_dir/data" ) {
    mkdir( "$mvc_dir/data", 0755 ) || warn( "Cannot mkdir $mvc_dir/data: $!" . __FILE__ . ":" . __LINE__ ) && exit;
  }
  my $checkup_file = "$mvc_dir/data/$hostcfg_id"."_checkup-zfs";
  if ( -e $checkup_file ) {
    my $modtime      = ( stat($checkup_file) )[9];
    my $timediff     = $time - $modtime;
    my $current_time = substr( $ft, -4 );
    if ( $timediff >= 86400 or $current_time eq "0000" ) {
      $setup = "setup";
      open my $fh, '>', $checkup_file;
      print $fh "1\n";
      close $fh;
    }
  }
  elsif ( !-e $checkup_file ) {
    $setup = "setup";
    open my $fh, '>', $checkup_file;
    print $fh "1\n";
    close $fh;
  }

  my $connected = 0;
  my $nodes_collected = 0;
  my $nodes_expected  = grep { defined $_ and $_ ne "" } @ips;
  $device_conf{ip_address} = join(",", @ips);
  foreach my $currentip (@ips) {
    next if (!defined $currentip);
    $ip = "$currentip".":$api_port";
    if ( $ip eq ":$api_port" ) {
      $connected = Test::connTest($currentip, $api_port);
      next;
    }
    $connected = 1;
    my ( $login_code, $conn_error ) = ( 0, "" );
    foreach my $c_version (@versions) {
      $version = $c_version;
      ( $login_code, $conn_error ) = login($username, $password, 1);
      if ( $login_code != 404 ) {
        $api_check = 1;
        last;
      }
    }
    $datatime  = data_time($time);
    $analytics = "api/analytics/$version/datasets";

    if ( $api_check == 0 ) {
      $logger->error("Probably no REST API support. IP: $ip");
      next;
    }
    if ( $conn_error ne "" ) {
      $logger->error("Can't connect to API: $conn_error. IP: $ip");
    }
    elsif ( $login_code == 401 ) {
      $logger->error("Login to API failed: invalid username or password. IP: $ip");
    }

    #>debug
    if ( $debug == 1 ) {
      $logger->info("IP: $ip  Data collection start " . timestamp( time() ) . "\n");
    }

    #>
    $cookie = login($username,$password);
    if ( !defined $cookie || $cookie eq "" ) {
      if ( $skipped == 0 ) {
        $skipped++;
        $logger->error("Cookie is not defined IP: $ip ");
        next;
      }
      else {
        $logger->error("ERROR: Cookie is not defined! IP: $ip " . __FILE__ . ":" . __LINE__ ) && exit 1;
      }
    }
    else {
      #print "logged in \n";
    }

    $nodename = get_nodename();
    if ( !defined $nodename ) {
      logout();
      next;
    }
    %chassis  = get_chassis();
    $node_info{$nodename}{ip_address} = $currentip;
    $device_conf{serial_number} = defined $device_conf{serial_number} ? $device_conf{serial_number}.", ".$node_info{$nodename}{serial} : $node_info{$nodename}{serial};
    $device_conf{serial}        = $device_conf{serial_number};
    $device_conf{node_name}     = defined $device_conf{node_name} ? $device_conf{node_name}.", ".$nodename : $nodename;

    #my %interfaces = get_interfaces();
    #add_interfacedata();
    ##interface_level_statistics();

    if ( defined $setup and $setup eq "setup" ) {

      #>debug
      if ( $debug == 1 ) {
        $logger->info("Setup start " . timestamp( time() ) . "\n");
        $logger->info("Getting datasets start " . timestamp( time() ) . "\n");
      }

      #>
      %datasets = get_datasets();

      #>debug
      if ( $debug == 1 ) {
        $logger->info( "Getting datasets end " . timestamp( time() ) . "\n");
        $logger->info( "Adding worksheets " . timestamp( time() ) . "\n");
      }

      #>
      add_worksheets();

      #>debug
      if ( $debug == 1 ) {
        $logger->info("Worksheets added " . timestamp( time() ) . "\n");
        $logger->info("Adding and activating datasets " . timestamp( time() ) . "\n");
      }

      #>
      add_byservices();
      add_therest();

      #>debug
      if ( $debug == 1 ) {
        $logger->info("Datasets added and activated " . timestamp( time() ) . "\nSetup done \n");
      }

      #>
    }

    #>debug
    if ( $debug == 1 ) {
      $logger->info("Initializing data start " . timestamp( time() ) . "\n");
    }

    #>
    get_poolinfo();

    #api call takes ages
    get_diskserial();
    get_diskdata();
    get_devices();
    get_initiatorgroups();
    add_initiatordata();

    #>debug
    if ( $debug == 1 ) {
      $logger->info("Initializing data end " . timestamp( time() ) . "\n");
    }

    #>
#    print "$datatime\n";
#    print "$starttime\n";
#    print "$endtime\n";
#    print Dumper \%pools;
#    print Dumper \%disks;
#    print Dumper \%devices;
#    print Dumper \%stor;
    #>debug
    if ( $debug == 1 ) {
      $logger->info("Getting statistics start " . timestamp( time() ) . "\n");
    }

    #>
    filesystemcap_level_statistics();
    projectcap_level_statistics();
    initiator_level_statistics();
    poolcap_level_statistics();
    l2cache_level_statistics();
    luncap_level_statistics();
    cache_level_statistics();
    node_level_statistics();
    port_level_statistics();
    fcport_level_statistics();
    cpu_level_statistics();

    $cluster_conf = get_clusterconf();

    #>debug
    if ( $debug == 1 ) {
      $logger->info("Getting statistics end " . timestamp( time() ) . "\n");
    }

    #>
    logout();

    #>debug
    if ( $debug == 1 ) {
      $logger->info("IP: $ip  Data collection end " . timestamp( time() ) . "\n");
    }

    #>
    #warn Dumper $cluster_conf;
    #warn Dumper get_pools_aggr();
    #warn Dumper get_luns_aggr();
    #warn Dumper get_filesystems_aggr();
    #warn Dumper get_projects_aggr();

    #warn Dumper \%pools;
    #warn Dumper \%devices;
    #warn Dumper \%datasets;
    #warn Dumper \%chassis;
    $nodes_collected++;
    undef %pools;
    undef %disk_lookup;
    undef %devices;
    undef %datasets;
    undef %chassis;
    $ip        = "";
    $asn       = "";
    $cookie    = "";
    $version   = "";
    $datatime  = "";
    $nodename  = "";
    $api_check = "";
    $analytics = "";
  }

  disk_level_statistics();
  for my $serial ( keys %drives ) {
    $ms_data_out{$serial} = { serial_number => $serial, label => drive_label($serial), timestamp => $drives{$serial}{timestamp} };
  }

  if ( ref($ms_data) eq "HASH" and $nodes_collected == $nodes_expected ) {
    for my $key ( keys %{$ms_data} ) {
      my $last   = $ms_data->{$key};
      my $serial = $last->{serial_number};
      next if ( !$serial
              || defined $ms_data_out{$serial}
              || !defined $last->{timestamp}
              || $last->{timestamp} < ( time() - 60 * 60 * 24 ) );

      # entries saved before the serial keying are keyed by the label
      my $label = $last->{label} // $key;
      $ms_data_out{$serial} = { serial_number => $serial, label => $label, timestamp => $last->{timestamp} };
      push( @{ $stats{"Disk Level Statistics"}{body} }, "$serial,$endtime,$label,0,0" );
    }
  }

  if ($connected == 1) {
    $xormon->isConnected(1);
    push(@health_status, { "item_id" => $parent_id, type => "connection", "status" => "ok" });
  } else {
    push(@health_status, { "item_id" => $parent_id, type => "connection", "status" => "error", "data" => "TCP connection to one of the nodes has failed!" });
    $logger->info("Connection failed\n");
  }


  my %subs_from_storname = (
    'Node Level Statistics' => "NODE",
    'Port Level Statistics' => "PORT",
    'Volume Level Statistics' => "VOLUME",
    'Pool Level Statistics' => "POOL",
    'Cache Level Statistics' => "CACHE",
    'Project Level Statistics' => "PROJECT",
    'L2Cache Level Statistics' => "L2CACHE",
    'CPU Level Statistics' => "CPU",
    'Host Level Statistics' => "HOST",
    'Disk Level Statistics' => "DRIVE",
    'FC Port Level Statistics' => "FCPORT",
    'Filesystem Level Statistics' => "FS",
  );

  my %standardize = (
    'CPU' => {
      'cpu_utilization' => 'cpu_system'
    },
    'PORT' => {
      'port_data(kbs)' => 'data_rate'
    },
    'DRIVE' => {
      'data_write' => 'write',
      'disk_iops' => 'io_rate',
      'data_read' => 'read',
      'io_read' => 'read_io',
      'io_write' => 'write_io',
      'disk_data' => 'data_rate'
    },
    'CACHE' => {
#      'metadata_misses' => '5',
#      'data_misses' => '7',
#      'prefetched_data_hits' => '',
#      'arc_hitratio' => '193',
#      'metadata_hits' => '8',
#      'data_hits' => '1984',
#      'arc_size' => '99',
#      'prefetched_metadata_hits' => '',
#      'ARC_other' => '321',
#      'ARC_headers' => '20',
#      'ARC_data' => '350'
    },
    'VOLUME' => {
#      'used_percentage' => '0.2',
      'io_rate' => 'io_rate',
      'data_rate' => 'data_rate',
      'iscsi_ops' => 'io_rate',
      'capacity' => 'capacity_used',
      'iscsi_kilobytes' => 'data_rate',
#      'fc_ops' => '0',
#      'fc_kilobytes' => '0',
    },
    'NODE' => {
        'io_rate' => 'io_rate',
        'data_rate' => 'data_rate',
        'iscsi_latency_write' => 'iscsi_resp_t_w',
        'iscsi_latency_read' => 'iscsi_resp_t_r',
#        'iscsi_io_write' => 'write_io',
        'iscsi_latency' => 'iscsi_resp_t',
        'iscsi_data' => 'iscsi_data_rate',
        'iscsi_io_write' => 'iscsi_write_io',
        'fc_latency_read' => 'fc_resp_t_r',
        'fc_latency_write' => 'fc_resp_t_w',
#
        'smb_data' => 'smb_data_rate',
        'fc_latency' => 'fc_resp_t',
        'fc_data' => 'fc_data_rate',
        'fc_io' => 'fc_io_rate',
        'nfs_data' => 'nfs_data_rate',
#        'iscsi_data' => 'data_rate',
#
#        'smb_data_write' => '0',
#        'smb_data_read' => '0',
#        'fc_latency' => '0.000',
#        'fc_io_read' => '0',
#        'fc_io_write' => '0',
#        'nfs_data_read' => '0'
#        'nfs_data_write' => '0',
#        'cpu_utilization' => '52',
#        'device_in' => '61',
#        'device_out' => '232',
    }
  );
  my %perf;
  my %wip_perf;
  my %node_conf;
  my @architecture;
  # volumes may only reference hosts that become items in this run
  my %host_ids = map { ( split( /,/, $_ ) )[0] => 1 } @{ $stats{'Host Level Statistics'}{body} // [] };
  my %pool_ids = map { ( split( /,/, $_ ) )[0] => 1 } @{ $stats{'Pool Level Statistics'}{body} // [] };

  push(@architecture, create_arc_hash($hostcfg_id, $alias."neviemus", "neviemus", [], $hostcfg_id));
  push(@architecture, create_arc_hash($parent_id, $alias, "DEVICE", [$hostcfg_id], $hostcfg_id));
  #warn '$io,$data_t,$resp_t,$used,$free,$total,$replication,$snapshot';
  #warn "$io,$data_t,$resp_t,$used,$free,$total,$replication,$snapshot";
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{io_rate} = $io;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{data_rate} = $data_t;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{resp_t} = $resp_t;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{capacity_used} = $used;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{capacity_free} = $free;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{capacity_used_percent} = $used / ($total / 100);
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{capacity_total} = $total;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{replication_capacity_used} = $replication;
  $perf{oraclezfs}{DEVICE}{$parent_id}{$endtime}{snapshot_capacity_used} = $snapshot;

  if ( $cluster_conf eq "AKCS_CLUSTERED" or $cluster_conf eq "AKCS_UNCONFIGURED" ) {
    push(@health_status, { "item_id" => $parent_id, "status" => "ok" });
  }
  else {
    push(@health_status, { "item_id" => $parent_id, "status" => "error", "data" => $cluster_conf });
  }
  #print Dumper \%stats;
  for my $subsystem (keys %stats){
    my $act_subsystem = $subs_from_storname{$subsystem};
    next if (! defined $stats{$subsystem}{header} or ! defined $stats{$subsystem}{body});
    my $data = $stats{$subsystem}{body};
    my @header = split(/,/, $stats{$subsystem}{header});
    next if ($subsystem eq 'L2Cache Level Statistics' or $subsystem eq 'Project Level Statistics');
    #print Dumper \@data;
    #print Dumper \@header;
    my $counter = 1;
    foreach my $line (@{$data}){
      my @sp = split(/,/, $line);
      #print Dumper @sp;
      for my $i (0 .. $#header){

        my $stand_name = defined $standardize{$act_subsystem}{$header[$i]} ? $standardize{$act_subsystem}{$header[$i]} : $header[$i];

        $wip_perf{oraclezfs}{$act_subsystem}{$counter}{$stand_name} = $sp[$i];
      }
      my $id = $wip_perf{oraclezfs}{$act_subsystem}{$counter}{id};
      my $new_id = OracleZFS::md5_string("$id-$alias");
      my $ntime = $wip_perf{oraclezfs}{$act_subsystem}{$counter}{time};


      $perf{oraclezfs}{$act_subsystem}{$new_id}{$ntime} = $wip_perf{oraclezfs}{$act_subsystem}{$counter};

      my $label = defined $perf{oraclezfs}{$act_subsystem}{$new_id}{$ntime}{name} ? $perf{oraclezfs}{$act_subsystem}{$new_id}{$ntime}{name}: "templabel";
      delete $perf{oraclezfs}{$act_subsystem}{$new_id}{$ntime}{id};
      delete $perf{oraclezfs}{$act_subsystem}{$new_id}{$ntime}{time};
      delete $perf{oraclezfs}{$act_subsystem}{$new_id}{$ntime}{name};
      if ($act_subsystem eq "NODE") {
        push(@architecture, create_arc_hash($new_id, $label, $act_subsystem, [$hostcfg_id, $parent_id], $hostcfg_id, $id));
        # a copy, the device keeps the serials and IPs of both nodes
        $node_conf{$new_id} = {
          %device_conf,
          label         => $label,
          serial_number => $node_info{$label}{serial},
          serial        => $node_info{$label}{serial},
          ip_address    => $node_info{$label}{ip_address},
        };
      } elsif ($act_subsystem eq "VOLUME") {
        my @parents = ($parent_id);
        push(@parents, OracleZFS::md5_string("$volume_pool{$id}-$alias")) if ( defined $volume_pool{$id} and $pool_ids{ $volume_pool{$id} } );
        push(@parents, map { OracleZFS::md5_string("$_-$alias") } grep { $host_ids{$_} } @{ $volume_hosts{$id} // [] });
        push(@architecture, create_arc_hash($new_id, $label, $act_subsystem, \@parents, $hostcfg_id, $id));
      } else {
        push(@architecture, create_arc_hash($new_id, $label, $act_subsystem, [$parent_id], $hostcfg_id, $id));
      }
      $counter++;
    }

  }

  if (defined $perf{oraclezfs}{POOL}) {
    push(@health_status, { "item_id" => $parent_id, type => "data", "status" => "ok" });
  } else {
    push(@health_status, { "item_id" => $parent_id, type => "data", "status" => "error", "data" => "TCP connection to one of the nodes has failed!" });
  }

  #write_out($mvc_folder, $alias);
  #save configuration
  my %new_device_info = (
    $hostcfg_id => \%device_conf,
    $parent_id => \%device_conf
  );

  # architecture first, configuration rows reference its items
  my $rc_a = $xormon->saveArchitecture(\@architecture);
  $logger->info("Save Architecture for host  to DB. RC : $rc_a\n");
  $xormon->saveConfJSON( \%new_device_info, 1 );
  $xormon->saveConfJSON( \%node_conf, 1 ) if (%node_conf);

  #warn Dumper \@health_status;
  my $rc = $xormon->saveStatus(\@health_status);
  $logger->info("Save Health Status for host  to DB. RC : $rc\n");

  #print "BEFORE Dumper \$ms_data\n";
  #print Dumper $ms_data;
  #print "AFTER Dumper \$ms_data\n";
  #print Dumper \%ms_data_out;

  $xormon->saveData(\%ms_data_out);

# print Dumper \%perf;
  return \%perf;
}

sub create_arc_hash {
  my $item_id    = shift;
  my $label      = shift;
  my $subsystem  = shift;
  my @parents    = shift;
  my $hostcfg_id = shift;
  my $wwn        = shift;
  my $hw_type = "ORACLEZFS";

  my %arch = (
    "item_id" => $item_id,
    "label" => $label,
    "hw_type" => $hw_type,
    "subsystem" => $subsystem,
    "parents" => @parents,
    "hostcfg_id" => $hostcfg_id,
  );
  if ($subsystem eq "VOLUME" or $subsystem eq "FCPORT"){
     $arch{wwn} = $wwn;
  }

  return \%arch;
}

sub add_byservices {
  my $url  = "https://$ip/api/service/$version/services";
  my $data = get_data($url);

  if ( $data eq "" ) {
    $logger->error("Couldn't get services");
    return;
  }

  my @arr = @{ $data->{services} };
  for my $i ( 0 .. $#arr ) {
    if ( $arr[$i]->{name} eq "iscsi"
      or $arr[$i]->{name} eq "nfs"
      or $arr[$i]->{name} eq "smb" )
    {
      # or $arr[$i]->{name} eq "sftp"
      if ( $arr[$i]->{'<status>'} eq "online" ) {
        next if (!defined $arr[$i]->{name});
        add_statistic( $arr[$i]->{name} );
      }
    }
  }
}

sub get_clusterconf {
  my $url  = "https://$ip/api/hardware/$version/cluster";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }
  return $data->{cluster}->{state};
}

sub add_therest {
  my @arr = ( "node", "disk", "fc", "arc" );
  foreach my $stat (@arr) {
    add_statistic($stat);
  }
}

sub get_datasets {
  my $url  = "https://$ip/api/analytics/$version/datasets";
  my $data = get_data($url);
  my %ds;
  if ( $data eq "" ) { $logger->error("Couldnt get datasets"); return; }

  my @arr = @{ $data->{datasets} };
  for my $i ( 0 .. $#arr ) {
    $ds{ $arr[$i]->{name} } = {};
  }
  return %ds;
}

sub add_statistic {
  my $url       = "https://$ip/api/analytics/$version/datasets";
  my $foo       = shift;
  my $worksheet = "STOR2RRD_" . "$foo";
  my @arr       = @{ $stor{$worksheet} };
  my $uuid      = $worksheet_uuid{$worksheet};

  if ( !defined $uuid ) {
    $logger->error("No uuid for worksheet $worksheet, skipping its datasets");
    return;
  }

  for my $i ( 0 .. $#arr ) {
    if ( !exists $datasets{ $arr[$i] } ) {
      my $fullstat = { statistic => $arr[$i] };
      post_data( $url, $fullstat );
    }
    my $bool = stat_to_worksheet( $arr[$i], $uuid );
    my $purl = "https://$ip/api/analytics/$version/datasets/$arr[$i]/data";
    if ( defined $bool and $bool eq "0" ) {
      put_data($purl);
    }
  }
}

sub stat_to_worksheet {
  my $stat      = shift;
  my $uuid      = shift;
  my $foo       = { name => $stat };#, seconds => 600 };
  my $url       = "https://$ip/api/analytics/$version/worksheets/$uuid/datasets";
  my $data      = get_data($url);
  my $bool      = "1";

  if ( $data eq "" ) { $logger->error("Couldnt get worksheet datasets"); return; }

  if ( !defined $data->{datasets} ) {
    $bool = "0";
    post_data( $url, $foo );
    return $bool;
  }
  my @arr = @{ $data->{datasets} };
  $bool = "0";
  for my $i ( 0 .. $#arr ) {
    if ( $arr[$i]->{name} eq $stat ) {
      $bool = "1";
      last;
    }
  }
  if ( $bool eq "0" ) {
    post_data( $url, $foo );
  }
  return $bool;
}

sub add_worksheets {
  my $url  = "https://$ip/api/analytics/$version/worksheets";
  %worksheet_uuid = ();
  my $data = get_data($url);
  if ( $data eq "" ) { $logger->error("Couldnt get worksheets"); return; }

  my @arr = @{ $data->{worksheets} };
  my %currentsheets;
  for my $i ( 0 .. $#arr ) {
    $currentsheets{ $arr[$i]->{name} } = {};
  }

  for my $worksheet ( keys %stor ) {
    if ( !exists $currentsheets{$worksheet} ) {
      my $foo = { name => $worksheet };
      post_data( $url, $foo );
    }
  }
  my $dat = get_data($url);
  if ( $dat eq "" ) { return; }
  # re-read so the worksheets created above get their uuids
  for my $sheet ( @{ $dat->{worksheets} } ) {
    $worksheet_uuid{ $sheet->{name} } = $sheet->{uuid} if ( exists $stor{ $sheet->{name} } );
  }

  #print Dumper \%stor;
}

sub write_out {
  my $mvc_dir = shift;
  my $alias = shift;
  my $file_tmp = "$mvc_dir/data/$alias/$alias" . "_oraclezfsperf_" . $ft . ".out";

  #my $file_tmp = "oraclezfs-perf.txt";
  open( DATA, ">$file_tmp" ) or $logger->error("Cannot open file: $file_tmp : $!") && exit 1;
  for my $key ( keys %stats ) {
    if ( defined $stats{$key}{body}[0] ) {
      print DATA "$key\n";
      print DATA "$stats{$key}{header}\n";
      my @arr = @{ $stats{$key}{body} };
      for my $i ( 0 .. $#arr ) {
        print DATA "$arr[$i]\n";
      }
      print DATA "\n";
    }
  }
  close DATA;
}

sub poolcap_level_statistics {
  my %foo         = get_pools_aggr();
  my $header      = "id,time,name,fc_data_rate,fc_ops_rate,data_rate,io_rate,iscsi_bytes,iscsi_ops,nfs3_data_rate,nfs4_data_rate,smb2_data_rate,smb3_data_rate,capacity_total,capacity_free,capacity_used,capacity_used_data,capacity_used_percent,snapshot_capacity_used,virtual_capacity_total,capacity_oversubs_percent,replication_capacity_used,capacity_available,usage_metasize,compression,usage_child_reservation,dedupsize,usage_reservation,usage_total,dedupratio,usage_metaused,total,capacity_oversubscr";
  # column => keys of get_pools_aggr summed into it
  my @perfheaders = (
    [ "fc_bytes" ], [ "fc_ops" ], [ "data_rate" ], [ "io_rate" ], [ "iscsi_bytes" ], [ "iscsi_ops" ],
    [ "nfs3_bytes" ], [ "nfs4_bytes", "nfs4-1_bytes" ], [ "smb2_bytes" ], [ "smb3_bytes" ]
  );
  my $name        = "Pool Level Statistics";

  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  for my $pool ( keys %pools ) {
    my $body = "$pools{$pool}{asn}" . "-" . "$pool" . ",$endtime,$pool";
    foreach my $keys (@perfheaders) {
      $body .= "," . sum_defined( $foo{$pool}, @{$keys} );
    }
    $body .= ",$pools{$pool}{data}{size},$pools{$pool}{data}{free},$pools{$pool}{data}{used},$pools{$pool}{data}{data},$pools{$pool}{data}{used_percentage},$pools{$pool}{data}{snapshots},$pools{$pool}{data}{subscription},$pools{$pool}{data}{subscription_percentage},$pools{$pool}{data}{usage_replication},$pools{$pool}{data}{available},$pools{$pool}{data}{usage_metasize},$pools{$pool}{data}{compression},$pools{$pool}{data}{usage_child_reservation},$pools{$pool}{data}{dedupsize},$pools{$pool}{data}{usage_reservation},$pools{$pool}{data}{usage_total},$pools{$pool}{data}{dedupratio},$pools{$pool}{data}{usage_metaused},$pools{$pool}{data}{total}";
    my $oversubscr = ( $pools{$pool}{data}{subscription} // 0 ) - ( $pools{$pool}{data}{size} // 0 );
    $body .= "," . ( $oversubscr > 0 ? $oversubscr : 0 );
    if ( !defined $stats{$name}{header} ) {
      $stats{$name}{header} = $header;
    }
    push( @{ $stats{$name}{body} }, $body );
    #print Dumper \%stats;

    $used         += $pools{$pool}{data}{data};
    $free         += $pools{$pool}{data}{free};
    $total        += $pools{$pool}{data}{size};
    $replication  += $pools{$pool}{data}{usage_replication};
    $snapshot     += $pools{$pool}{data}{snapshots};
  }
}

sub luncap_level_statistics {
  my %lunaggr     = get_luns_aggr();
  #thin,status,encryption,reduction,dedup,compression,exported,
  my $header      = "id,time,name,data_rate,io_rate,capacity_total,capacity_used_percent,capacity_data,capacity_used,snapshot_capacity_used,capacity_free";
  my $name        = "Volume Level Statistics";
  my $perfhr      = "data_rate,io_rate";
  my @perfheaders = split( ",", $perfhr );
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  for my $pool ( keys %pools ) {
    for my $project ( keys %{ $pools{$pool}{projects} } ) {
      for my $lun ( keys %{ $pools{$pool}{projects}{$project}{luns} } ) {
        my %foo  = %{ $pools{$pool}{projects}{$project}{luns} };
        my $body = "$foo{$lun}{uuid},$endtime,$lun";
        $volume_pool{ $foo{$lun}{uuid} } = "$pools{$pool}{asn}-$pool";
        # older firmware returns a single group name, newer an array
        my $groups = $foo{$lun}{initiatorgroup} // [];
        $groups = [$groups] if ( ref($groups) ne "ARRAY" );
        for my $group ( grep { exists $igs{$_} } @{$groups} ) {
          my $host_id = "$asn-$group";
          push( @{ $volume_hosts{ $foo{$lun}{uuid} } }, $host_id ) if ( !grep { $_ eq $host_id } @{ $volume_hosts{ $foo{$lun}{uuid} } // [] } );
        }
        foreach my $phead (@perfheaders) {
          if ( defined $lunaggr{$lun}{p_data}{$phead} ) {
            $body .= ",$lunaggr{$lun}{p_data}{$phead}";
          }
          else {
            $body .= ",";
          }
        }
        #$foo{$lun}{thin},status,$foo{$lun}{reduction},$foo{$lun}{dedup},$foo{$lun}{encryption},$foo{$lun}{compression},$foo{$lun}{exported},
        $body .= ",$foo{$lun}{size},$foo{$lun}{used_percentage},$foo{$lun}{data},$foo{$lun}{used},$foo{$lun}{snapshots}";
        my $lun_free = ( $foo{$lun}{size} // 0 ) - ( $foo{$lun}{used} // 0 );
        $body .= "," . ( $lun_free > 0 ? $lun_free : 0 );
        if ( !defined $stats{$name}{header} ) {
          $stats{$name}{header} = $header;
        }
        push( @{ $stats{$name}{body} }, $body );
      }
    }
  }
}

sub filesystemcap_level_statistics {
  my %shareaggr   = get_filesystems_aggr();
  my $header      = "id,time,name,data_rate,nfs3_data_rate,nfs4_data_rate,smb2_data_rate,smb3_data_rate,capacity_quota,capacity_data,encryption,reduction,compression,capacity_used,snapshot_capacity_used";
  # column => keys of get_filesystems_aggr summed into it
  my @perfheaders = ( [ "data_rate" ], [ "nfs3_bytes" ], [ "nfs4_bytes", "nfs4-1_bytes" ], [ "smb2_bytes" ], [ "smb3_bytes" ] );
  my $caphr       = "quota,data,encryption,reduction,compression,used,snapshots";
  my @capheaders  = split( ",", $caphr );
  my $name        = "Filesystem Level Statistics";
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  for my $pool ( keys %pools ) {
    for my $project ( keys %{ $pools{$pool}{projects} } ) {
      for my $share ( keys %{ $pools{$pool}{projects}{$project}{filesystems} } ) {
        my %foo  = %{ $pools{$pool}{projects}{$project}{filesystems} };
        my $body = "$foo{$share}{id},$endtime,$share";
        foreach my $keys (@perfheaders) {
          $body .= "," . sum_defined( $shareaggr{$share}{p_data}, @{$keys} );
        }
        foreach my $chead (@capheaders) {
          if ( defined $foo{$share}{$chead} ) {
            $body .= ",$foo{$share}{$chead}";
          }
          else {
            $body .= ",";
          }
        }
        if ( !$stats{$name}{header} ) {
          $stats{$name}{header} = $header;
        }
        push( @{ $stats{$name}->{body} }, $body );
      }
    }
  }
}

sub projectcap_level_statistics {
  my %foo     = get_projects_aggr();
  my $header  = "id,time,name,capacity_used,capacity_data,snapshot_capacity_used,fc_data_rate,fc_ops,data_rate,io_rate,smb2_data_rate,smb3_data_rate,nfs3_data_rate,nfs4_data_rate";
  my $hr      = "fc_data_rate,fc_ops,data_rate,io_rate,smb2_data_rate,smb3_data_rate,nfs3_data_rate,nfs4_data_rate";
  my @headers = split( ",", $hr );
  my $name    = "Project Level Statistics";
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  for my $pool ( keys %pools ) {
    for my $project ( keys %{ $pools{$pool}{projects} } ) {
      my %proj = %{ $pools{$pool}{projects}{$project} };
      my $body = "$proj{id},$endtime,$project,$proj{used},$proj{data},$proj{snapshot}";
      foreach my $head (@headers) {
        if ( defined $foo{$project}{$head} ) {
          $body .= ",$foo{$project}{$head}";
        }
        else {
          $body .= ",";
        }
      }
      push( @{ $stats{$name}{body} }, $body );
    }
  }
  $stats{$name}{header} = $header;
}

sub node_level_statistics {
  my %node = (
    get_cpu(), get_nicinout(),
    get_rw("fc"),    get_bytes("fc"),    get_rw( "fc",    "avglatency" ),
    get_rw("iscsi"), get_bytes("iscsi"), get_rw( "iscsi", "avglatency" ),
    get_rw( "nfs3", "bytes" ), get_rw( "nfs4-1", "bytes" ), get_rw( "nfs4", "bytes" ),
    get_rw( "smb2", "bytes" ), get_rw( "smb3",   "bytes" ),
    get_latency("fc"), get_latency("iscsi")
  );
  $node{fc_data}    = $node{fc_bytes}    if ( defined $node{fc_bytes} );
  $node{iscsi_data} = $node{iscsi_bytes} if ( defined $node{iscsi_bytes} );

  #print Dumper \%node;
  my $header  = "id,time,name,cpu_system,device_in,device_out,fc_io_read,fc_io_write,fc_data,fc_latency_read,fc_latency_write,iscsi_io_read,iscsi_io_write,iscsi_data,iscsi_latency_read,iscsi_latency_write,nfs_data_read,nfs_data_write,smb_data_read,smb_data_write,fc_latency,iscsi_latency,nfs_data,smb_data,fc_io_rate,iscsi_io_rate,data_rate,io_rate,read,write,read_io,write_io";
  my $hr      = "cpu_utilization,nic_data_in,nic_data_out,fc_io_read,fc_io_write,fc_data,fc_latency_read,fc_latency_write,iscsi_io_read,iscsi_io_write,iscsi_data,iscsi_latency_read,iscsi_latency_write";
  my $body    = "$asn,$endtime,$nodename";
  my $name    = "Node Level Statistics";
  my @headers = split( ",", $hr );
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  foreach my $head (@headers) {
    if ( defined $node{$head} ) {
      $body .= ",$node{$head}";
    }
    else {
      $body .= ",";
    }
  }
  #HERE
  my $nfs3dr     = defined $node{"nfs3_data_read"}    ? $node{"nfs3_data_read"}    : 0;
  my $nfs4dr     = defined $node{"nfs4-1_data_read"}  ? $node{"nfs4-1_data_read"}  : 0;
  my $nfs3dw     = defined $node{"nfs3_data_write"}   ? $node{"nfs3_data_write"}   : 0;
  my $nfs4dw     = defined $node{"nfs4-1_data_write"} ? $node{"nfs4-1_data_write"} : 0;
  my $nfs40dr    = defined $node{"nfs4_data_read"}    ? $node{"nfs4_data_read"}    : 0;
  my $nfs40dw    = defined $node{"nfs4_data_write"}   ? $node{"nfs4_data_write"}   : 0;
  my $snb2dr     = defined $node{"smb2_data_read"}    ? $node{"smb2_data_read"}    : 0;
  my $snb2dw     = defined $node{"smb2_data_write"}   ? $node{"smb2_data_write"}   : 0;
  my $snb3dr     = defined $node{"smb3_data_read"}    ? $node{"smb3_data_read"}    : 0;
  my $snb3dw     = defined $node{"smb3_data_write"}   ? $node{"smb3_data_write"}   : 0;
  my $fc_io_r    = defined $node{"fc_io_read"}        ? $node{"fc_io_read"}        : 0;
  my $fc_io_w    = defined $node{"fc_io_write"}       ? $node{"fc_io_write"}       : 0;
  my $iscsi_io_r = defined $node{"iscsi_io_read"}     ? $node{"iscsi_io_read"}     : 0;
  my $iscsi_io_w = defined $node{"iscsi_io_write"}    ? $node{"iscsi_io_write"}    : 0;
  my $iscsi_data = defined $node{"iscsi_data"}        ? $node{"iscsi_data"}        : 0;
  my $fc_data    = defined $node{"fc_data"}           ? $node{"fc_data"}           : 0;
  my $iscsi_resp = defined $node{"iscsi_latency"}     ? $node{"iscsi_latency"}     : 0;
  my $fc_resp    = defined $node{"fc_latency"}        ? $node{"fc_latency"}        : 0;

  my $nfs_read    = $nfs3dr     + $nfs4dr + $nfs40dr;
  my $nfs_write   = $nfs3dw     + $nfs4dw + $nfs40dw;
  my $nfs_total   = $nfs_read   + $nfs_write;
  my $smb_read    = $snb2dr     + $snb3dr;
  my $smb_write   = $snb2dw     + $snb3dw;
  my $smb_total   = $smb_read   + $smb_write;
  my $fc_total    = $fc_io_r    + $fc_io_w;
  my $iscsi_total = $iscsi_io_r + $iscsi_io_w;
  my $io_rate_r   = $fc_io_r    + $iscsi_io_r;
  my $io_rate_w   = $fc_io_w    + $iscsi_io_w;
  my $io_rate     = $fc_total   + $iscsi_total;
  my $data_rate   = $fc_data    + $iscsi_data + $smb_total + $nfs_total;
  my $read        = $smb_read   + $nfs_read;
  my $write       = $smb_write  + $nfs_write;
  my $resp_total  = $iscsi_resp + $fc_resp;

  my $fc_l = 0;

  if ( $node{fc_latency} ) {
    $fc_l = $node{fc_latency};
  }
  my $isc_l = 0;
  if ( $node{iscsi_latency} ) {
    $isc_l = $node{iscsi_latency};
  }
  $body .= ",$nfs_read,$nfs_write,$smb_read,$smb_write,$fc_l,$isc_l,$nfs_total,$smb_total,$fc_total,$iscsi_total,$data_rate,$io_rate,$read,$write,$io_rate_r,$io_rate_w";
  $stats{$name}->{header} = $header;
  push( @{ $stats{$name}->{body} }, $body );

  $io      += $io_rate ;
  $data_t  += $data_rate;
  $resp_t  += $resp_total;
}

sub disk_level_statistics {
  my $name    = "Disk Level Statistics";
  my $header  = "id,time,name,data_rate,io_rate";

  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  $stats{$name}{header} = $header;

  for my $serial ( keys %drives ) {
    my $label = drive_label($serial);
    $label =~ s/,/ /g;
    push( @{ $stats{$name}->{body} }, "$serial,$endtime,$label,$drives{$serial}{disk_data},$drives{$serial}{disk_iops}" );
  }
}

# bare label when unique, chassis-qualified when the same label exists in several chassis #
sub drive_label {
  my $serial = shift;
  my $label  = $drives{$serial}{label};
  my $shared = grep { $drives{$_}{label} eq $label } keys %drives;
  return $shared > 1 && defined $drives{$serial}{chassis} ? "$drives{$serial}{chassis} $label" : $label;
}

sub initiator_level_statistics {
  my $name    = "Host Level Statistics";
  # [io]/[initiator] values are already bytes/s and ops/s, summed over protocols
  my $header  = "id,time,name,io_rate,data_rate";
  my @headers = ( [ "fc_ops", "iscsi_ops" ], [ "fc_bytes", "iscsi_bytes" ] );
  $stats{$name}{body} = [];
  #print Dumper \%igs;
  for my $key ( keys %igs ) {
    my $id   = "$asn" . "-" . "$key";
    my $body = "$id,$endtime,$key";

    foreach my $keys (@headers) {
      my $current_position_data = 0;
      for my $akey ( keys %{ $igs{$key} } ) {
        if ( $akey eq "node" ) { next; }
        for my $head ( @{$keys} ) {
          $current_position_data += $igs{$key}{$akey}{$head} if ( $igs{$key}{$akey}{$head} );
        }
      }
      $body .= ",$current_position_data";
    }
    if ( !defined $stats{$name}{header} ) {
      $stats{$name}{header} = $header;
    }
    push( @{ $stats{$name}->{body} }, $body );
  }
}

sub port_level_statistics {
  my %devices = get_netdevice();
  my $header  = "id,time,name,data_rate";
  my $name    = "Port Level Statistics";
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  $stats{$name}{header} = $header;
  for my $key ( keys %devices ) {
    if ( $key ne "summary_port" ) {
      my $nic_k = 0;
      if ( $devices{$key}{nic_kilobytes} ) {
        $nic_k = $devices{$key}{nic_kilobytes} * 1024;
      }
      my $id = "$key-$nodename";
      my $body = "$id,$endtime,$key,$nic_k";
      push( @{ $stats{$name}->{body} }, $body );
    }
  }
}

# FC target ports, the stats id is the port WWN so the SAN topology can pair it with the switch #
sub fcport_level_statistics {
  my $name   = "FC Port Level Statistics";
  my $header = "id,time,name,data_rate,io_rate";
  my $url    = "https://$ip/api/san/$version/fc/targets";
  my $data   = get_data($url);

  if ( $data eq "" or ref( $data->{targets} ) ne "ARRAY" ) { return; }

  # analytics keys the [target] breakdown by WWN as well, normalize both sides
  my %fc_bytes = get_keyvaluedata( "fc", "bytes", "[target]" );
  my %fc_ops   = get_keyvaluedata( "fc", "ops",   "[target]" );
  my ( %rate, %ops );
  for my $key ( keys %fc_bytes ) {
    next if ( $key eq "summary_port" );
    $rate{ fc_wwn($key) } = $fc_bytes{$key}{fc_bytes};
  }
  for my $key ( keys %fc_ops ) {
    next if ( $key eq "summary_port" );
    $ops{ fc_wwn($key) } = $fc_ops{$key}{fc_ops};
  }

  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  $stats{$name}{header} = $header;
  for my $target ( @{ $data->{targets} } ) {
    next if ( defined $target->{mode} and $target->{mode} ne "target" );
    my $wwn = fc_wwn( $target->{wwn} );
    next if ( $wwn eq "" );
    my $label = defined $target->{port} ? "$nodename $target->{port}" : "$nodename $wwn";
    $label =~ s/,/ /g;
    push( @{ $stats{$name}{body} }, "$wwn,$endtime,$label," . ( $rate{$wwn} // 0 ) . "," . ( $ops{$wwn} // 0 ) );
  }
}

# "wwn.2101001B32A11639" / "21:01:00:1b:32:a1:16:39" => "2101001B32A11639" #
sub fc_wwn {
  my $wwn = shift // "";
  $wwn =~ s/^wwn\.//i;
  return Xormon::formatWWN($wwn);
}

sub cache_level_statistics {
  my $name    = "Cache Level Statistics";
  my $header  = "id,time,prefetched_data_hits,prefetched_metadata_hits,data_misses,metadata_misses,metadata_hits,ARC_headers,ARC_other,ARC_data,arc_size,arc_hitratio,data_hits";
  my $hr      = "prefetched_data_hits,prefetched_metadata_hits,data_misses,metadata_misses,metadata_hits,ARC_headers,ARC_other,ARC_data,arc_size,arc_hitratio,data_hits";
  my @headers = split( ",", $hr );
  my %cache   = ( get_cachesize(), get_cachehitratio(), get_cache() );
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  my $body = "$asn" . "_cache,$endtime";
  $stats{$name}{header} = $header;
  foreach my $head (@headers) {
    if ( defined $cache{$head} ) {
      $body .= ",$cache{$head}";
    }
    else {
      $body .= ",";
    }
  }
  push( @{ $stats{$name}->{body} }, $body );
}

sub l2cache_level_statistics {
  my $name   = "L2Cache Level Statistics";
  my $header = "id,time,l2arc_size,misses,hits";
  my %cache  = ( get_l2cachesize(), get_l2cache_access() );
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  my $body = "$asn" . "_l2cache,$endtime,$cache{arc_l2_size},$cache{access_io_misses},$cache{access_io_hits}";
  push( @{ $stats{$name}{body} }, $body );
  $stats{$name}{header} = $header;
}

sub cpu_level_statistics {
  my %cpus;
  my $url  = "https://$ip/$analytics/cpu.utilization[cpu]/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);
  #warn "CPU DATA>>>>>>>>>>>>";
  #warn Dumper $data;
  if ( $data eq "" ) { return; }
  %cpus = get_keyvaluedata( "cpu", "utilization", "[cpu]" );
  my $name   = "CPU Level Statistics";
  my $header = "id,time,name,cpu_utilization";
  $stats{$name}{header} = $header;
  if ( !defined $stats{$name}{body} ) {
    $stats{$name}{body} = [];
  }
  for my $cpu ( keys %cpus ) {
    if ( $cpu ne "summary_port" ) {
      my $body = "$nodename" . "-cpu-$cpu" . ",$endtime,cpu-$cpu,$cpus{$cpu}{cpu_utilization}";
      push( @{ $stats{$name}{body} }, $body );
    }
  }
}

sub get_poolinfo {
  add_projects();
  add_luns();
  add_filesystems();
  add_poolsdata();
  add_filesystems_aggr();
  add_luns_aggr();
}

sub add_filesystems_aggr {
  my %fsa;
  my @whats      = ( "nfs4",  "nfs3",  "nfs4-1", "smb2", "smb3" );
  my @operations = ( "bytes", "bytes", "bytes",  "bytes", "bytes" );
  for my $i ( 0 .. $#whats ) {
    my %shareaggr = get_keyvaluedata( $whats[$i], $operations[$i], "[share]" );
#    print Dumper %shareaggr;
    for my $key ( keys %shareaggr ) {
      for my $akey ( keys %{ $shareaggr{$key} } ) {
        $fsa{$key}->{$akey} = $shareaggr{$key}->{$akey};
      }
    }
  }
  add_pdata( \%fsa, "filesystems" );
}

sub add_luns_aggr {
  my %lns;
  my @whats      = ( "iscsi", "fc",  "iscsi", "fc" );
  my @operations = ( "ops",   "ops", "bytes", "bytes" );
  for my $i ( 0 .. 3 ) {
    my %lunaggr = get_keyvaluedata( $whats[$i], $operations[$i], "[lun]" );
    for my $key ( keys %lunaggr ) {
      for my $akey ( keys %{ $lunaggr{$key} } ) {
        $lns{$key}->{$akey} = $lunaggr{$key}->{$akey};
      }
    }
  }

  add_pdata( \%lns, "luns" );
}

sub add_pdata {
  my $hathash  = shift;
  my %whathash = %{$hathash};
  my $what     = shift;
  for my $pool ( keys %pools ) {
    if ( defined $pools{$pool}->{projects} ) {
      for my $project ( keys %{ $pools{$pool}->{projects} } ) {
        next if ( !defined $pools{$pool}->{projects}->{$project}->{$what} );
        for my $share ( keys %{ $pools{$pool}->{projects}->{$project}->{$what} } ) {
          for my $key ( keys %whathash ) {
            for my $akey ( keys %{ $whathash{$key} } ) {
              if ( $key eq "summary_port" and $whathash{$key}->{$akey} eq 0 ) {
                my $foo = basename( $akey, "__" );
                $pools{$pool}->{projects}->{$project}->{$what}->{$share}->{p_data}->{$foo} = 0;
              }
              if ( $share eq $key and $whathash{$key}->{$akey} ne 0 ) {
                $pools{$pool}->{projects}->{$project}->{$what}->{$share}->{p_data}->{$akey} = $whathash{$key}->{$akey};
              }
            }
          }
        }
      }
    }
  }
}

# returns sum of all LUN sizes #
sub add_luns {
  for my $pool ( keys %pools ) {
    my $subs = 0;
    for my $project ( keys %{ $pools{$pool}{projects} } ) {
      my $url  = "https://$ip/$storpath/$version/pools/$pool/projects/$project/luns";
      my $data = get_data($url);

      if ( $data eq "" ) { return; }

      my @arr = @{ $data->{luns} };
      my %volsize;
      for my $i ( 0 .. $#arr ) {
        $volsize{ $arr[$i]->{name} }->{data}            =  $arr[$i]->{space_data};
        $volsize{ $arr[$i]->{name} }->{size}            =  $arr[$i]->{volsize};
        $volsize{ $arr[$i]->{name} }->{used}            =  $arr[$i]->{space_total};
        $volsize{ $arr[$i]->{name} }->{snapshots}       =  $arr[$i]->{space_snapshots};
        $volsize{ $arr[$i]->{name} }->{used_percentage} = sprintf( "%.1f", $arr[$i]->{space_total} / ( $arr[$i]->{volsize} / 100 ) );
        $volsize{ $arr[$i]->{name} }->{compression}     = $arr[$i]->{compression};
        $volsize{ $arr[$i]->{name} }->{encryption}      = $arr[$i]->{encryption};
        $volsize{ $arr[$i]->{name} }->{reduction}       = $arr[$i]->{compressratio};
        $volsize{ $arr[$i]->{name} }->{uuid}            = $arr[$i]->{lunguid};
        $volsize{ $arr[$i]->{name} }->{exported}        = jsonbool_totext( $arr[$i]->{exported} );
        $volsize{ $arr[$i]->{name} }->{thin}            = jsonbool_totext( $arr[$i]->{sparse} );
        $volsize{ $arr[$i]->{name} }->{dedup}           = jsonbool_totext( $arr[$i]->{dedup} );
        $volsize{ $arr[$i]->{name} }->{targetgroup}     = $arr[$i]->{targetgroup};
        $volsize{ $arr[$i]->{name} }->{initiatorgroup}  = $arr[$i]->{initiatorgroup};
        $volsize{ $arr[$i]->{name} }->{lun_id}          = $arr[$i]->{lunguid};
        $subs += $arr[$i]->{volsize};
      }
      $pools{$pool}->{subscription} = $subs;
      $pools{$pool}->{projects}->{$project}->{luns} = {%volsize};
    }
  }
}

sub add_filesystems {

  for my $pool ( keys %pools ) {
    my $subs = 0;
    for my $project ( keys %{ $pools{$pool}{projects} } ) {
      my $url  = "https://$ip/$storpath/$version/pools/$pool/projects/$project/filesystems";
      my $data = get_data($url);

      if ( $data eq "" ) { return; }

      my @arr = @{ $data->{filesystems} };
      my %volsize;
      for my $i ( 0 .. $#arr ) {
        $volsize{ $arr[$i]->{name} }->{compression} = $arr[$i]->{compression};
        $volsize{ $arr[$i]->{name} }->{encryption}  = $arr[$i]->{encryption};
        $volsize{ $arr[$i]->{name} }->{reduction}   = $arr[$i]->{compressratio};
        $volsize{ $arr[$i]->{name} }->{snapshots}   = $arr[$i]->{space_snapshots};
        $volsize{ $arr[$i]->{name} }->{quota}       = $arr[$i]->{quota};
        $volsize{ $arr[$i]->{name} }->{used}        = $arr[$i]->{space_total};
        $volsize{ $arr[$i]->{name} }->{data}        = $arr[$i]->{space_data};
        $volsize{ $arr[$i]->{name} }->{id}          = $arr[$i]->{id};
      }
      $pools{$pool}->{projects}->{$project}->{filesystems} = {%volsize};
    }
  }

  #print Dumper \%pools;
  #return %volsize;
}

# returns array of pool names #
sub add_projects {
  my $url  = "https://$ip/$storpath/$version/pools";
  my $data = get_data($url);
  my %poolnames;

  if ( $data eq "" ) { return; }

  my @arr = @{ @$data{pools} };
  for my $i ( 0 .. $#arr ) {
    my $name = $arr[$i]->{name};
    if ( $arr[$i]->{status} eq "exported" ) {
      next;
    }
    my $url         = "https://$ip/$storpath/$version/pools/$name/projects";
    my $projectdata = get_data($url);
    if ( $projectdata eq "" ) { return; }
    my @projects = @{ @$projectdata{projects} };
    my %projectnames;
    for my $j ( 0 .. $#projects ) {
      my %projectitems;
      $projectitems{snapshot}                = $projects[$j]->{space_snapshots};
      $projectitems{used}                    = $projects[$j]->{space_total};
      $projectitems{data}                    = $projects[$j]->{space_data};
      $projectitems{id}                      = $projects[$j]->{id};
      $projectnames{ $projects[$j]->{name} } = {%projectitems};
    }
    $pools{$name}->{projects} = {%projectnames};
  }
}

# returns pools info (CAPACITY->Pool) #
sub add_poolsdata {
  my %poolsarr;
  my $k    = 0;
  my $url  = "https://$ip/$storpath/$version/pools";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  foreach my $pool ( @{ $data->{pools} } ) {
    if ( $pool->{status} eq "exported" ) {
      next;
    }
    my %table;
    my $asn = "";
    $asn                            = $pool->{asn};
    $table{free}                    = $pool->{usage}->{free};
    $table{size}                    = $table{free} + $pool->{usage}->{used};
    $table{data}                    = $pool->{usage}->{usage_data};
    $table{usage_replication}       = $pool->{usage}->{usage_replication};
    $table{available}               = $pool->{usage}->{available};
    $table{usage_metasize}          = $pool->{usage}->{usage_metasize};
    $table{compression}             = $pool->{usage}->{compression};
    $table{usage_child_reservation} = $pool->{usage}->{usage_child_reservation};
    $table{dedupsize}               = $pool->{usage}->{dedupsize};
    $table{usage_reservation}       = $pool->{usage}->{usage_reservation};
    $table{usage_total}             = $pool->{usage}->{usage_total};
    $table{dedupratio}              = $pool->{usage}->{dedupratio};
    $table{usage_metaused}          = $pool->{usage}->{usage_metaused};
    $table{total}                   = $pool->{usage}->{total};
    $table{snapshots}               = $pool->{usage}->{usage_snapshots};
    $table{used}                    = $pool->{usage}->{usage_total};
    my $tbl_size = $table{size} / 100;

    if ( !$tbl_size or $tbl_size eq "" or $tbl_size == 0 ) {
      $tbl_size = 1;
    }
    $table{used_percentage}         = sprintf( "%.1f", $table{used} / ($tbl_size) );
    $table{subscription}            = $pools{ $pool->{name} }{subscription};
    $table{subscription_percentage} = sprintf( "%.1f", ( $pools{ $pool->{name} }{subscription} / ($tbl_size) ) );
    $table{used}                    = $table{used};
    $table{free}                    = $table{free};
    $table{size}                    = $table{size};
    $table{data}                    = $table{data};
    $table{snapshots}               = $table{snapshots};
    $k++;
    $pools{ $pool->{name} }->{data} = {%table};
    $pools{ $pool->{name} }->{asn}  = $asn;
  }
}

sub get_filesystems_aggr {
  my %proj;
  for my $pool ( keys %pools ) {
    if ( defined $pools{$pool}->{projects} ) {
      for my $project ( keys %{ $pools{$pool}->{projects} } ) {
        if ( defined $pools{$pool}{projects}{$project}{filesystems} ) {
          for my $share ( keys %{ $pools{$pool}{projects}{$project}{filesystems} } ) {
            if ( !defined $proj{$share}{p_data}{"nfs3_bytes"} ) {
              $proj{$share}{p_data}{"nfs3_bytes"} = 0;
            }
            if ( !defined $proj{$share}{p_data}{"nfs4-1_bytes"} ) {
              $proj{$share}{p_data}{"nfs4-1_bytes"} = 0;
            }
            if ( !defined $proj{$share}{p_data}{"nfs4_bytes"} ) {
              $proj{$share}{p_data}{"nfs4_bytes"} = 0;
            }
            if ( !defined $proj{$share}{p_data}{"smb2_bytes"} ) {
              $proj{$share}{p_data}{"smb2_bytes"} = 0;
            }
            if ( !defined $proj{$share}{p_data}{"smb3_bytes"} ) {
              $proj{$share}{p_data}{"smb3_bytes"} = 0;
            }
            for my $pdata ( keys %{ $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data} } ) {
              $proj{$share}{p_data}{$pdata} += $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data}{$pdata};
              $proj{$share}{id} = $pools{$pool}{projects}{$project}{filesystems}{$share}{id};
            }
            $proj{$share}{p_data}{data_rate} = $proj{$share}{p_data}{"nfs3_bytes"} + $proj{$share}{p_data}{"nfs4-1_bytes"} +
                                               $proj{$share}{p_data}{"smb2_bytes"} + $proj{$share}{p_data}{"smb3_bytes"} +
                                               $proj{$share}{p_data}{"nfs4_bytes"}
          }
        }
      }
    }
  }

  return %proj;
}

sub get_luns_aggr {
  my %proj;
  for my $pool ( keys %pools ) {
    if ( defined $pools{$pool}->{projects} ) {
      for my $project ( keys %{ $pools{$pool}{projects} } ) {
        if ( defined $pools{$pool}{projects}{$project}{luns} ) {
          for my $lun ( keys %{ $pools{$pool}{projects}{$project}{luns} } ) {
            for my $pdata ( keys %{ $pools{$pool}{projects}{$project}{luns}{$lun}{p_data} } ) {
              if ( !defined $proj{$lun}{p_data}{iscsi_bytes} ) {
                $proj{$lun}{p_data}{iscsi_bytes} = 0;
              }
              if ( !defined $proj{$lun}{p_data}{iscsi_ops} ) {
                $proj{$lun}{p_data}{iscsi_ops} = 0;
              }
              if ( !defined $proj{$lun}{p_data}{fc_bytes} ) {
                $proj{$lun}{p_data}{fc_bytes} = 0;
              }
              if ( !defined $proj{$lun}{p_data}{fc_ops} ) {
                $proj{$lun}{p_data}{fc_ops} = 0;
              }

              $proj{$lun}{p_data}{$pdata} += $pools{$pool}{projects}{$project}{luns}{$lun}{p_data}{$pdata};
              $proj{$lun}{uuid} = $pools{$pool}{projects}{$project}{luns}{$lun}{uuid};
            }
            $proj{$lun}{p_data}{'io_rate'}   = $proj{$lun}{p_data}{'iscsi_ops'} + $proj{$lun}{p_data}{'fc_ops'};
            $proj{$lun}{p_data}{'data_rate'} = $proj{$lun}{p_data}{'iscsi_bytes'} + $proj{$lun}{p_data}{'fc_bytes'};
          }
        }
      }
    }
  }

  return %proj;
}

sub get_projects_aggr {
  my %proj;
  for my $pool ( keys %pools ) {
    my $lunbool   = 0;
    my $sharebool = 0;
    if ( defined $pools{$pool}->{projects} ) {
      for my $project ( keys %{ $pools{$pool}->{projects} } ) {
        $proj{$project}{id} = $pools{$pool}{projects}{$project}{id};
        if ( %{ $pools{$pool}{projects}{$project}{luns} } ) {
          for my $lun ( keys %{ $pools{$pool}->{projects}->{$project}->{luns} } ) {
            if ( defined $pools{$pool}{projects}{$project}{luns}{$lun}{p_data} ) {
              $lunbool = 1;
              for my $pdata ( keys %{ $pools{$pool}{projects}{$project}{luns}{$lun}{p_data} } ) {
                $proj{$project}{$pdata} += $pools{$pool}{projects}{$project}{luns}{$lun}{p_data}{$pdata};
              }
            }
          }
        }
        if ( $lunbool == 0 ) {
          if ( !defined $proj{$pool}{iscsi_bytes} ) {
            $proj{$pool}{iscsi_bytes} = 0;
          }
          if ( !defined $proj{$pool}{iscsi_ops} ) {
            $proj{$pool}{iscsi_ops} = 0;
          }
          if ( !defined $proj{$pool}{fc_bytes} ) {
            $proj{$pool}{fc_bytes} = 0;
          }
          if ( !defined $proj{$pool}{fc_ops} ) {
            $proj{$pool}{fc_ops} = 0;
          }
        }
        if ( %{ $pools{$pool}{projects}{$project}{filesystems} } ) {
          for my $share ( keys %{ $pools{$pool}{projects}{$project}{filesystems} } ) {
            if ( defined $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data} ) {
              for my $pdata ( keys %{ $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data} } ) {
                $sharebool = 1;
                $proj{$project}{$pdata} += $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data}{$pdata};
              }
            }
          }
        }
        if ( $sharebool == 0 ) {

          #$proj{$pool}{sftp_kilobytes} = 0;
          if ( !defined $proj{$pool}{'nfs4-1_bytes'} ) {
            $proj{$pool}{'nfs4-1_bytes'} = 0;
          }
          if ( !defined $proj{$pool}{'nfs4_bytes'} ) {
            $proj{$pool}{'nfs4_bytes'} = 0;
          }
          if ( !defined $proj{$pool}{'nfs3_bytes'} ) {
            $proj{$pool}{'nfs3_bytes'} = 0;
          }
          if ( !defined $proj{$pool}{'smb2_bytes'} ) {
            $proj{$pool}{'smb2_bytes'} = 0;
          }
          if ( !defined $proj{$pool}{'smb3_bytes'} ) {
            $proj{$pool}{'smb3_bytes'} = 0;
          }
        }
      }
    }
  }

  return %proj;
}

# sum of the defined values under @keys, "" when none is defined #
sub sum_defined {
  my $hash = shift;
  my @vals = grep { defined } map { $hash->{$_} } @_;
  return "" if ( !@vals );
  my $sum = 0;
  $sum += $_ for (@vals);
  return $sum;
}

sub get_pools_aggr {
  my %proj;
  for my $pool ( keys %pools ) {
    if ( defined $pools{$pool}->{projects} ) {
      for my $project ( keys %{ $pools{$pool}->{projects} } ) {
        my $lunbool   = 0;
        my $sharebool = 0;
        if ( !defined $proj{$pool}{iscsi_bytes} ) {
          $proj{$pool}{iscsi_bytes} = 0;
        }
        if ( !defined $proj{$pool}{iscsi_ops} ) {
          $proj{$pool}{iscsi_ops} = 0;
        }
        if ( !defined $proj{$pool}{fc_bytes} ) {
          $proj{$pool}{fc_bytes} = 0;
        }
        if ( !defined $proj{$pool}{fc_ops} ) {
          $proj{$pool}{fc_ops} = 0;
        }

        if ( defined $pools{$pool}{projects}->{$project}->{luns} ) {
          for my $lun ( keys %{ $pools{$pool}->{projects}->{$project}->{luns} } ) {
            if ( defined $pools{$pool}{projects}{$project}{luns}{$lun}{p_data} ) {
              $lunbool = 1;
              for my $pdata ( keys %{ $pools{$pool}{projects}{$project}{luns}{$lun}{p_data} } ) {
                $proj{$pool}{$pdata} += $pools{$pool}{projects}{$project}{luns}{$lun}{p_data}{$pdata};
              }
            }
          }
        }

        if ( defined $pools{$pool}{projects}{$project}{filesystems} ) {
          for my $share ( keys %{ $pools{$pool}{projects}{$project}{filesystems} } ) {
            if ( $sharebool == 0 ) {
              #$proj{$pool}{sftp_kilobytes} = "";
              if ( !defined $proj{$pool}{'nfs4_bytes'} ) {
                $proj{$pool}{'nfs4_bytes'} = 0;
              }
              if ( !defined $proj{$pool}{'nfs4-1_bytes'} ) {
                $proj{$pool}{'nfs4-1_bytes'} = 0;
              }
              if ( !defined $proj{$pool}{'nfs3_bytes'} ) {
                $proj{$pool}{'nfs3_bytes'} = 0;
              }
              if ( !defined $proj{$pool}{'smb2_bytes'} ) {
                $proj{$pool}{'smb2_bytes'} = 0;
              }
              if ( !defined $proj{$pool}{'smb3_bytes'} ) {
                $proj{$pool}{'smb3_bytes'} = 0;
              }
            }
            if ( defined $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data} ) {
              $sharebool = 1;
              for my $pdata ( keys %{ $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data} } ) {
                $proj{$pool}{$pdata} += $pools{$pool}{projects}{$project}{filesystems}{$share}{p_data}{$pdata};
              }
            }
          }
        }
      }
    }
    $proj{$pool}{'io_rate'}   = $proj{$pool}{'iscsi_ops'}    + $proj{$pool}{'fc_ops'};
    $proj{$pool}{'data_rate'} = $proj{$pool}{'iscsi_bytes'}  + $proj{$pool}{'fc_bytes'} +
                                $proj{$pool}{'nfs4-1_bytes'} + $proj{$pool}{'nfs3_bytes'} + $proj{$pool}{'nfs4_bytes'} +
                                $proj{$pool}{'smb2_bytes'}   + $proj{$pool}{'smb3_bytes'};
  }

  return %proj;
}

sub get_cachesize {
  my $url  = "https://$ip/$analytics/arc.size/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  my %a = work_valuesonly( $data, "arc", "size" );
  return %a;
}

sub get_cachehitratio {
  my $url  = "https://$ip/$analytics/arc.hitratio/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  my %a = work_valuesonly( $data, "arc", "hitratio" );
  return %a;
}

sub get_l2cachesize {
  my $url  = "https://$ip/$analytics/arc.l2_size/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  my %a = work_valuesonly( $data, "arc", "l2_size" );
  return %a;
}

sub get_l2cache_access {
  my $url  = "https://$ip/$analytics/arc.l2_accesses[hit/miss]/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  my %a = work_rwlikedata( $data, "access", "kilobytes", "mh" );
  return %a;
}

sub get_cache {
  my %lns;
  my %a = ( get_keyvaluedata( "arc", "size", "[component]" ), get_keyvaluedata( "arc", "accesses", "[hit/miss]" ) );

  for my $key ( keys %a ) {
    for my $akey ( keys %{ $a{$key} } ) {
      if ( $key ne "summary_port" ) {
        my $k = $key;
        $key =~ s/ /_/g;
        $lns{$key} = $a{$k}{$akey};
      }
    }
  }
  return %lns;
}

# adds io.bytes[disk] / io.ops[disk] of this node to %drives #
sub get_diskdata {
  my %disk_data = get_keyvaluedata( "io", "bytes", "[disk]", 1 );
  my %disk_ops  = get_keyvaluedata( "io", "ops",   "[disk]", 1 );
  my %unmatched;

  for my $set ( [ \%disk_data, "io_bytes", "disk_data" ], [ \%disk_ops, "io_ops", "disk_iops" ] ) {
    my ( $values, $from, $to ) = @{$set};
    for my $key ( keys %{$values} ) {
      next if ( $key eq "summary_port" );
      my $serial = $disk_lookup{$key} // $disk_lookup{ basename( $key, "/" ) };
      if ( !defined $serial ) {
        $unmatched{$key} = 1;
        next;
      }
      $drives{$serial}{$to} += $values->{$key}{$from};
    }
  }

  # the analytics key format was never seen on a multi-chassis system, this is what tells us
  if (%unmatched) {
    $logger->info( "IP: $ip disk analytics keys without a drive: " . join( "; ", sort keys %unmatched )
                 . " | known keys: " . join( "; ", sort keys %disk_lookup ) );
  }
}

# return read and write operations works for iSCSI(NODE->iSCSI) and IO(DISK->IO) #
sub get_rw {
  my $what   = shift;
  my $option = shift;
  my $foo    = "";
  my %rwops;

  my $url = "";
  if ( !defined $option ) {
    $option = "ops";
  }
  $foo = "$what" . ".$option";

  $url = "https://$ip/$analytics/$foo" . "[op]/data?start=$datatime&span=hour&granularity=minute";

  my $data = get_data($url);
  if ( $data eq "" ) { return; }

  return work_rwlikedata( $data, $what, $option );
}

sub work_rwlikedata {
  my $data   = shift;
  my $what   = shift;
  my $option = shift;
  my $type   = shift;
  my %rwops;
  my $tp         = "";
  my $denom      = 1;
  my $toval      = 0;
  my $ttval      = 0;
  my $type_one   = "fail";
  my $type_two   = "fail";
  my $data_count = 0;

  if ( $option and $option eq "bytes" ) {
    $tp = "_data";
  }
  elsif ( $option and $option eq "avglatency" ) {
    $denom = 1000;
    $tp    = "_latency";
  }
  else {
    $tp = "_io";
  }
  if ( !defined @$data{"data"} ) {
    return;
  }
  my @arr = @{ @$data{"data"} };
  @arr = @arr[ $#arr - 4 .. $#arr ];

  if ( !defined $type or $type eq "rw" ) {
    $type_one = "read";
    $type_two = "write";
  }
  elsif ( $type eq "mh" ) {
    $type_one = "hits";
    $type_two = "misses";
  }
  else {
    $type_one = "in";
    $type_two = "out";
  }

  if ( $type_one eq "fail" ) { $logger->error("Key type fail"); }

  for my $i ( 0 .. $#arr ) {
    my $neco = $arr[$i]{data}->{value};
    if ( !defined $neco or $neco eq "" ) {
      $neco = 0;
    }
    if ( $neco eq 0 ) { $data_count++; }

    else {
      if ( lc( $arr[$i]{data}->{data}->[0]->{key} ) eq $type_one ) {
        $toval += $arr[$i]{data}->{data}->[0]->{value};

        if ( !defined $arr[$i]{data}->{data}->[1]->{value} ) {
          $ttval += 0;
        }
        else {
          $ttval += $arr[$i]{data}->{data}->[1]->{value};
        }
        $data_count++;
      }
      else {
        if ( !defined $arr[$i]{data}->{data}->[1]->{value} ) {
          $toval += 0;
        }
        else {
          $toval += $arr[$i]{data}->{data}->[1]->{value};
        }
        $ttval += $arr[$i]{data}->{data}->[0]->{value};
        $data_count++;
      }
    }
  }
  if ( $option and $option eq "avglatency" ) {
    $rwops{ "$what" . $tp . "_" . "$type_one" } = sprintf( "%.3f", ( $toval / $data_count ) / $denom );
    $rwops{ "$what" . $tp . "_" . "$type_two" } = sprintf( "%.3f", ( $ttval / $data_count ) / $denom );
  }
  else {
    $rwops{ "$what" . $tp . "_" . "$type_one" } = sprintf( "%.f", ( $toval / $data_count ) / $denom );
    $rwops{ "$what" . $tp . "_" . "$type_two" } = sprintf( "%.f", ( $ttval / $data_count ) / $denom );
  }

  # print Dumper \%rwops;
  return %rwops;
}

sub get_keyvaluedata {
  my $what     = shift;
  my $option   = shift;
  my $brackets = shift;
  my $full_key = shift;    # keep "chassis/HDD 0" instead of cutting it to "HDD 0"
  my %rwops;
  my $foo = "";

  my $url = "";
  if ( !defined $option ) {
    $option = "ops";
  }
  $foo = "$what" . ".$option" . "$brackets";
  $url = "https://$ip/$analytics/$foo/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);
  if ( $data eq "" ) { return; }
  return work_keyvaluedata( $data, $what, $option, $full_key );
}

sub work_keyvaluedata {
  my $data   = shift;
  my $what   = shift;
  my $option   = shift;
  my $full_key = shift;
  my %lunstat;
  my $denom = 1;
  my $check = 0;

  if ( $option eq "bytes" ) {
    $denom = 1;
  }
  if ( !defined @$data{"data"} ) {
    return;
  }
  my @arr = @{ @$data{data} };
  @arr = @arr[ $#arr - 4 .. $#arr ];
  for my $i ( 0 .. $#arr ) {
    next if ( !@arr or !defined $arr[$i]->{data}->{data} );
    my @innerarr = @{ $arr[$i]->{data}->{data} };
    for my $k ( 0 .. $#innerarr ) {
      if ( defined $innerarr[$k]->{key} ) {
        my $key = $full_key ? $innerarr[$k]->{key} : basename( $innerarr[$k]->{key}, '/' );
        $lunstat{$key}->{ $what . "_" . $option } += $innerarr[$k]->{value};
        $check++;
      }
    }
  }

  #print Dumper \%lunstat;
  #print $checker;
  for my $key ( keys %lunstat ) {
    $lunstat{$key}->{ $what . "_" . $option } = sprintf( "%.f", ( ( $lunstat{$key}->{ $what . "_" . $option } / 5 ) / $denom ) );
    $lunstat{summary_port}->{ "summary__" . $what . "_" . $option } += $lunstat{$key}->{ $what . "_" . $option };
  }
  if ( $check == 0 ) {
    $lunstat{summary_port}->{ "summary__" . $what . "_" . $option } = 0;
  }

  return %lunstat;
}

# returns iops by protocol (NODE->IO) #
sub get_iops {
  my $protocol = shift;
  my $url      = "https://$ip/$analytics/$protocol.ops/data?start=$datatime&span=hour&granularity=minute";
  my $data     = get_data($url);

  if ( $data eq "" ) { return; }

  return work_valuesonly( $data, "$protocol", "iops" );
}

# returns latency of a protocol #
sub get_latency {
  my $protocol = shift;
  my $url      = "";
  my $data     = "";
  $url  = "https://$ip/$analytics/$protocol.avglatency/data?start=$datatime&span=hour&granularity=minute";
  $data = get_data( $url, "dontcatch" );
  if ( $data eq "" ) {
    $url  = "https://$ip/$analytics/$protocol.ops[latency]/data?start=$datatime&span=hour&granularity=minute";
    $data = get_data($url);
    if ( $data eq "" ) { return; }

    return calculate_latency( $data, "$protocol" );
  }

  return work_valuesonly( $data, "$protocol", "latency" );
}

sub get_bytes {
  my $protocol = shift;
  my $url      = "https://$ip/$analytics/$protocol.bytes/data?start=$datatime&span=hour&granularity=minute";
  my $data     = get_data($url);

  if ( $data eq "" ) { return; }

  return work_valuesonly( $data, "$protocol", "bytes" );
}

# returns cpu load (NODE->Cpu) #
sub get_cpu {
  my $url  = "https://$ip/$analytics/cpu.utilization/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  #print Dumper \%cpu;
  return work_valuesonly( $data, "cpu", "utilization" );
}

sub calculate_latency {
  my $data   = shift;
  my $what   = shift;
  my $option = shift;
  my %values;
  my $value      = 0;
  my $data_count = 0;

  if ( !defined @$data{data} ) {
    return;
  }
  my @arr = @{ @$data{data} };
  @arr = @arr[ $#arr - 4 .. $#arr ];
  for my $i ( 0 .. $#arr ) {
    my $sample_sum       = 0;
    my $sample_value_sum = 0;
    if ( $arr[$i]->{data}->{data} ) {
      my @lat_break = @{ $arr[$i]->{data}->{data} };
      for my $k ( 0 .. $#lat_break ) {
        $sample_value_sum += $lat_break[$k]->{value};
        $sample_sum       += $lat_break[$k]->{key} * $lat_break[$k]->{value};
      }
      if ( $sample_value_sum == 0 ) {
        $sample_value_sum = 1;
      }
      $value += ( $sample_sum / $sample_value_sum );
    }
    $data_count++;
  }
  $values{ "$what" . "_" . "latency" } = sprintf( "%.3f", ( ( $value / $data_count ) / 1000 ) );
  return %values;
}

sub work_valuesonly {
  my $data   = shift;
  my $what   = shift;
  my $option = shift;
  my $unit   = shift;
  my %values;
  my $value;
  my $denom      = 1;
  my $data_count = 0;

  if ( defined $unit and $unit eq "bytes" ) {
    $denom = 1;
  }
  if ( !@$data{data} or ref( @$data{data} ) ne "ARRAY" ) {
    return;
  }
  my @arr = @{ @$data{data} };
  @arr = @arr[ $#arr - 4 .. $#arr ];
  for my $i ( 0 .. $#arr ) {
    if ( $arr[$i]->{data}->{value} ) {
      $value += $arr[$i]->{data}->{value};
    }
    else {
      $value += 0;
    }
    $data_count++;
  }
  if ( $option eq "avglatency" ) {
    $values{ "$what" . "_" . "$option" } = sprintf( "%.3f", ( ( $value / $data_count ) / $denom ) );
  }
  elsif ( $option eq "latency" ) {
    $values{ "$what" . "_" . "$option" } = sprintf( "%.3f", ( ( $value / $data_count ) / 1000 ) );
  }
  else {
    $values{ "$what" . "_" . "$option" } = sprintf( "%.f", ( ( $value / $data_count ) / $denom ) );
  }
  return %values;
}

# returns data by protocol and specified unit of data (NODE->Data>FCP/iSCSI/FTP) #
sub get_protocoldata {
  my $protocol = shift;
  my $unit     = $protocol_unit{$protocol};
  my $url      = "https://$ip/$analytics/$protocol.$unit/data?start=$datatime&span=hour&granularity=minute";
  my $data     = get_data($url);

  if ( $data eq "" ) { return; }

  return work_valuesonly( $data, $protocol, "data", $unit );
}

# returns network in and out trafic on nic port (NODE->Data>'Network IN/OUT') #
sub get_nicinout {
  my %netinout;

  my $url  = "https://$ip/$analytics/nic.kilobytes[direction]/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  return work_rwlikedata( $data, "nic", "bytes", "in" );
}

sub get_netinout {
  my %netinout;

  my $url  = "https://$ip/$analytics/net.kilobytes[direction]/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  return work_rwlikedata( $data, "net", "kilobytes", "in" );
}

# return data rate by device (NODE->Data>'Network Device') NOTDONE #
sub get_netdevice {
  my $url  = "https://$ip/$analytics/nic.kilobytes[device]/data?start=$datatime&span=hour&granularity=minute";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }

  my %nic = work_keyvaluedata( $data, "nic", "kilobytes" );
  for my $key ( keys %nic ) {
    for my $nkey ( keys %{ $nic{$key} } ) {
      $devices{$key}->{$nkey} = $nic{$key}->{$nkey};
    }
  }

  #print Dumper \%devices;
  return %devices;
}

sub get_devices {
  my $url  = "https://$ip/api/network/$version/devices";
  my $data = get_data($url);

  if ( $data eq "" ) { return; }
  my @arr = @{ $data->{devices} };
  for my $i ( 0 .. $#arr ) {
    $devices{ $arr[$i]{device} }->{factory_mac} = $arr[$i]{factory_mac};
  }
}

sub add_initiatordata {
  my %fsa;
  my @whats      = ( "iscsi", "iscsi", "fc",  "fc" );
  my @operations = ( "ops",   "bytes", "ops", "bytes" );
  for my $i ( 0 .. $#whats ) {
    my %shareaggr = get_keyvaluedata( $whats[$i], $operations[$i], "[initiator]" );
    for my $key ( keys %shareaggr ) {
      for my $akey ( keys %{ $shareaggr{$key} } ) {
        $fsa{$key}->{$akey} = $shareaggr{$key}->{$akey};
      }
    }
  }
  for my $group ( keys %igs ) {
    if ( defined $igs{$group} ) {
      for my $initiator ( keys %{ $igs{$group} } ) {
        if ( $initiator eq "node" ) {
          next;
        }
        for my $key ( keys %fsa ) {
          for my $akey ( keys %{ $fsa{$key} } ) {
            if ( $key eq "summary_port" and $fsa{$key}->{$akey} eq 0 ) {
              my $foo = basename( $akey, "__" );
              if ( !defined $igs{$group}{$initiator}{$foo} ) {
                $igs{$group}{$initiator}{$foo} = 0;
              }
            }
            if ( $igs{$group}{$initiator}{alias} eq $key and $fsa{$key}->{$akey} ne 0 ) {
              if ( !$igs{$group}{$initiator}{$akey} ) {
                $igs{$group}{$initiator}{$akey} = $fsa{$key}->{$akey};
              }
              else {
                $igs{$group}{$initiator}{$akey} += $fsa{$key}->{$akey};
              }
            }
          }
        }
      }
    }
  }

  #print Dumper \%fsa;
  #print Dumper \%igs;
}

sub get_initiatorgroups {
  my @protocols = ( "iscsi", "fc" );
  for my $i ( 0 .. $#protocols ) {
    my $url  = "https://$ip/api/san/$version/$protocols[$i]/initiator-groups";
    my $data = get_data($url);
    if ( $data eq "" ) { return; }
    if ( @{ $data->{groups} } ) {
      my @arr = @{ $data->{groups} };
      for my $j ( 0 .. $#arr ) {
        my %helparr;

        #print Dumper $arr[$j]->{initiators};
        foreach my $initiator ( @{ $arr[$j]->{initiators} } ) {
          if ( !exists $igs{ $arr[$j]{name} }{$initiator} ) {
            $igs{ $arr[$j]{name} }{$initiator} = {};
          }
        }
      }
    }
    my $uurl  = "https://$ip/api/san/$version/$protocols[$i]/initiators";
    my $ddata = get_data($uurl);
    if ( $ddata eq "" ) { return; }
    if ( @{ $ddata->{initiators} } ) {
      my @arra = @{ $ddata->{initiators} };
      for my $i ( 0 .. $#arra ) {
        for my $ingroup ( keys %igs ) {
          for my $initiator ( keys %{ $igs{$ingroup} } ) {
            if ( $arra[$i]->{initiator} eq $initiator ) {
              $igs{$ingroup}{$initiator}{alias} = $arra[$i]->{alias};
              if ( !$igs{$ingroup}{node} ) {
                $igs{$ingroup}{node} = "$nodename ";
              }
              else {
                if ( index( $igs{$ingroup}{node}, $nodename ) == -1 ) {
                  $igs{$ingroup}{node} .= "$nodename";
                }
              }
            }
          }
        }
      }
    }
  }
}

# adds the present disks of every chassis to %drives and fills %disk_lookup #
sub get_diskserial {
  my %label_serials;
  for my $key ( sort keys %chassis ) {
    my $url  = "https://$ip/api/hardware/$version/chassis/$key/disk";
    my $data = get_data($url);

    if ( $data eq "" ) { return; }

    for my $disk ( @{ $data->{disk} } ) {
      next if ( !$disk->{present} or !$disk->{serial} or !defined $disk->{label} );
      my $serial = $disk->{serial};
      $drives{$serial}{label}          = $disk->{label};
      $drives{$serial}{chassis}        = $chassis{$key}{name} // $key;
      $drives{$serial}{chassis_serial} = $chassis{$key}{serial};
      $drives{$serial}{timestamp}      = time();
      $drives{$serial}{disk_data}    //= 0;
      $drives{$serial}{disk_iops}    //= 0;

      for my $prefix ( grep { defined and $_ ne "" } ( $chassis{$key}{name}, $chassis{$key}{serial}, $key ) ) {
        $disk_lookup{"$prefix/$disk->{label}"} = $serial;
      }
      push( @{ $label_serials{ $disk->{label} } }, $serial );
    }
  }

  # a bare label only identifies a disk when no other chassis on this node has it
  for my $label ( keys %label_serials ) {
    $disk_lookup{$label} = $label_serials{$label}[0] if ( @{ $label_serials{$label} } == 1 );
  }
}


sub get_nodename {
  my $url  = "https://$ip/api/system/$version/version";
  my $node = get_data($url);

  if ( $node eq "" ) { $logger->error("Couldnt get system version"); return; }

  $asn = $node->{version}->{asn};
  $device_conf{model} = $node->{version}{'product'};
  $device_conf{version} = $node->{version}{'version'};

  return $node->{version}->{nodename};
}

sub get_chassis {
  my $url  = "https://$ip/api/hardware/$version/chassis";
  my $data = get_data($url);
  my %chas;

  if ( $data eq "" ) { return; }

  my @arr = @{ $data->{chassis} };
  for my $i ( 0 .. $#arr ) {
    my $chasnumber = basename( $arr[$i]{href}, "/" );
    $chas{$chasnumber}{serial} = $arr[$i]{serial};
    $chas{$chasnumber}{name}   = $arr[$i]{name};
    $node_info{$arr[$i]{name}}{serial} = $arr[$i]{serial};
  }
  return %chas;
}

# universal sub that returns json data using session #
sub get_data {
  my $url         = shift;
  my $error_catch = "";
  $error_catch = shift;
  #warn "GET ME THE URL: $url";
  my $ua = LWP::UserAgent->new(
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  my $req = HTTP::Request->new( GET => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'Accept'         => 'application/json' );
  $req->header( 'Connection'     => 'keep-alive' );
  $req->header( 'X-Auth-Session' => $cookie );

  my $res = $ua->request($req);
  if ( !$res->is_success ) {
    $logger->error("ERROR:Cannot get data \n");
    $logger->error( $res->content );
    return "";
  }
  else {
    my $data = decode_json( $res->content );
#    warn "$url AND ERR ".$res->content."\n\n";
    return $data;
  }
}

sub post_data {
  my $url     = shift;
  my $content = shift;
  my $header  = [ 'Content-Type' => 'application/json; charset=UTF-8' ];
  my $ua      = LWP::UserAgent->new(
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  my $req = HTTP::Request->new( POST => $url );

  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'X-Auth-Session' => $cookie );
  $req->content( encode_json($content) );

  my $res = $ua->request($req);
  if ( !$res->is_success ) {
    $logger->error("ERROR:POST failed \n");
    $logger->error( $res->content );
    return "";
  }
  else {
    #print "\n POSTED \n";
    #print Dumper $res;
    return "posted";
  }
}

sub put_data {
  my $url     = shift;
  my $content = shift;
  my $header  = [ 'Content-Type' => 'application/json; charset=UTF-8' ];
  my $ua      = LWP::UserAgent->new(
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  my $req = HTTP::Request->new( PUT => $url );

  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'X-Auth-Session' => $cookie );

  my $res = $ua->request($req);
  if ( !$res->is_success ) {
    $logger->error("ERROR:PUT failed \n");
    $logger->error( $res->content );
    return "";
  }
  else {
    return "put";
  }
}

sub connection_error {
  my $res = shift;
  return "" if ( ( $res->header('Client-Warning') // "" ) ne "Internal response" );

  my $reason = $res->message;
  if ( $reason =~ /SSL connect attempt failed/ ) {
    $reason = "TLS handshake failed: $reason";
    if ( $reason =~ /unsupported protocol|handshake failure|no protocols available|dh key too small/ ) {
      $reason .= ". The appliance probably offers only TLS 1.0/1.1 or legacy ciphers, which OpenSSL on this host refuses; update the appliance TLS settings or firmware";
    }
  }
  return $reason;
}

sub login {
  my $username = shift;
  my $password = shift;
  my $check = shift;
  my $url   = "https://$ip/api/access/$version";
  my $ua    = LWP::UserAgent->new(
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  my $req = HTTP::Request->new( POST => $url );
  $req->header( 'Content-Type' => 'application/json' );
  $req->header( 'Accept'       => 'application/json' );
  $req->header( 'Connection'   => 'keep-alive' );
  # decode_json gave us characters; Basic auth needs the UTF-8 bytes
  my ( $user_bytes, $pass_bytes ) = ( $username, $password );
  utf8::encode($user_bytes);
  utf8::encode($pass_bytes);
  $req->authorization_basic( $user_bytes, $pass_bytes );
  my $res = $ua->request($req);

  if ($check) {
    logout( $res->headers->{"x-auth-session"} ) if ( $res->is_success );
    return ( $res->code, connection_error($res) );
  }

  if ( !$res->is_success ) {
    $logger->error( "ERROR: Login to API failed: " . $res->status_line . "\n" );
    $logger->error( $res->content );
    return "";
  }
  else {
    my $cookie = $res->headers->{"x-auth-session"};
    return $cookie;
  }
}

# logs out and closes session access #
sub logout {
  my $session = shift // $cookie;
  my $url = "https://$ip/api/access/$version";
  my $ua  = LWP::UserAgent->new(
    ssl_opts => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  my $req = HTTP::Request->new( DELETE => $url );
  $req->header( 'Content-Type'   => 'application/json' );
  $req->header( 'Accept'         => 'application/json' );
  $req->header( 'Connection'     => 'keep-alive' );
  $req->header( 'X-Auth-Session' => $session );

  my $res = $ua->request($req);
  if ( !$res->is_success ) {
    $logger->error("ERROR: Logout to API failed\n");
    $logger->error( $res->content );
    return "";
  }
  else {
    #print "\nlogged out\n";
  }
}

sub jsonbool_totext {
  my $bool = shift;
  if ( $bool == 1 ) {
    return "true";
  }
  elsif ( $bool == 0 ) {
    return "false";
  }
  else {
    return "";
    $logger->error( "Variable is not JSON boolean value" . __FILE__ . ":" . __LINE__ );
  }
}

# generates time for data extraction #
sub data_time {
  my $time = shift;
  my ( $sec, $min, $hour, $mday, $mon, $year ) = ( gmtime( $time - 3600 ) );
  my $dt = gmtime2utc( $sec, $min, $hour, $mday, $mon, $year );
  if ( $version eq "v1" ) {
    $dt =~ s/-//g;
    $dt =~ s/Z//g;
  }
  return $dt;
}

# generates pseudo start of data retrieval interval #
sub start_time {
  my $time = shift;
  my ( $sec, $min, $hour, $mday, $mon, $year ) = ( gmtime( $time - 300 ) );
  return gmtime2utc( $sec, $min, $hour, $mday, $mon, $year );
}

# generates pseudo end of data retrieval interval #
sub end_time {
  return time();
}

sub timestamp {
  my $time = shift;
  my ( $sec, $min, $hour, $mday, $mon, $year ) = ( gmtime($time) );
  return gmtime2utc( $sec, $min, $hour, $mday, $mon, $year, 1 );
}

# transforms given gmtime to UTC #
sub gmtime2utc {
  my ( $sec, $min, $hour, $mday, $mon, $year, $secbool ) = @_;
  $year += 1900;
  $mon  += 1;
  $mon  = sprintf( "%02d", $mon );
  $mday = sprintf( "%02d", $mday );
  $hour = sprintf( "%02d", $hour );
  $min  = sprintf( "%02d", $min );
  if ( defined $secbool and $secbool == 1 ) {
    return "$year-$mon-$mday" . "T" . "$hour:$min:$sec" . "Z";
  }
  else {
    return "$year-$mon-$mday" . "T" . "$hour:$min:00Z";
  }
}

sub filetime {
  my ( $sec, $min, $hour, $mday, $mon, $year ) = ( localtime($time) );
  my $utctime = gmtime2utc( $sec, $min, $hour, $mday, $mon, $year );
  $utctime = substr( $utctime, 0, -4 );
  $utctime =~ s/-//g;
  $utctime =~ s/://g;
  $utctime =~ s/T/_/g;
  return $utctime;
}

# returns file name  from file path #
sub basename {
  my $full      = shift;
  my $separator = shift;
  my $out       = "";

  #my $length = length($full);
  if ( defined $separator and defined $full and index( $full, $separator ) != -1 ) {
    $out = substr( $full, length($full) - index( reverse($full), $separator ), length($full) );
    return $out;
  }
  return $full;
}

sub to_gib {
  my $value = shift;
  my $GiB   = 1073741824;
  return sprintf( "%.1f", ( $value / $GiB ) );
}

sub to_tib {
  my $value = shift;
  my $GiB   = 1073741824;
  return sprintf( "%.3f", ( ( $value / $GiB ) / 1024 ) );
}

sub apitest {
  my $client = shift;
  my $data   = shift;

  my $mvc_dir      = $FindBin::Bin;
  my $username     = $data->{apiUsername};
  my $password     = $data->{apiPassword};
  my $ipone        = $data->{node1Host};
  my $iptwo        = $data->{node2Host};
  my $alias        = $data->{hostalias};
  my $hostcfg_id   = $data->{hostcfg_id};
  my $api_port     = $data->{apiPort} || 215;
  $starttime       = start_time($time);
  $endtime         = end_time($time);
  $time            = time();
  $ft              = filetime();
  my %weird_perf;
  my @versions  = ( "v2.0", "v1" );

  #>debug
  my $debug = 0;

  #>

  my $setup;

  my @ips = ( $ipone, $iptwo );


my $http      = "https";

my $analytics = "";
my $start     = "data?start";
my $span      = "span=hour&granularity=minute";
my $datatime  = "";
my $skipped   = 0;
my $api_check = 0;
my $test = Test->new($client);
my @rows;

foreach my $currentip (@ips) {
  $ip = "$currentip".":$api_port";
  if ( $ip eq ":$api_port" ) {
    next;
  }

  my ($code, $text) = Xormon::conntest_tcp($currentip, $api_port);
  $test->addSection("API host network connection", $code, $text);
  if ($code == 0){
    return $test->stop();
  }

  my ( $login_code, $conn_error ) = ( 0, "" );
  foreach my $c_version (@versions) {
    $version = $c_version;
    ( $login_code, $conn_error ) = login($username,$password,1);
    if ( $login_code != 404 ) {
      $api_check = 1;
      last;
    }
  }
  $datatime  = data_time($time);
  $analytics = "api/analytics/$version/datasets";

  if ( $api_check == 0 ) {
    push(@rows, "Check your appliance for REST API support, please.");
    $test->addSection("API versions test", 0, \@rows);
    #return $test->stop();
    next;
  }
  if ( $conn_error ne "" ) {
    push(@rows, "$conn_error. IP: $ip");
    $test->addSection("API connection test", 0, \@rows);
    return $test->stop();
  }
  if ( $login_code == 401 ) {
    push(@rows, "Invalid username or password. IP: $ip");
    $test->addSection("API login test", 0, \@rows);
    return $test->stop();
  }
  $cookie = login($username,$password);
  if ( !defined $cookie || $cookie eq "" ) {
    if ( $skipped == 0 ) {
      $skipped++;
      push(@rows, "Cookie is not defined IP: $ip ");
      next;
    }
    else {
      push(@rows, "Cookie is not defined IP: $ip ");
      $test->addSection("Device connection ", 0 , \@rows);
      #return $test->stop();
    }
  }
  my $curl     = "$http://$ip/api/system/$version/version";
  my $confdata = get_data($curl);
  if ( !defined $confdata || $confdata eq "" ) {
    push(@rows, "Couldn't get configuration data.");
    $test->addSection("Configuration data test", 0 , \@rows);
    logout();
    return $test->stop();
  }

  else {
    my %foo     = %{ $confdata->{version} };
    my $release = "";
    $release = $foo{ak_release};
    push(@rows, "Name      : $foo{nodename}\n");
    push(@rows, "Product   : $foo{product}\n");
    push(@rows, "Model     : $foo{mkt_product}\n");
    push(@rows, "Release   : $release\n");
    push(@rows, "Version   : $foo{version}\n");
    push(@rows, "Boot time : $foo{boot_time}\n");
    $test->addSection("Configuration data test", 1 , \@rows);
  }
    undef @rows;
    my $purl     = "$http://$ip/$analytics/cpu.utilization/$start=$datatime&$span";
    my $perfdata = get_data($purl);

    if ( !defined $perfdata || $perfdata eq "" ) {
      push(@rows, "Couldn't get performance data.");
      $test->addSection("Performance data test", 0 , \@rows);
      logout();
      return $test->stop();
    }
    else {
      push(@rows, "Performance: OK");
      $test->addSection("Performance data test", 1, \@rows);
    }
  logout();
  $ip        = "";
  $cookie    = "";
  $api_check = "";
  $version   = "";
  $analytics = "";
  $datatime  = "";
}
  return $test->stop();
}

$server->close();
