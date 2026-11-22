use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/";    # use lib in this folder
use lib '../../../perl-modules';
use OracleDB;
use Xormon;
use File::Temp qw(tempfile);
use File::Copy;
use Test;
use XormonLogger;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3303;
my $port         = Xormon::checkPrefixPort($DEFAULT_PORT);
my $logger;

my $server = IO::Socket->new(
  Domain    => AF_INET,
  Type      => SOCK_STREAM,
  Proto     => 'tcp',
  LocalHost => Xormon::getServiceHost(),
  LocalPort => $port,
  ReusePort => 1,
  Listen    => $Xormon::LISTEN_BACKLOG,
) || die "Can't open socket: $@";
Xormon::log("Service listening on port $port");

my $client;
my $time = time();
my $ft   = filetime();
my %instance_names;
my %host_names;
my %pdb_names;
my $MVC_DIR = $FindBin::Bin;
my $IOSTATS_DIR = "$MVC_DIR/iostats";

# doc: README.md#service-identity, README.md#aas-time-per-second
my @SERVICE_COUNTERS = qw(
  calls commits rollbacks executions cursors
  read write logical_reads redo_size
  db_time db_cpu
  wait_user_io wait_concurrency wait_cluster wait_application
);
my @SERVICE_GAUGES = qw( sessions sessions_active sessions_blocked );

# doc: README.md#dataguard-metrics
my @DATAGUARD_GAUGES = qw( apply_lag apply_gap transport_gap );

# doc: README.md#waitclass-metrics, README.md#aas-time-per-second
my @WAITCLASS_COUNTERS = qw( wait_time wait_time_fg waits waits_fg );

# doc: README.md#session-metrics
my @SESSION_GAUGES = qw( sessions_blocked blocked_seconds_max active_seconds_max transaction_seconds_max );

# doc: README.md#sqlstat-watchlist
my @SQLSTAT_COUNTERS = qw( executions elapsed_time cpu_time buffer_gets disk_reads rows_processed );
my $SQLSTAT_WATCH_MAX = 25;
my $SQLSTAT_RETIRE_SECONDS = 7 * 24 * 3600;

# doc: README.md#sqlstat-statement-text
my $SQLSTAT_SNIPPET_MAX  = 220;
my $SQLSTAT_SNIPPET_PART = 80;
my $SQLSTAT_SNIPPET_HEAD = 30;

# doc: README.md#top-sql-table
my $TOP_SQL_ROWS = 20;

# doc: README.md#asm-diskgroup-metrics
my @ASMDISKGROUP_GAUGES = qw(
  capacity_total capacity_free capacity_used capacity_percent
  usable_file required_mirror_free offline_disks
);

# doc: README.md#asm-disk-metrics
my @ASMDISK_GAUGES   = qw( capacity_total capacity_free capacity_used capacity_percent read_errs write_errs );
my @ASMDISK_COUNTERS = qw(
  read write bytes_read bytes_written read_time write_time
  hot_read hot_write hot_bytes_read hot_bytes_written
  cold_read cold_write cold_bytes_read cold_bytes_written
);

# doc: README.md#asm-item-properties
my @ASMDISKGROUP_PROPS = qw( name state type );
my @ASMDISK_PROPS      = qw( name diskgroup path failgroup mode_status state header_status redundancy );

# doc: README.md#asm-per-instance-path
my $ASMDISK_PATH_PREFIX = 'path:';

# doc: README.md#event-metric-map, README.md#cumulative-ratio-latency
my @WAITEVENT_COUNTERS = qw( wait_time waits );

my %EVENT_METRIC = (
  'db file scattered read'         => 'dbfilescatteredread',
  'db file sequential read'        => 'dbfilesequentialread',
  'db file single write'           => 'dbfilesinglewrite',
  'db file parallel write'         => 'dbfileparallelwrite',
  'log file sync'                  => 'logfilesync',
  'log file single write'          => 'logfilesinglewrite',
  'log file parallel write'        => 'logfileparallelwrite',
  'flashback log file sync'        => 'flashbacklogfilesync',
  'gc cr block 2-way'              => 'gccrblock2way',
  'gc cr block 3-way'              => 'gccrblock3way',
  'gc current block 2-way'         => 'gccurrentblock2way',
  'gc current block 3-way'         => 'gccurrentblock3way',
  'gc cr block busy'               => 'gccrblockbusy',
  'gc cr block congested'          => 'gccrblockcongested',
  'gc cr block lost'               => 'gccrblocklost',
  'gc cr grant 2-way'              => 'gccrgrant2way',
  'gc cr grant congested'          => 'gccrgrantcongested',
  'gc current block busy'          => 'gccurrentblockbusy',
  'gc current block congested'     => 'gccurrentblockcongested',
  'gc current block lost'          => 'gccurrentblocklost',
  'gc current grant 2-way'         => 'gccurrentgrant2way',
  'gc current grant busy'          => 'gccurrentgrantbusy',
  'gc current grant congested'     => 'gccurrentgrantcongested',
  'gc cr failure'                  => 'gccrfailure',
  'gc current retry'               => 'gccurrentretry',
  'gc current split'               => 'gccurrentsplit',
  'gc cr disk read'                => 'gccrdiskread',
  'gc cr multi block request'      => 'gccrmultiblockrequest',
  'gc current multi block request' => 'gccurrentmultiblockrequest',
  'gc buffer busy acquire'         => 'gcbufferbusyacquire',
  'gc buffer busy release'         => 'gcbufferbusyrelease',
  'gc remaster'                    => 'gcremaster',
);

# doc: README.md#gc-transfer-metrics, README.md#cumulative-ratio-latency
my @GCTRANSFER_COUNTERS = qw( cr_time cr_blocks cur_time cur_blocks );

# doc: README.md#sysmetric-scale, README.md#int4-rounding
my %SYSMETRIC_SCALE = (
  'Global Cache Average CR Get Time'      => [ 10, 1,       1 ],
  'Global Cache Average Current Get Time' => [ 10, 1,       1 ],
  'Cell Physical IO Interconnect Bytes'   => [ 1,  1048576, 0 ],
  'Hard Parse Count Per Sec'              => [ 1,  1,       0 ],
  'Logical Reads Per Sec'                 => [ 1,  1,       0 ],
);

# doc: README.md#sysmetric-labels
my %SYSMETRIC_LABELS = map { $_ => 1 } ( 'Instance name', 'Host name', 'PDB name' );

# doc: README.md#sample-count-cap
my $SYSMETRIC_WINDOW_MINUTES = 10;


# waiting for a new client connection
while ( $client = $server->accept() ) {
  my $pid = fork();
  unless ( defined $pid ) {
    # without the next, the parent would fall into the child branch (undef == 0) and exit
    Xormon::error("Fork failed: $!");
    sleep 5;
    next;
  }

  if ( $pid == 0 ) {

    # get information about a newly connected client
    my $client_address = $client->peerhost();
    my $client_port    = $client->peerport();

    #received data template
    #
    #{
    #  "jwt"  : "<backendToken>",
    #  "task" : "<taskName>"
    #  "data" : {
    #    <configuration_from_hostcfg>
    #  }
    #}

    my $data = Xormon::recvTask($client);
    my $decoded = eval { decode_json($data) };
    unless ( ref($decoded) eq "HASH" ) {
      Xormon::error( "Invalid task message from " . $client->peerhost() . ": " . ( $@ || "not a JSON object" ) );
      exit();
    }
    my $cfg     = $decoded->{data};
    $logger = XormonLogger->new( 'oracledb', $cfg->{hostcfg_id}, $cfg->{hostalias} );
    $logger->info("Connection from $client_address:$client_port\n");
    $logger->info( "Received task: " . $decoded->{task} );
    my $response = '';
    if ( $decoded->{task} eq "fetch" ) {

      $client->send("Task successfuly started");
      $client->shutdown(SHUT_WR);

      my $xormon = Xormon->new( "$client_address", $decoded->{jwt}, 'oracledb', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug} );

      my $cfg = $decoded->{data};

      $xormon->startJob( 'fetch', $cfg->{hostalias}, $$ );

      ############################### AGENT SECTION ###############################

      # target destinations check
      if ( defined $decoded->{'destinations'} ) {
        $xormon->setDestinations( $decoded->{'destinations'} );
      }
      # a die inside the fetch must not skip endJob, otherwise the job stays "running" and blocks a slot
      my $rc = eval {
        $cfg->{microservice_data} = $xormon->getData();
        #print Dumper $cfg;
        # get data from technology
        my $dataToBackend = api2json( $xormon, $cfg );

        #print Dumper $dataToBackend;
        # send data to backend
        $xormon->saveJSON2($dataToBackend);
      };
      if ($@) {
        $logger->error( "Task [fetch] for " . $cfg->{hostalias} . " failed: $@" );
      }

      ############################### END AGENT SECTION ###############################

      # status code
      my $status;
      $rc //= "";
      if ( $rc eq "201" ) {
        $status = "successful";
      }
      elsif ( $rc eq "401" ) {
        $status = "unauthorized";
      }
      else {
        $status = "error";
      }

      $xormon->endJob( 'fetch', $cfg->{hostalias}, $status, $$ );

      $logger->info( "Task [fetch] for " . $cfg->{hostalias} . " is done" );

    }
    elsif ( $decoded->{task} eq "test" ) {
      my $xormon = Xormon->new( "$client_address", $decoded->{jwt}, 'oracledb', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug} );
      my $cfg = $decoded->{data};
      apitest($client, $xormon, $cfg );
      $client->shutdown(SHUT_WR);
      $logger->info( "Task '$decoded->{task}' for " . $cfg->{hostalias} . " is done." );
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


sub api2json {
  my $xormon = shift;
  my $data   = shift;

  my $port        = $data->{port};
  my $username    = $data->{username};
  my $password    = $data->{password};
  my $alias       = $data->{hostalias};
  my $type        = $data->{type};
  my $hostcfg_id  = $data->{hostcfg_id};
  my $driver      = $data->{driver};

  # doc: README.md#microservice-data-init
  my %microservice_data = defined $data->{microservice_data} ? %{ $data->{microservice_data} } : ( timestamp => time() );
  $microservice_data{timestamp} = time() unless defined $microservice_data{timestamp};
  $microservice_data{time_diff} = time() - $microservice_data{timestamp};
  $microservice_data{timestamp} = time();
  if (!defined $microservice_data{counters}){
    $microservice_data{counters} = {};
  }
  #warn Dumper $data;

  # doc: README.md#interval-gate
  my %ms_variables;
  my $ms_variables_loaded = 0;
  my $load_ms_variables   = sub {
    return if $ms_variables_loaded;
    $ms_variables_loaded = 1;
    my $ms_data   = $xormon->getMicroserviceVariables();
    my $variables = $ms_data->{microserviceVariables};
    return unless ref($variables) eq "ARRAY";
    for my $variable ( @{$variables} ) {
      next unless defined $variable->{key};
      $ms_variables{ $variable->{key} } = $variable->{value};
    }
  };

  if ( !defined $driver or $driver eq "" ) {
    $load_ms_variables->();
    $driver = $ms_variables{ORACLE_HOME} if defined $ms_variables{ORACLE_HOME};
  }

  if ( -f "$driver/sqlplus" ) {
    $driver = $driver;
  }
  elsif ( -f "$driver/bin/sqlplus" ) {
    $driver = "$driver/bin";
  }

  unless ( -d $IOSTATS_DIR ) {
    mkdir( "$IOSTATS_DIR", 0755 ) || Xormon::error( "Cannot mkdir $IOSTATS_DIR: $!" . __FILE__ . ":" . __LINE__ ) && exit;
  }
  my %perf;
  my %conf;
  my @architecture;
  my @hs;
  my %weird_perf;
  my @hosts      = normalize_hosts($data);
  my $folder     = $type;
  my $folder_id  = "$hostcfg_id";         # OracleDB::md5_string("OracleDB-$alias");
  #my $menu_group = $data->{type};
  #my $sub_group     = "";

  #print Dumper $data;
  my $menu_group = defined $data->{main_group} && $data->{main_group} ne "" && defined $data->{main_group_id} ? $data->{main_group} : $data->{type};
  my $menu_group_id = defined $data->{main_group_id} ? $data->{main_group_id} : OracleDB::md5_string($menu_group);
  my $sub_group     = defined $data->{sub_group} && $data->{sub_group} ne "" ? $data->{sub_group} : "";
  my $sub_group_id  = defined $data->{sub_group_id} ? $data->{sub_group_id} : OracleDB::md5_string($sub_group);
  my @groups        = ();

  #print  "\n sub_group $sub_group";
  #print  "\n sub_group_id $sub_group_id";

  push( @architecture, create_arc_hash( $menu_group_id, $menu_group, "menugroup", \@groups, $hostcfg_id ) );
  @groups = ($menu_group_id);
  if ( defined $sub_group && $sub_group ne "" && $sub_group_id && $sub_group_id ne "" ) {
    push( @architecture, create_arc_hash( $sub_group_id, $sub_group, "submenugroup", \@groups, $hostcfg_id ) );
    @groups = ($sub_group_id);
  }
  push( @architecture, create_arc_hash( "$folder_id", "$alias", "ODBFOLDER", \@groups, $hostcfg_id ) );


  my $run_conf     = 0;
  my $checkup_file = "$MVC_DIR/iostats/$alias-conf_hourly";
  if ( -e $checkup_file ) {
    my $modtime  = ( stat($checkup_file) )[9];
    my $timediff = time - $modtime;
    if ( $timediff >= 3600 ) {
      $run_conf = 1;
      open my $fh, '>', $checkup_file;
      print $fh "1\n";
      close $fh;
    }
  }
  elsif ( !-e $checkup_file ) {
    $run_conf = 1;
    open my $fh, '>', $checkup_file;
    print $fh "1\n";
    close $fh;
  }
  my $connected = 0;

  my %host_ids;
  my %listener_ids;      # one item per host:port even when several instances share a host
  my %instance_items;    # instance_name as the DB reports it => architecture parents ending in that instance's item_id
  my %instance_ids;      # instance_name as the DB reports it => that instance's item_id
  my $service_clp;       # perflikeconf output from host 0; its gv$ queries already cover every instance
  my $db_capacity;       # database-wide capacity, fanned out to every node after the loop
  my @capacity_items;    # every instance item of this database, in host order
  my $conf_hash;         # the hourly configuration fetch, taken once and shared by every node
  my @db_item_parents;   # tree position for the database-wide items, pinned to the first host
  my $db_item_host;      # and the host string their item ids are derived from
  for my $i ( 0 .. $#hosts ) {
    my $host    = $hosts[$i]{host};
    my $db_name = $hosts[$i]{service};

    $connected = Test::connTest( $host, $data->{port} );

    my $instance_id = OracleDB::md5_string("$data->{hostcfg_id}-$i-$host");
    my $temp_hash   = get_instance_data( $instance_id, $alias, $username, $password, $host, $port, $db_name, $type, $MVC_DIR, $driver );
    my $hash        = $temp_hash->{data};
    my $arc         = prepare_data( $hash, $host, $type, $i, $alias );
    push( @hs, $temp_hash->{status} );
    push( @hs, { "item_id" => $temp_hash->{status}{item_id}, "type" => "connection", "status" => $temp_hash->{status}{status}, "data" => $temp_hash->{status}{data} } );

    my $time = time;

    # doc: README.md#per-sample-rows
    my $samples = scalar keys %{ $arc->{samples} } ? $arc->{samples} : { $time => {} };
    $perf{$instance_id}{$_} = $samples->{$_} for keys %{$samples};

    push( @capacity_items, $instance_id );
    if ( scalar keys %{ $arc->{samples} } ) {
      push( @hs, { "item_id" => $instance_id, "type" => "data", "status" => "ok", "data" => "" } );
    }
    elsif ( $temp_hash->{status}{status} eq "error" ) {
      push( @hs, { "item_id" => $instance_id, "type" => "data", "status" => "unknown", "data" => "Couldn't collect data, bad connection" } );
    }
    else {
      push( @hs, { "item_id" => $instance_id, "type" => "data", "status" => "error", "data" => "Couldn't collect data" } );
    }

    my %cfg_tracker = (
      'Archive mode'       => 'archive_mode',
      'Flashback activate' => 'flashback_activate',
      'Open mode'          => 'open_mode',
      'Logins'             => 'logins',
      'Status'             => 'status',
      'DB name'            => 'db_name',
      'Unique name'        => 'unique_name',
      'Instance name'      => 'instance_name',
      'Version'            => 'version',
      'Host name'          => 'hostname',
      'Startup'            => 'startup',
      'Archive mode'       => 'archive_mode',
      'Flashback activate' => 'flashback_activate',
      'Logins'             => 'logins',
      'Force logging'      => 'force_logging',
      'Instance role'      => 'instance_role',
      'RAM_GB'             => 'memory_total',
      'CPUS'               => 'cpus',
      'CDB'                => 'cdb',
      'Edition'            => 'edition',
      'Platform'           => 'platform',
      'DBID'               => 'dbid',
    );


    my $host_id = OracleDB::md5_string( $arc->{"host name"} );
    my @parents = ();

    #host mapping checker
    #hopefully this is only for internal purposes and no production looks like this, better safe than sorry
    if ( !$host_ids{$host_id} ) {
      $host_ids{$host_id} = 1;
      @parents = ($folder_id);
      push( @architecture, create_arc_hash( $host_id, $arc->{"host name"}, "HOST", \@parents, $hostcfg_id ) );
      @parents = ();
      push( @parents, @groups, $folder_id, $host_id );
    }

    push( @architecture, create_arc_hash( "$instance_id", $arc->{"instance name"}, "INSTANCE", \@parents, $hostcfg_id ) );
    push( @parents, $instance_id );
    $instance_items{ $arc->{"instance name"} } = [@parents];
    $instance_ids{ $arc->{"instance name"} }   = $instance_id;

    # doc: README.md#listener-item
    my $listener_label = "$host:$port";
    my $listener_id    = OracleDB::md5_string("$hostcfg_id-listener-$listener_label");
    if ( !$listener_ids{$listener_id} ) {
      $listener_ids{$listener_id} = 1;
      push( @architecture, create_arc_hash( $listener_id, $listener_label, "listener", \@parents, $hostcfg_id ) );
      push(
        @hs,
        {
          "item_id" => $listener_id,
          "type"    => "connection",
          "status"  => $connected ? "ok" : "error",
          "data"    => $connected ? "" : "No TCP connection to $listener_label",
        }
      );
    }

    my $datafiles;
    if ($i == 0) {
      my $clp = get_conflikeperf_data($alias, $username, $password, $host, $port, $db_name, $type, $MVC_DIR, $driver);
      $service_clp = $clp;
      $datafiles  = work_item_couters($clp, 'datafile', \%microservice_data, $instance_id, $hostcfg_id);
      merge_datafile_latency($datafiles);
      if ($datafiles->{result}) {
        #print Dumper $datafiles;
        for my $id ( keys %{$datafiles->{data}} ) {
          $weird_perf{oracledb}{datafile}{$id}{$microservice_data{timestamp}} = $datafiles->{data}{$id};
        }
        for my $id ( keys %{$datafiles->{counters}} ) {
          $microservice_data{counters}{datafile}{$id} = $datafiles->{counters}{$id};
        }
      }
    }
    # doc: README.md#single-conf-fetch
    if ( $i == 0 ) {
      @db_item_parents = @parents;
      $db_item_host    = $host;
    }

    if ($run_conf) {
      # doc: README.md#single-conf-fetch
      my $first_fetch = 0;
      if ( !$conf_hash ) {
        my $fetched = get_conf_data( $alias, $username, $password, $host, $port, $db_name, $type, $MVC_DIR, $driver );
        if ( ref($fetched) eq "HASH" && scalar keys %{$fetched} ) {
          $conf_hash   = $fetched;
          $first_fetch = 1;
        }
      }

      if ($conf_hash) {
        # doc: README.md#main-info-row
        my $main = main_info_row( $conf_hash, $arc->{"instance name"} );
        my $folder_main = main_info_row( $conf_hash, undef );

        merge_mode_metrics( $main, \%perf, $instance_id );

        for my $k_type ( keys %{$conf_hash} ) {
          # doc: README.md#capacity-metrics
          next if $k_type eq "Capacity";

          # the raw per-datafile list is kept in $conf_hash for build_tablespace_perf below
          my $payload = $k_type eq "Tablespace info" ? aggregate_tablespace_info( $conf_hash->{$k_type} ) : $conf_hash->{$k_type};
          $conf{$instance_id}{$k_type} = encode_json( $payload );
          $conf{$folder_id}{$k_type}   = encode_json( $payload );
        }

        for my $metric ( keys %cfg_tracker ) {
          if ( $metric eq "hostname" and $type ne "Standalone" ) {
            next;
          }
          $conf{$instance_id}{ $cfg_tracker{$metric} } = $main->{$metric};
          $conf{$folder_id}{ $cfg_tracker{$metric} }   = $folder_main->{$metric};
        }
        $conf{$instance_id}{ip_address} = $host;
        if ( $type eq "Standalone" ) {
          $conf{$folder_id}{ip_address} = $host;
        }
      }

      if ($first_fetch) {
        # doc: README.md#single-conf-fetch

        # doc: README.md#asm-diskgroup-metrics, README.md#asm-item-properties
        my $diskgroup_ids = build_asmdiskgroup_perf( $conf_hash, $hostcfg_id, \%microservice_data,
          $microservice_data{timestamp}, [ @groups, $folder_id ],
          \@architecture, \%weird_perf, \@hs, \%conf );

        # doc: README.md#asm-disk-metrics, README.md#asm-disk-parent, README.md#asm-item-properties
        build_asmdisk_perf( $conf_hash, $diskgroup_ids, $hostcfg_id, \%microservice_data,
          $microservice_data{timestamp}, [ @groups, $folder_id ],
          \@architecture, \%weird_perf, \@hs, \%conf );

        # doc: README.md#capacity-metrics
        $db_capacity = build_capacity_metrics($conf_hash);

        # doc: README.md#tablespace-void-context
        build_tablespace_perf( $conf_hash->{"Tablespace info"}, $datafiles,
          $db_item_host, $hostcfg_id, \@db_item_parents, $microservice_data{timestamp},
          \@architecture, \%weird_perf );
      }
    }


    my @pdbs;
    if ( $data->{type} =~ /ultitenant/ ) {

      @pdbs = @{ $hosts[$i]{pdbs} };

      foreach my $pdb (@pdbs) {

        my $pdb_instance_id = OracleDB::md5_string( "$data->{hostcfg_id}-$i-$host" . "_$pdb" );
        my $temp_hash = get_instance_data( $pdb_instance_id, $alias, $username, $password, $host, $port, $pdb, "PDB", $MVC_DIR, $driver, $pdb );
        push( @hs, $temp_hash->{status} );
        my $hash = $temp_hash->{data};

        #print Dumper $hash;
        my $instance = $host . "_" . $pdb;
        $arc = prepare_data( $hash, $instance, "PDB", $i, $alias );

        #print "THIS $pdb_instance_id";
        if ( scalar keys %{ $arc->{samples} } ) {
          push( @hs, { "item_id" => $pdb_instance_id, "type" => "data", "status" => "ok", "data" => "" } );
        }
        else {
          push( @hs, { "item_id" => $pdb_instance_id, "type" => "data", "status" => "error", "data" => "Couldn't collect data" } );
        }

        # doc: README.md#pdb-single-sample
        my $pdb_samples = scalar keys %{ $arc->{samples} } ? $arc->{samples} : { $time => {} };
        $perf{$pdb_instance_id}{$_} = $pdb_samples->{$_} for keys %{$pdb_samples};
        @parents = ();
        push( @parents, @groups, $folder_id, $instance_id );
        push( @architecture, create_arc_hash( "$pdb_instance_id", $arc->{"instance name"}, "INSTANCE", \@parents, $hostcfg_id ) );
        my $clp = get_conflikeperf_data($alias, $username, $password, $host, $port, $pdb, $type, $MVC_DIR, $driver);
        my $datafiles  = work_item_couters($clp, 'datafile', \%microservice_data, $pdb_instance_id, $hostcfg_id);
        merge_datafile_latency($datafiles);
        if ($datafiles->{result}) {
            # doc: README.md#perf-payload-shape
            for my $id ( keys %{$datafiles->{data}} ) {
              $weird_perf{oracledb}{datafile}{$id}{ $microservice_data{timestamp} } = $datafiles->{data}{$id};
            }
            for my $id ( keys %{$datafiles->{counters}} ) {
              $microservice_data{counters}{datafile}{$id} = $datafiles->{counters}{$id};
            }
        }

        # doc: README.md#pdb-scoping
        build_service_perf( $clp, "$hostcfg_id-$pdb", $hostcfg_id, \%microservice_data,
          $microservice_data{timestamp}, {}, [ @parents, $pdb_instance_id ],
          \@architecture, \%weird_perf, \@hs );

        # doc: README.md#pdb-scoping
        merge_event_latency( $clp, \%perf, \%microservice_data, "$hostcfg_id-$pdb", $hostcfg_id, {}, $pdb_instance_id );

        if ($run_conf) {
          my $conf_hash_pdb = get_conf_data( $alias, $username, $password, $host, $port, $pdb, "PDB", $MVC_DIR, $driver );

          # doc: README.md#capacity-metrics
          merge_capacity_metrics( build_capacity_metrics($conf_hash_pdb), \%perf, [$pdb_instance_id] );

          for my $k_type ( keys %{$conf_hash_pdb} ) {
            next if $k_type eq "Capacity";    # doc: README.md#capacity-metrics

            # the raw per-datafile list is kept in $conf_hash_pdb for build_tablespace_perf below
            my $payload = $k_type eq "Tablespace info" ? aggregate_tablespace_info( $conf_hash_pdb->{$k_type} ) : $conf_hash_pdb->{$k_type};
            # doc: README.md#pdb-conf-target
            $conf{$pdb_instance_id}{$k_type} = encode_json( $payload );
          }

          # doc: README.md#tablespace-void-context
          # doc: README.md#tablespace-container-scope
          build_tablespace_perf( $conf_hash_pdb->{"Tablespace info"}, $datafiles,
            "$host-$pdb", $hostcfg_id, \@parents, $microservice_data{timestamp},
            \@architecture, \%weird_perf );

        }

      }
    }
  }

  # doc: README.md#merge-after-host-loop
  merge_capacity_metrics( $db_capacity, \%perf, \@capacity_items );

  # doc: README.md#merge-after-host-loop, README.md#subsystem-scope-ids
  if ($service_clp) {
    build_service_perf( $service_clp, $hostcfg_id, $hostcfg_id, \%microservice_data,
      $microservice_data{timestamp}, \%instance_items, [ @groups, $folder_id ],
      \@architecture, \%weird_perf, \@hs );
    build_waitclass_perf( $service_clp, $hostcfg_id, $hostcfg_id, \%microservice_data,
      $microservice_data{timestamp}, \%instance_items, [ @groups, $folder_id ],
      \@architecture, \%weird_perf );
    merge_session_state( $service_clp, \%perf, \%instance_ids );
    merge_blocking_snapshot( $service_clp, \%conf, \%instance_ids, \%microservice_data );

    # doc: README.md#merge-after-host-loop
    merge_event_latency( $service_clp, \%perf, \%microservice_data, $hostcfg_id, $hostcfg_id, \%instance_ids );
    merge_gc_transfer( $service_clp, \%perf, \%microservice_data, $hostcfg_id, $hostcfg_id, \%instance_ids );
  }

  # doc: README.md#sqlstat-watchlist, README.md#interval-gate
  if ( scalar @hosts ) {
    $load_ms_variables->();
    my $sqlstat_seconds = configured_interval( $ms_variables{ORACLEDB_SQLSTAT_INTERVAL}, 300 );

    if ( interval_elapsed( "$alias-sqlstat", $sqlstat_seconds ) ) {
      my $sqlstat = get_sqlstat_data( $username, $password, $hosts[0]{host}, $port, $hosts[0]{service}, $driver );
      build_sqlstat_perf( $sqlstat, $hostcfg_id, \%microservice_data, $microservice_data{timestamp},
        [ @groups, $folder_id ], \@architecture, \%weird_perf, \%conf, $folder_id );
    }
  }

  # doc: README.md#dataguard-gating
  my $dg_first = ref( $data->{dataguard} ) eq "ARRAY" ? $data->{dataguard}[0] : undef;
  my $dg_host = ref($dg_first) eq "HASH" ? $dg_first->{host} : ( defined $dg_first && !ref($dg_first) ? $dg_first : undef );
  if ( defined $dg_host && $dg_host ne "" ) {
    $load_ms_variables->();
    my $dg_seconds = configured_interval( $ms_variables{ORACLEDB_DATAGUARD_INTERVAL}, 300 );

    # doc: README.md#dataguard-interval
    if ( interval_elapsed( "$alias-dataguard", $dg_seconds ) ) {
      my $dg = get_dataguard_data( $username, $password, $hosts[0]{host}, $port, $hosts[0]{service}, $driver );
      build_dataguard_perf( $dg, $hostcfg_id, \%microservice_data, $microservice_data{timestamp},
        [ @groups, $folder_id ], \@architecture, \%weird_perf, \@hs,
        ( $run_conf ? \%conf : undef ), $folder_id );
    }
  }

  if ( $connected == 1 ) {
    $xormon->isConnected(1);
  }
  else {
    $xormon->isConnected( 0, "TCP connection to " . $data->{host} . ":" . $data->{port} . " has failed!" );
    $xormon->hasData(-1);
    return ();
  }

  #  print "hs";
  #print Dumper \@hs;
  #  print "perf";
  #print Dumper \%perf;
  #  print "architecture";
  #print Dumper \@architecture;
  warn "Dumper \%conf";
  warn Dumper \%conf;
  warn "Dumper \%perf";
  warn Dumper \%perf;
  if ( scalar keys %perf > 0 ) {
    $xormon->hasData(1);
  }
  else {
    $xormon->hasData( 0, "Unable to get data" );
  }

  # doc: README.md#architecture-before-status
  #print Dumper \@architecture;
  my $arc_resp = $xormon->saveArchitecture( \@architecture );
  $logger->info("Save Architecture for host  to DB. RC : $arc_resp\n");
  my $rc = $xormon->saveStatus( \@hs );
  #$logger->info("Save Health Status for host  to DB. RC : $rc\n");
  my $configuration_rc = $xormon->saveConfJSON( \%conf, 1 );
  $logger->info("Save Configuration for host  to DB. RC : $configuration_rc\n");


  $weird_perf{oracledb}{instance} = \%perf;
  $xormon->saveData(\%microservice_data);

  return \%weird_perf;
}

# doc: README.md#legacy-hostcfg-shape
sub normalize_hosts {
  my ( $data ) = @_;

  my $hosts = $data->{hosts};
  return () unless ref($hosts) eq "ARRAY";

  my $services   = ref( $data->{services} ) eq "ARRAY" ? $data->{services} : [];
  my $type       = defined $data->{type} ? $data->{type} : "";
  my $instance   = defined $data->{instance} ? $data->{instance} : "";
  my $rac_shared = "";
  if ( ref( $services->[0] ) eq "ARRAY" && defined $services->[0][0] ) {
    $rac_shared = $services->[0][0];
  }
  elsif ( defined $services->[0] && !ref( $services->[0] ) ) {
    $rac_shared = $services->[0];
  }

  my @normalized;
  for my $i ( 0 .. $#{$hosts} ) {
    my $entry = $hosts->[$i];

    if ( ref($entry) eq "HASH" ) {
      $entry->{pdbs} = [] unless ref( $entry->{pdbs} ) eq "ARRAY";
      push( @normalized, $entry );
      next;
    }

    # a bare host string from here on
    my $row = ref( $services->[$i] ) eq "ARRAY" ? $services->[$i] : [];
    my ( $service, @pdbs );
    if ( $type =~ /RAC/i ) {
      $service = $rac_shared ne "" ? $rac_shared : $instance;
    }
    elsif ( $type =~ /ultitenant/ ) {
      $service = $instance;
      @pdbs    = @{$row};
    }
    else {
      $service = scalar @{$row} ? $row->[0] : $instance;
      @pdbs    = scalar @{$row} ? @{$row}[ 1 .. $#{$row} ] : ();
    }
    $service = "" unless defined $service;

    Xormon::error("hostcfg $data->{hostcfg_id} carries the old host format; host '$entry' resolved to service '$service'");
    push( @normalized, { host => $entry, service => $service, pdbs => \@pdbs } );
  }

  return @normalized;
}

sub create_arc_hash {
  my $item_id    = shift;
  my $label      = shift;
  my $subsystem  = shift;
  my $parents    = shift;
  my $hostcfg_id = shift;
  my $hw_type    = "ORACLEDB";
  my @parents    = @{$parents};

  my %arch = (
    "item_id"    => $item_id,
    "label"      => $label,
    "hw_type"    => $hw_type,
    "subsystem"  => $subsystem,
    "parents"    => \@parents,
    "hostcfg_id" => $hostcfg_id
  );

  return \%arch;
}

sub apitest {
  my $client = shift;
  my $xormon = shift;
  my $data   = shift;

  my $port       = $data->{port};
  my $username   = $data->{username};
  my $password   = $data->{password};
  my $alias      = $data->{hostalias};
  my $type       = $data->{type};
  my $hostcfg_id = $data->{hostcfg_id};
  my $driver     = $data->{driver};
  my $MVC_DIR    = $FindBin::Bin;

  my %perf;
  my %conf;
  my @architecture;
  my $ok_check = 1;

  my $test = Test->new($client);
  my @rows;

  if ( !defined $driver or $driver eq "" ) {
    my $ms_data   = $xormon->getMicroserviceVariables();
    my $variables = $ms_data->{microserviceVariables};

    if ( ref($variables) eq "ARRAY" and scalar( @{$variables} ) > 0 ) {
      foreach my $variable ( @{$variables} ) {
        if ( $variable->{key} eq "ORACLE_HOME" ) {
          $driver = $variable->{value};
        }
      }
    }
  }

  #DRIVER CHECK
  if ( defined $driver and $driver ne "" ) {
    if ( -f "$driver/sqlplus" ) {
      $driver = $driver;
    }
    elsif ( -f "$driver/bin/sqlplus" ) {
      $driver = "$driver/bin";
    }
    unless ( -f "$driver/sqlplus" ) {
      my @rows;
      push( @rows, "ORACLE_HOME is not set correctly or sqlplus is not installed in the following path. \n$driver" );
      $test->addSection( "Driver test", 0, \@rows );
      return $test->stop();
    }
    my @rows;
    push( @rows, "ORACLE_HOME is set correctly" );
    $test->addSection( "Driver test", 1, \@rows );
  }
  else {
    my @rows;
    push( @rows, "ORACLE_HOME is empty or not set" );
    $test->addSection( "Driver test", 0, \@rows );
    return $test->stop();
  }

  my @hosts = normalize_hosts($data);
  my @connected;

  for my $i ( 0 .. $#hosts ) {
    my $host      = $hosts[$i]{host};
    my $db_name   = $hosts[$i]{service};
    # only the status is read here; the connection test does not look at the metrics
    my $temp_hash = get_instance_data( "filler", $alias, $username, $password, $host, $port, $db_name, $type, $MVC_DIR, $driver );
    my $status    = $temp_hash->{status}{status};
    my $err       = "";
    if ( $temp_hash->{status}{status} eq "error" ) {
      $err = $temp_hash->{status}{data};
      if ($ok_check) {
        $ok_check = 0;
      }
    }
    else {
      push( @connected, $hosts[$i] );
    }
    push( @rows, "Connection test status for host $host with name $db_name is: $status \n$err \n" );

    my @pdbs;
    if ( $data->{type} =~ /ultitenant/ ) {
      @pdbs = @{ $hosts[$i]{pdbs} };
      foreach my $pdb (@pdbs) {
        $temp_hash = get_instance_data( "filler", $alias, $username, $password, $host, $port, $pdb, "PDB", $MVC_DIR, $driver, $pdb );
        my $status = $temp_hash->{status}->{status};
        my $err    = "";
        if ( $temp_hash->{status}{status} eq "error" ) {
          $err = $temp_hash->{status}{data};
          if ($ok_check) {
            $ok_check = 0;
          }
        }

        push( @rows, "Connection test status for host $host with name $pdb is: $status \n$err\n" );
      }
    }
  }
  $test->addSection( "Data test", $ok_check, \@rows );

  # doc: README.md#privileges-test
  my ( @required_rows, @optional_rows );
  my ( $required_ok, $optional_ok ) = ( 1, 1 );
  for my $entry (@connected) {
    my $host      = $entry->{host};
    my $db_name   = $entry->{service};
    my $connect_s = "$username/$password" . "@" . '"(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=' . $host . ')(PORT=' . $port . '))(CONNECT_DATA=(SERVICE_NAME=' . $db_name . ')))"';

    my ( $checks, $err ) = check_object_access( $connect_s, $driver );
    unless ( @{$checks} ) {
      push( @required_rows, "Host $host with name $db_name: privileges not checked: $err" );
      $required_ok = 0;
      next;
    }

    for my $group ( [ 'required', \@required_rows, \$required_ok ], [ 'optional', \@optional_rows, \$optional_ok ] ) {
      my ( $kind, $out, $ok ) = @{$group};
      my @mine = grep { $_->{kind} eq $kind } @{$checks};
      my @bad  = grep { defined $_->{error} } @mine;
      push( @{$out}, "Host $host with name $db_name: " . ( @mine - @bad ) . "/" . scalar(@mine) . " objects accessible" );
      push( @{$out}, map {"  $_->{object}: $_->{error}"} @bad );
      ${$ok} = 0 if @bad;
    }
  }
  if (@connected) {
    $test->addSection( "Privileges test", $required_ok, \@required_rows );
    $test->addSection( "Optional privileges test", $optional_ok, \@optional_rows, \1 );
  }

  return $test->stop();
}

# doc: README.md#privileges-test
sub check_object_access {
  my ( $connect_s, $driver ) = @_;

  # doc: README.md#sqlplus-stdin
  my $result = qx {$driver/sqlplus -S -L $connect_s \@$MVC_DIR/oracledb-sql/privileges.sql < /dev/null};

  return parse_object_access($result);
}

# doc: README.md#privileges-test
sub parse_object_access {
  my ($result) = @_;

  $result = "" unless defined $result;
  my @checks;
  my @parts = split( /^##CHECK (\S+) (\S+)[ \t]*\r?$/m, $result );
  shift(@parts);
  while ( my ( $kind, $object, $output ) = splice( @parts, 0, 3 ) ) {
    my ($error) = defined $output ? $output =~ /((?:ORA|SP2)-\d+[^\n]*)/ : ();
    push( @checks, { kind => $kind, object => $object, error => $error } );
  }
  return ( \@checks ) if @checks;

  my ($err) = $result =~ /((?:ORA|SP2)-\d+[^\n]*)/;
  $err = "sqlplus returned no output" unless defined $err;
  return ( \@checks, $err );
}

# doc: README.md#clean-sample
sub clean_sample {
  my $sample = shift;

  return {} unless ref($sample) eq "HASH";

  my $metrics = OracleDB::get_metrics_dictionary();
  my %out;

  for my $metric ( keys %{$sample} ) {
    next unless defined $metrics->{$metric};
    $out{ $metrics->{$metric} } = $sample->{$metric};
  }

  return \%out;
}

# doc: README.md#prepare-data-samples
sub prepare_sample {
  my ( $sample, $type ) = @_;

  return 0 unless ref($sample) eq "HASH";

  $sample->{'CPU Usage Per Sec'} = defined $sample->{'CPU Usage Per Sec'} ? $sample->{'CPU Usage Per Sec'} / 100 : 0;
  $sample->{'CPU Usage Per Txn'} = defined $sample->{'CPU Usage Per Txn'} ? $sample->{'CPU Usage Per Txn'} / 100 : 0;
  $sample->{'IO Megabytes per Second'} = defined $sample->{'I/O Megabytes per Second'} ? $sample->{'I/O Megabytes per Second'} * ( 1024**2 ) : 0;

  # doc: README.md#sysmetric-scale
  scale_sysmetrics($sample);

  if ( $type eq "PDB" ) {
    $sample->{"IO Megabytes per Second"} = ( sprintf( "%e", $sample->{"Physical Read Bytes Per Sec"} ) + sprintf( "%e", $sample->{"Physical Write Bytes Per Sec"} ) );
    $sample->{"IO Requests per Second"}  = ( sprintf( "%e", $sample->{"Physical Reads Per Sec"} ) + sprintf( "%e", $sample->{"Physical Writes Per Sec"} ) );
  }

  return 1;
}

# doc: README.md#sysmetric-scale, README.md#int4-rounding
sub scale_sysmetrics {
  my $data = shift;

  return 0 unless ref($data) eq "HASH";

  my $scaled = 0;
  for my $metric ( keys %SYSMETRIC_SCALE ) {
    my $value = $data->{$metric};
    next unless defined $value && $value ne "";

    my ( $mul, $div, $decimals ) = @{ $SYSMETRIC_SCALE{$metric} };
    $data->{$metric} = round( $value * $mul / $div, $decimals );
    $scaled++;
  }

  return $scaled;
}

# doc: README.md#prepare-data-samples
sub prepare_data {
  my ( $data, $instance, $type, $host_index, $alias ) = @_;

  my $entry   = ref($data) eq "HASH"  ? $data->{$instance} : undef;
  my $labels  = ref($entry) eq "HASH" && ref( $entry->{labels} )  eq "HASH" ? $entry->{labels}  : {};
  my $samples = ref($entry) eq "HASH" && ref( $entry->{samples} ) eq "HASH" ? $entry->{samples} : {};

  my %arc;
  $arc{'instance name'} = defined $labels->{'Instance name'} ? $labels->{'Instance name'} : $instance;
  $arc{'host name'}     = defined $labels->{'Host name'}     ? $labels->{'Host name'}     : "not-found";
  $arc{'host'}          = $instance;
  $arc{'type'}          = $type;

  # A PDB is labelled by its container name, not the instance's
  if ( $type eq "PDB" ) {
    $arc{'instance name'} = defined $labels->{'PDB name'} ? $labels->{'PDB name'} : $instance;
  }

  my @stamps = sort { $b <=> $a } keys %{$samples};

  # doc: README.md#pdb-single-sample
  @stamps = @stamps ? ( $stamps[0] ) : () if $type eq "PDB";

  my %out;
  for my $stamp (@stamps) {
    my $sample = $samples->{$stamp};
    next unless ref($sample) eq "HASH";

    prepare_sample( $sample, $type );
    my $cleaned = clean_sample($sample);

    if ( $type eq "PDB" ) {
      $cleaned = work_counters( $type, $instance, $cleaned, $instance, $type, $instance, $alias );
    }

    $out{$stamp} = $cleaned;
  }

  $arc{samples} = \%out;

  return \%arc;
}

sub get_instance_data {
  my $id       = shift;
  my $alias    = shift;
  my $username = shift;
  my $password = shift;
  my $ip       = shift;
  my $port     = shift;
  my $db_name  = shift;
  my $type     = shift;
  my $MVC_DIR  = shift;
  my $driver   = shift;
  my $pdb      = shift;

  $pdb = defined $pdb ? $pdb : "";

  my $connect_s = "$username/$password" . "@" . '"(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=' . $ip . ')(PORT=' . $port . '))(CONNECT_DATA=(SERVICE_NAME=' . $db_name . ')))"';

  # doc: README.md#one-l-file
  my $file = $type eq "PDB" ? "PDB_L.sql" : "instance_L.sql";

  my $hash_ref = sysmetric_history( $id, $db_name, "DB", $connect_s, $file, $type, $ip, $driver, $pdb );

  return $hash_ref;
}

sub get_conf_data {
  my $alias    = shift;
  my $username = shift;
  my $password = shift;
  my $ip       = shift;
  my $port     = shift;
  my $db_name  = shift;
  my $type     = shift;
  my $MVC_DIR  = shift;
  my $driver   = shift;
  my $pdb      = shift;

  $pdb = defined $pdb ? $pdb : "";

  my $connect_s = "$username/$password" . "@" . '"(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=' . $ip . ')(PORT=' . $port . '))(CONNECT_DATA=(SERVICE_NAME=' . $db_name . ')))"';

  my $file_type = $type;
  if ( $type =~ /ultitenant/ ) {
    $file_type = "CDB";
  }

  my @metrics = ( "$file_type" . "\.sql" );
  my $hash_ref = tablespaces( $connect_s, \@metrics, $driver, "Standalone" );

  return $hash_ref;
}

# doc: README.md#interval-gate
sub interval_elapsed {
  my ( $name, $seconds ) = @_;

  my $stamp = "$IOSTATS_DIR/$name";
  if ( -e $stamp ) {
    my $modtime = ( stat($stamp) )[9];
    return 0 if defined $modtime && ( time - $modtime ) < $seconds;
  }

  if ( open my $fh, '>', $stamp ) {
    print $fh "1\n";
    close $fh;
  }

  return 1;
}

# doc: README.md#counter-elapsed
sub sample_elapsed {
  my ( $counters, $type, $timestamp ) = @_;

  my $previous = $counters->{sampled}{$type};
  $counters->{sampled}{$type} = $timestamp;

  return defined $previous && $timestamp > $previous ? $timestamp - $previous : undef;
}

# doc: README.md#interval-gate
sub configured_interval {
  my ( $configured, $default ) = @_;

  return $default unless defined $configured && $configured =~ /^\s*\d+\s*$/;
  my $seconds = $configured + 0;

  return 60 if $seconds < 60;
  return $seconds;
}

sub get_sqlstat_data {
  my ( $username, $password, $ip, $port, $db_name, $driver ) = @_;

  my $connect_s = "$username/$password" . "@" . '"(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=' . $ip . ')(PORT=' . $port . '))(CONNECT_DATA=(SERVICE_NAME=' . $db_name . ')))"';

  my @metrics = ("sqlstat\.sql");

  return tablespaces( $connect_s, \@metrics, $driver, "Standalone" );
}

sub get_dataguard_data {
  my ( $username, $password, $ip, $port, $db_name, $driver ) = @_;

  my $connect_s = "$username/$password" . "@" . '"(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=' . $ip . ')(PORT=' . $port . '))(CONNECT_DATA=(SERVICE_NAME=' . $db_name . ')))"';

  my @metrics = ("dataguard\.sql");

  return tablespaces( $connect_s, \@metrics, $driver, "Standalone" );
}

sub get_conflikeperf_data {
  my $alias    = shift;
  my $username = shift;
  my $password = shift;
  my $ip       = shift;
  my $port     = shift;
  my $db_name  = shift;
  my $type     = shift;
  my $MVC_DIR  = shift;
  my $driver   = shift;
  my $pdb      = shift;

  $pdb = defined $pdb ? $pdb : "";

  my $connect_s = "$username/$password" . "@" . '"(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=' . $ip . ')(PORT=' . $port . '))(CONNECT_DATA=(SERVICE_NAME=' . $db_name . ')))"';

  # doc: README.md#perflikeconf-variants
  my $file_type = "perflikeconf";
  if ( $type =~ /Multitenant/ ) {
    $file_type .= "_pdb";
  }
  my @metrics = ( "$file_type" . "\.sql" );

  my $hash_ref = tablespaces( $connect_s, \@metrics, $driver, "Standalone" );
  #print Dumper $hash_ref;
  return $hash_ref;
}

sub tablespaces {
  my $connect_s = shift;
  my $met       = shift;
  my $driver    = shift;
  my $type      = shift;
  my $inst      = shift;
  my %hash;
  my @metrics = @{$met};
  my $odb_ic  = $driver;
  my $MVC_DIR = $FindBin::Bin;
  my $sql_dir = "$MVC_DIR/oracledb-sql";
  # doc: README.md#first-column-fcnames
  my %fcNames = (
    "PSU, patches info"          => "Date",
    "Tablespace info"            => "Tablespace",
    "PDB info"                   => "PDB",
    "Online Redo Logs"           => "Group",
    "Upgrade, Downgrade info"    => "ID",
    "SGA info"                   => "Instance",
    "IO Read Write per datafile" => "Datafile",
    "Installed DB components"    => "Component",
    "Interconnect info"          => "Instance",
  );
  for my $i ( 0 .. $#metrics ) {
    my $result;

    # doc: README.md#sqlplus-stdin
    $result = qx {$odb_ic/sqlplus -S -L $connect_s \@$sql_dir\/$metrics[$i] < /dev/null; echo \"ret:\$?\"};

    if ( $result =~ /ret:1/ ) {
      $result =~ s/ret:1//g;

      return 0;
    }
    else {
      $result =~ s/ret:0//g;
    }

    my @ssa = split( "##", $result );

    if ($metrics[$i] =~ /perflikeconf/) {
      #warn $result;
    }else {
      #warn $result;
      #warn Dumper \@ssa;
    }
    for my $ts_number ( 0 .. $#ssa ) {
      my $name;

      # doc: README.md#empty-section-skip
      next unless defined $ssa[$ts_number] && $ssa[$ts_number] =~ /\S/;
      my @ada = split( /"\n|\n"|\n\n/, $ssa[$ts_number] );

      # doc: README.md#feedback-trailing-junk
      while ( scalar @ada ) {
        my $last = $ada[$#ada];
        last if defined $last && $last =~ /\S/ && index( $last, "rows selected." ) == -1;
        pop(@ada);
      }
      # doc: README.md#empty-section-skip
      next unless scalar @ada;
      my @header;
      my $start_index = 2;
      if ( $ada[0] eq "" ) {
        next unless defined $ada[2];
        $name        = $ada[1];
        $start_index = 3;
        @header      = split( /\|/, $ada[2] );
      }
      else {
        next unless defined $ada[1];
        $name = $ada[0];
        @header = split( /\|/, $ada[1] );
      }
      $name =~ s/\n//g;

      #print Dumper \@header;

      for my $i ( $start_index .. $#ada ) {
        next if ( !defined $ada[$i] or $ada[$i] eq "\n" or $ada[$i] eq "" );
        my %helper;
        my @rowdata = split( /\|/, $ada[$i] );
        my $id = defined $rowdata[0] ? $rowdata[0] : "";
        $id =~ s/\"//g;
        $id =~ s/^\s+|\s+$//g;

        if ( $name eq "PSU, patches info" ) {
          if ( !defined $id or $id =~ /</ ) {
            next;
          }
        }
        for my $j ( 1 .. $#header ) {
          my $current_metric = $header[$j];
          my $current_value = defined $rowdata[$j] ? $rowdata[$j] : "";
          $current_metric =~ s/\"//g;
          $current_value =~ s/\"//g;

          # doc: README.md#numwidth-trim
          $current_metric =~ s/^\s+|\s+$//g;
          $current_value  =~ s/^\s+|\s+$//g;

          $helper{$current_metric} = $current_value;
        }
        my $new_name = $fcNames{$name} ? $fcNames{$name} : "m_name";
        $helper{$new_name} = $id;
        push( @{ $hash{$name} }, \%helper );
      }
    }
  }

  return \%hash;
}

sub sysmetric_history {
  my $id        = shift;
  my $db_name   = shift;
  my $save_type = shift;
  my $connect_s = shift;
  my $file      = shift;
  my $type      = shift;
  my $instname  = shift;
  my $driver    = shift;
  my $pdb       = shift;

  my $result = "";
  my %whole_info;
  my $MVC_DIR = $FindBin::Bin;
  my $sql_dir = "$MVC_DIR/oracledb-sql";
  my $odb_ic  = $driver;
  # doc: README.md#sqlplus-stdin
  $result = qx {$odb_ic/sqlplus -S -L $connect_s \@$sql_dir\/$file < /dev/null; echo \"ret:\$?\"};

  #warn $result;
  if ( $result =~ /ret:1/ ) {
    $result =~ s/ret:1//g;
    my @arr = split( /\n/, $result );

    #print Dumper \@arr;
    my $err = "";
    foreach my $part (@arr) {
      if ( $part eq "" ) {
        last;
      }
      if ( $part ne "ERROR:" ) {
        $err .= " $part";
      }
    }

    $whole_info{status}{"item_id"} = $id;
    $whole_info{status}{"status"}  = "error";
    $whole_info{status}{"data"}    = "$err";

    #warn $result;
    return \%whole_info;
  }
  else {
    $result =~ s/ret:0//g;

    $whole_info{status}{"item_id"} = $id;
    $whole_info{status}{"status"}  = "ok";

  }

  #print $?;
  #warn $result;

  # doc: README.md#l-row-format
  $whole_info{data} = work_result( $save_type, $result, $type, $instname, $db_name, $pdb );

  return \%whole_info;
}

# doc: README.md#l-row-format
sub work_result {
  my ( $save_type, $result, $type, $instname, $db_name, $pdb, $now ) = @_;

  $now = time unless defined $now;

  my $perf_name = $type eq "PDB" ? $instname . "_" . $pdb : $instname;

  my %labels;
  my %samples;
  my $rows = 0;

  for my $line ( split( /\n/, defined $result ? $result : "" ) ) {
    if ( index( $line, 'ORA-' ) >= 0 ) {
      $logger->error("error $line DB: $save_type, $type, $instname");
      next;
    }

    # doc: README.md#age-field-validation
    my @f = split( /;/, $line, -1 );
    next unless scalar @f == 3;

    my ( $age, $metric, $value ) = @f;

    # doc: README.md#age-field-validation
    next unless $age =~ /^\d+$/;

    $metric =~ s/^\s+|\s+$//g;
    next if $metric eq "";

    if ( $SYSMETRIC_LABELS{$metric} ) {
      $value =~ s/^\s+|\s+$//g;
      $labels{$metric} = $value;
      next;
    }

    # doc: README.md#age-field-validation
    $value =~ s/,/./g;
    $value = "0" . $value if $value =~ /^\./;

    # doc: README.md#minute-snapping
    my $stamp = int( ( $now - $age ) / 60 ) * 60;

    $samples{$stamp}{$metric} = $value;
    $rows++;
  }

  # doc: README.md#sample-count-cap
  my $cap = $SYSMETRIC_WINDOW_MINUTES + 2;
  if ( scalar keys %samples > $cap ) {
    $logger->error( "work_result: $instname returned " . scalar( keys %samples )
        . " distinct sample times, expected at most $cap -- check the window in the _L.sql" );
  }

  return { $perf_name => { labels => \%labels, samples => \%samples } };
}

sub round {
  my $value    = shift;
  my $decimals = shift;

  return $value = sprintf( "%." . "$decimals" . "f", $value );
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
  my ( $sec, $min, $hour, $mday, $mon, $year ) = ( localtime( $time - 120 ) );
  my $utctime = gmtime2utc( $sec, $min, $hour, $mday, $mon, $year );
  $utctime = substr( $utctime, 0, -4 );
  $utctime =~ s/-//g;
  $utctime =~ s/://g;
  $utctime =~ s/T/_/g;

  return $utctime;
}

sub write_json {
  my $path        = shift;
  my $hash_ref    = shift;
  my $path_suffix = "$path-tmp" . $$;
  my $json        = JSON->new->utf8;

  my ( $fh, $file_name ) = tempfile( UNLINK => 1 );    #use tempfile instead of the $path_suffix (HD)

  if ( ref($hash_ref) ne "HASH" && ref($hash_ref) ne "ARRAY" ) {
    $logger->error( "Hash ref or array ref expected (path:$path), got: \"$hash_ref\" (Ref:" . ref($hash_ref) . ") in \n" );
    return 0;
  }

  #  if ($ENV{JSON_PRETTY}) {
  $json->pretty( [1] );

  #  }

  #open( my $FILE, '>', $path_suffix ) || error( "Couldn't open file $path_suffix $! " . __FILE__ . ":" . __LINE__ ) && return 0;
  #print $FILE $json->encode( $hash_ref );
  #close $FILE;
  #rename($path_suffix, $path);

  print $fh $json->encode($hash_ref);
  close($fh);

  copy( $file_name, $path );

  return 1;
}

sub work_item_couters {
  my $data       = shift;
  my $type       = shift;
  my $counters   = shift;
  my $host       = shift;
  my $hostcfg_id = shift;
  my $elapsed    = shift;    # doc: README.md#counter-elapsed

  if (!defined $data->{$type}) {
    return {
      data     => {},
      counters => {},
      metadata => {},
      result   => 0,
    };
  }
  my @current_perf_data = @{$data->{$type}};

  # doc: README.md#type-metrics-table, README.md#counters-vs-gauges
  my %type_metrics = (
    'datafile' => {
      'read' => 'counter',
      'write' => 'counter',
      'readtim' => 'counter',
      'writetim' => 'counter',
      'm_name' => 'metadata',
      'file_id' => 'metadata',
      'id' => 'metadata',
    },
    'service' => {
      ( map { $_ => 'counter' } @SERVICE_COUNTERS ),
      ( map { $_ => 'gauge' } @SERVICE_GAUGES ),
      'm_name'        => 'metadata',
      'service_name'  => 'metadata',
      'instance_name' => 'metadata',
      'id'            => 'metadata',
    },
    'sqlstat' => {
      ( map { $_ => 'counter' } @SQLSTAT_COUNTERS ),
      'm_name'      => 'metadata',
      'sql_id'      => 'metadata',
      'sample_rows' => 'metadata',
      'id'          => 'metadata',
    },
    'asmdiskgroup' => {
      ( map { $_ => 'gauge' } @ASMDISKGROUP_GAUGES ),
      'm_name' => 'metadata',
      'name'   => 'metadata',
      'state'  => 'metadata',
      'type'   => 'metadata',
      'id'     => 'metadata',
    },
    'asmdisk' => {
      ( map { $_ => 'counter' } @ASMDISK_COUNTERS ),
      ( map { $_ => 'gauge' } @ASMDISK_GAUGES ),
      'm_name'        => 'metadata',
      'name'          => 'metadata',
      'diskgroup'     => 'metadata',
      'path'          => 'metadata',
      'paths'         => 'metadata',
      'failgroup'     => 'metadata',
      'mode_status'   => 'metadata',
      'state'         => 'metadata',
      'header_status' => 'metadata',
      'redundancy'    => 'metadata',
      'id'            => 'metadata',
    },
    'waitclass' => {
      ( map { $_ => 'counter' } @WAITCLASS_COUNTERS ),
      'm_name'        => 'metadata',
      'wait_class'    => 'metadata',
      'instance_name' => 'metadata',
      'id'            => 'metadata',
    },

    # doc: README.md#borrowed-delta-types
    'waitevent' => {
      ( map { $_ => 'counter' } @WAITEVENT_COUNTERS ),
      'm_name'        => 'metadata',
      'event'         => 'metadata',
      'instance_name' => 'metadata',
      'id'            => 'metadata',
    },
    'gctransfer' => {
      ( map { $_ => 'counter' } @GCTRANSFER_COUNTERS ),
      'm_name'        => 'metadata',
      'instance_name' => 'metadata',
      'id'            => 'metadata',
    },
    'dataguard' => {
      ( map { $_ => 'gauge' } @DATAGUARD_GAUGES ),
      'm_name'         => 'metadata',
      'db_unique_name' => 'metadata',
      'dest_id'        => 'metadata',
      'status'         => 'metadata',
      'gap_status'     => 'metadata',
      'recovery_mode'  => 'metadata',
      'error'          => 'metadata',
      'archived_seq'   => 'metadata',
      'applied_seq'    => 'metadata',
      'id'             => 'metadata',
    },
  );

  my %metadata;
  my %current_data;
  for my $element (@current_perf_data) {
    my $id = Xormon::create_hash_key_long("$host-$hostcfg_id-$type-".$element->{m_name});
    #print "$host-$hostcfg_id-$type-".$element->{m_name}.":::::$id\n";
    $current_data{$id} = $element;
    $metadata{$id}{id} = $id;
  }
  #warn ":::::::::::::::::".localtime(time);
  #warn Dumper $counters->{counters}{datafile}{"51134601fcb9dc4260f581c23a0fcc36"};
  #warn Dumper $current_data{"51134601fcb9dc4260f581c23a0fcc36"};
  #warn ":::::::::::::::::";
  if (!defined $counters->{counters}{$type}) {
    $counters->{counters}{$type} = { %current_data };
  }
  for my $id ( keys %current_data ) {
    if (!defined $counters->{counters}{$type}{$id}) {
      $counters->{counters}{$type}{$id} = $current_data{$id};
    }
  }

  my %perf_data;

  # doc: README.md#counter-elapsed
  $elapsed = $counters->{time_diff} unless defined $elapsed;

  for my $id ( keys %current_data ) {
    my %previous_data = %{$counters->{counters}{$type}{$id}};
    for my $metric (keys %previous_data) {
      my $metric_type = $type_metrics{$type}{$metric} // '';
      if ($metric_type eq "counter" && $elapsed > 0 && $current_data{$id}{$metric} >= $previous_data{$metric}) {
          $perf_data{$id}{$metric} = (sprintf( "%e", $current_data{$id}{$metric}) - sprintf( "%e", $previous_data{$metric})) / $elapsed;
      } elsif ($metric_type eq "gauge") {
          $perf_data{$id}{$metric} = $current_data{$id}{$metric};
      } elsif ($metric_type eq "metadata") {
        $metadata{$id}{$metric} = $current_data{$id}{$metric};
      }
    }

  }

  return {
    data => \%perf_data,
    counters => \%current_data,
    metadata => \%metadata,
    result => 1,
  };
}


sub work_counters {
  my $type      = shift;
  my $instance  = shift;
  my $perf_data = shift;
  my $pdb       = shift;
  my %perf_data = defined $perf_data ? %{$perf_data} : undef;
  my $sh_type   = shift;
  my $sh_host   = shift;
  my $alias     = shift;
  my $MVC_DIR   = $FindBin::Bin;
  my $file_serv;
  my $denom         = 1;
  # doc: README.md#pdb-not-a-counter
  my %not_a_counter = (
    'GC CR Block Received Per Second'       => "",
    'GC Current Block Received Per Second'  => "",
    'Global Cache Average CR Get Time'      => "",
    'Cell Physical IO Interconnect Bytes'   => "",
    'Global Cache Average Current Get Time' => "",
    'Current Open Cursors Count'            => "",
    'Current Logons Count'                  => "",
    'free'                                  => "",
    'SoftParseRatio'                        => "",
    'BufferCacheHitRatio'                   => "",
    'used'                                  => "",
    'CurrentOpenCursorsCount'               => "",
    'PhysicalWritesPerSec'                  => "",
    'NetworkTrafficVolumePerSec'            => "",
    'CurrentLogonsCount'                    => "",
    'MemorySortsRatio'                      => ""
  );

  $file_serv = "$IOSTATS_DIR/$instance-$type-$alias-lastData.json";

  my $type_ns = $type;
  $type_ns =~ s/ /_/g;

  my ( $p_can_read, $p_ref );
  if ( -f $file_serv ) {
    ( $p_can_read, $p_ref ) = read_json($file_serv);

    #backup_file( $file );
  }
  else {
    write_json( $file_serv, \%perf_data );
    return {};
  }
  if ($p_can_read) {
    my %p_data = %{$p_ref};

    #print "\n$alias - $instance\n";
    #print Dumper \%p_data;
    #print "$alias - $instance\n";
    #print Dumper \%perf_data;
    for my $metric ( keys %p_data ) {
      if ( $perf_data{$metric} ) {
        if ( exists $not_a_counter{$metric} ) {
          $p_data{$metric} = $perf_data{$metric};
        }
        else {
          $p_data{$metric} = ( sprintf( "%e", $perf_data{$metric} ) - sprintf( "%e", $p_data{$metric} ) ) / $denom;    #$perf_data{$metric};
        }
      }
    }
    unlink "$file_serv";
    write_json( $file_serv, \%perf_data );

    return \%p_data;
  }
}

sub read_json {
  my $file = shift;
  my $json = JSON->new->utf8;
  my $string;
  my $output;

  {
    local $/ = undef;
    open( my $FILE, '<', $file ) or $logger->error("Couldn't open file $file $!") && return ( 0, undef );
    $string = <$FILE>;
    close $FILE;
  }

  if ($string) {
    eval {
      $output = $json->decode($string);
      1;
    } or do {
      $logger->error("Couldn't parse json file $file $@ ") && return ( 0, undef );
    };
  }

  return ( 1, $output );
}

sub aggregate_tablespace_info {
  my $ts_info_list = shift;

  return $ts_info_list unless ref($ts_info_list) eq "ARRAY";

  my ( %totals, @order );
  foreach my $ts_info ( @{$ts_info_list} ) {
    my $ts_name = $ts_info->{"name"} // $ts_info->{"Tablespace"} // next;

    # doc: README.md#parser-residue-rows
    next unless $ts_name =~ /\S/;

    if ( !$totals{$ts_name} ) {
      $totals{$ts_name} = {
        "name"           => $ts_name,
        "Tablespace"     => $ts_name,
        size             => 0,
        allocated_size   => 0,
        max_size         => 0,
      };
      push( @order, $ts_name );
    }

    for my $metric (qw(size allocated_size max_size)) {
      $totals{$ts_name}{$metric} += $ts_info->{$metric} // 0;
    }
  }

  for my $ts_name (@order) {
    my $ts = $totals{$ts_name};
    $ts->{used_percentage} = $ts->{max_size} > 0 ? sprintf( "%.1f", $ts->{allocated_size} / $ts->{max_size} * 100 ) : 0;
  }

  return [ map { $totals{$_} } sort @order ];
}

sub build_tablespace_perf {
  my ( $ts_info_list, $datafiles, $scope, $hostcfg_id, $parents, $timestamp, $architecture, $weird_perf ) = @_;

  my ( %tablespace_data, %datafile_data, %file_to_ts, %file_to_info, %tablespace_ids );

  if ($ts_info_list) {
    foreach my $ts_info ( @{$ts_info_list} ) {
      my $ts_name = $ts_info->{"Tablespace"} // $ts_info->{"name"};
      next unless defined $ts_name && $ts_name =~ /\S/;    # doc: README.md#parser-residue-rows
      # doc: README.md#tablespace-container-scope
      $tablespace_ids{$ts_name}              = Xormon::create_hash_key_long("$scope-$hostcfg_id-tablespace-$ts_name");
      $file_to_ts{ $ts_info->{"file_name"} } = $ts_name;

      $tablespace_data{$ts_name}{size}           += $ts_info->{size}           // 0;
      $tablespace_data{$ts_name}{allocated_size} += $ts_info->{allocated_size} // 0;
      $tablespace_data{$ts_name}{max_size}       += $ts_info->{max_size}       // 0;

      $file_to_info{ $ts_info->{"file_name"} } = {
        size              => $ts_info->{size}           // 0,
        capacity_used     => $ts_info->{allocated_size} // 0,
        capacity_total    => $ts_info->{max_size}       // 0,
        capacity_free     => $ts_info->{max_size} - $ts_info->{allocated_size},
        capacity_percent  => $ts_info->{max_size} ? int( $ts_info->{allocated_size} / $ts_info->{max_size} * 100 ) : 0,
      };
    }

    # one architecture item per tablespace, not per datafile row
    for my $ts_name ( sort keys %tablespace_ids ) {
      push( @{$architecture}, create_arc_hash( $tablespace_ids{$ts_name}, $ts_name, "tablespace", $parents, $hostcfg_id ) );
    }
  }

  # doc: README.md#tablespace-missing-datafiles
  if ( ref($datafiles) eq "HASH" && $datafiles->{result} ) {
    for my $id ( keys %{ $datafiles->{data} } ) {
      my $perf      = $datafiles->{data}{$id};
      my $file_name = $datafiles->{counters}{$id}{m_name};
      my $ts_name   = $file_to_ts{$file_name};
      my $finfo     = $file_to_info{$file_name} // {};

      $datafile_data{$id} = { %{$perf}, %{$finfo} };

      next unless defined $ts_name;
      $tablespace_data{$ts_name}{read}  += $perf->{read}  // 0;
      $tablespace_data{$ts_name}{write} += $perf->{write} // 0;

      my $r = $perf->{read}  // 0;
      my $w = $perf->{write} // 0;
      $tablespace_data{$ts_name}{_lat_r_sum} += ( $perf->{latency_read}  // 0 ) * ( $r || 1 );
      $tablespace_data{$ts_name}{_lat_r_cnt} += $r || 1;
      $tablespace_data{$ts_name}{_lat_w_sum} += ( $perf->{latency_write} // 0 ) * ( $w || 1 );
      $tablespace_data{$ts_name}{_lat_w_cnt} += $w || 1;

      my $datafile_parents = [ @{$parents}, $tablespace_ids{$ts_name} ];
      push( @{$architecture}, create_arc_hash( $id, $file_name, "datafile", $datafile_parents, $hostcfg_id ) );
      $weird_perf->{oracledb}{datafile}{$id}{$timestamp} = $datafile_data{$id};
    }

    for my $ts_name ( keys %tablespace_data ) {
      my $ts = $tablespace_data{$ts_name};
      $ts->{latency_read}  = $ts->{_lat_r_cnt} ? $ts->{_lat_r_sum} / $ts->{_lat_r_cnt} : 0;
      $ts->{latency_write} = $ts->{_lat_w_cnt} ? $ts->{_lat_w_sum} / $ts->{_lat_w_cnt} : 0;
      $ts->{capacity_used} = $ts->{allocated_size};
      $ts->{capacity_total} = $ts->{max_size};
      $ts->{capacity_free} = $ts->{max_size} - $ts->{allocated_size};
      $ts->{capacity_percent} = $ts->{max_size} ? int( $ts->{allocated_size} / $ts->{max_size} * 100 ) : 0;
      delete $ts->{$_} for qw(_lat_r_sum _lat_r_cnt _lat_w_sum _lat_w_cnt name);
      my $total_io = ( $ts->{read} // 0 ) + ( $ts->{write} // 0 );
      $ts->{rw_ratio} = $total_io > 0 ? int( $ts->{read} / $total_io * 100 ) : 0;
      $ts->{io_rate} = $total_io;
      $weird_perf->{oracledb}{tablespace}{ $tablespace_ids{$ts_name} }{$timestamp} = $ts;
    }
  }

  return ( \%tablespace_data, \%datafile_data );
}

# doc: README.md#service-row-merge
sub merge_service_rows {
  my $clp = shift;

  return [] unless ref($clp) eq "HASH";

  my ( %merged, @order );

  for my $section ( 'Service stats', 'Service sessions' ) {
    next unless ref( $clp->{$section} ) eq "ARRAY";

    for my $row ( @{ $clp->{$section} } ) {
      my $m_name = defined $row->{m_name} ? $row->{m_name} : "";
      next unless index( $m_name, '@' ) > 0;
      next unless grep { defined $row->{$_} } ( @SERVICE_COUNTERS, @SERVICE_GAUGES );

      if ( !$merged{$m_name} ) {
        $merged{$m_name} = { m_name => $m_name };
        push( @order, $m_name );
      }
      for my $key ( keys %{$row} ) {
        next if $key eq "m_name";
        $merged{$m_name}{$key} = $row->{$key};
      }
    }
  }

  for my $m_name (@order) {
    # doc: README.md#counters-vs-gauges
    for my $metric ( @SERVICE_COUNTERS, @SERVICE_GAUGES ) {
      $merged{$m_name}{$metric} = 0 unless defined $merged{$m_name}{$metric};
    }

    # the sessions section carries only the identity and the counts
    if ( !defined $merged{$m_name}{service_name} or $merged{$m_name}{service_name} eq "" ) {
      my @parts = split( /\@/, $m_name );
      $merged{$m_name}{instance_name} = pop(@parts);
      $merged{$m_name}{service_name}  = join( '@', @parts );
    }
  }

  return [ map { $merged{$_} } @order ];
}

# doc: README.md#sys-users-label
sub service_label {
  my $service_name  = shift;
  my $instance_name = shift;

  my $label = defined $service_name ? $service_name : "";
  $label = '(no service / local)' if $label eq 'SYS$USERS';

  return defined $instance_name && $instance_name ne "" ? "$label\@$instance_name" : $label;
}

# doc: README.md#keyed-row-normalisation
sub normalize_keyed_rows {
  my ( $section, $metrics, $name_field, $scope_field ) = @_;

  my @rows;
  return \@rows unless ref($section) eq "ARRAY";

  for my $row ( @{$section} ) {
    my $m_name = defined $row->{m_name} ? $row->{m_name} : "";
    next unless index( $m_name, '@' ) > 0;
    next unless grep { defined $row->{$_} } @{$metrics};

    for my $metric ( @{$metrics} ) {
      $row->{$metric} = 0 unless defined $row->{$metric} && $row->{$metric} ne "";
    }
    if ( !defined $row->{$name_field} or $row->{$name_field} eq "" ) {
      my @parts = split( /\@/, $m_name );
      $row->{$scope_field} = pop(@parts);
      $row->{$name_field}  = join( '@', @parts );
    }
    push( @rows, $row );
  }

  return \@rows;
}

# doc: README.md#session-metrics, README.md#merge-after-host-loop
sub merge_session_state {
  my ( $clp, $perf, $instance_ids ) = @_;

  return 0 unless ref($clp) eq "HASH";
  return 0 unless ref( $clp->{'Session state'} ) eq "ARRAY";

  my $merged = 0;
  for my $row ( @{ $clp->{'Session state'} } ) {
    # doc: README.md#csv-section-parsing
    my $name = defined $row->{m_name} ? $row->{m_name} : "";
    next unless $name ne "" && defined $instance_ids->{$name};
    next unless grep { defined $row->{$_} } @SESSION_GAUGES;

    my $sample = newest_sample( $perf, $instance_ids->{$name} );
    next unless $sample;

    for my $metric (@SESSION_GAUGES) {
      $sample->{$metric} =
        defined $row->{$metric} && $row->{$metric} ne "" ? $row->{$metric} : 0;
    }
    $merged++;
  }

  return $merged;
}

# doc: README.md#merge-event-latency, README.md#event-metric-map
sub merge_event_latency {
  my ( $clp, $perf, $counters, $scope, $hostcfg_id, $instance_ids, $item_id ) = @_;

  return 0 unless ref($clp) eq "HASH";

  my $rows = normalize_keyed_rows( $clp->{'Wait events'}, \@WAITEVENT_COUNTERS, 'event', 'instance_name' );
  return 0 unless scalar @{$rows};

  my $events = work_item_couters( { waitevent => $rows }, 'waitevent', $counters, $scope, $hostcfg_id );
  return 0 unless $events->{result};

  for my $id ( keys %{ $events->{counters} } ) {
    $counters->{counters}{waitevent}{$id} = $events->{counters}{$id};
  }

  my $merged = 0;
  for my $id ( keys %{ $events->{data} } ) {
    my $row    = $events->{counters}{$id};
    my $sample = $events->{data}{$id};

    # doc: README.md#event-metric-map
    my $event = defined $row->{event} ? $row->{event} : "";
    my $metric = $EVENT_METRIC{$event};
    next unless defined $metric;

    my $target =
        defined $item_id                 ? $item_id
      : defined $row->{instance_name}    ? $instance_ids->{ $row->{instance_name} }
      :                                    undef;
    next unless defined $target;
    my $target_sample = newest_sample( $perf, $target );
    next unless $target_sample;

    $target_sample->{$metric} = avg_ms_per_event( $sample->{wait_time}, $sample->{waits} );
    $merged++;
  }

  return $merged;
}

# doc: README.md#gc-transfer-metrics
sub merge_gc_transfer {
  my ( $clp, $perf, $counters, $scope, $hostcfg_id, $instance_ids ) = @_;

  return 0 unless ref($clp) eq "HASH";
  return 0 unless ref( $clp->{'GC block transfer'} ) eq "ARRAY";

  # doc: README.md#gc-transfer-metrics, README.md#counters-vs-gauges
  my @rows;
  for my $row ( @{ $clp->{'GC block transfer'} } ) {
    my $name = defined $row->{m_name} ? $row->{m_name} : "";
    next unless $name ne "" && defined $instance_ids->{$name};
    next unless grep { defined $row->{$_} } @GCTRANSFER_COUNTERS;

    $row->{instance_name} = $name unless defined $row->{instance_name} && $row->{instance_name} ne "";
    for my $metric (@GCTRANSFER_COUNTERS) {
      $row->{$metric} = 0 unless defined $row->{$metric} && $row->{$metric} ne "";
    }
    push( @rows, $row );
  }
  return 0 unless scalar @rows;

  my $transfer = work_item_couters( { gctransfer => \@rows }, 'gctransfer', $counters, $scope, $hostcfg_id );
  return 0 unless $transfer->{result};

  for my $id ( keys %{ $transfer->{counters} } ) {
    $counters->{counters}{gctransfer}{$id} = $transfer->{counters}{$id};
  }

  my $merged = 0;
  for my $id ( keys %{ $transfer->{data} } ) {
    my $row    = $transfer->{counters}{$id};
    my $sample = $transfer->{data}{$id};

    my $target = defined $row->{instance_name} ? $instance_ids->{ $row->{instance_name} } : undef;
    next unless defined $target;
    my $target_sample = newest_sample( $perf, $target );
    next unless $target_sample;

    $target_sample->{'GCAvgCRBlockreceivems'}  = avg_ms_per_event( $sample->{cr_time},  $sample->{cr_blocks} );
    $target_sample->{'GCAvgCURBlockreceivems'} = avg_ms_per_event( $sample->{cur_time}, $sample->{cur_blocks} );
    $merged++;
  }

  return $merged;
}

# doc: README.md#newest-sample
sub newest_sample {
  my ( $perf, $item_id ) = @_;

  return undef unless ref($perf) eq "HASH";
  return undef unless defined $item_id && ref( $perf->{$item_id} ) eq "HASH";

  my ($newest) = sort { $b <=> $a } keys %{ $perf->{$item_id} };
  return undef unless defined $newest;
  return ref( $perf->{$item_id}{$newest} ) eq "HASH" ? $perf->{$item_id}{$newest} : undef;
}

# doc: README.md#mode-metrics
sub merge_mode_metrics {
  my ( $main, $perf, $instance_id ) = @_;

  return 0 unless ref($main) eq "HASH";
  return 0 unless ref( $perf->{$instance_id} ) eq "HASH";

  my %values;

  my $archive = defined $main->{'Archive mode'} ? uc( $main->{'Archive mode'} ) : "";
  $archive =~ s/^\s+//;
  $archive =~ s/\s+$//;
  if ( $archive eq 'ARCHIVELOG' ) {
    $values{archivelog} = 1;
  }
  elsif ( $archive eq 'NOARCHIVELOG' or $archive eq 'MANUAL' ) {
    $values{archivelog} = 0;
  }

  my $open = defined $main->{'Open mode'} ? uc( $main->{'Open mode'} ) : "";
  $open =~ s/^\s+//;
  $open =~ s/\s+$//;
  if ( $open eq 'READ WRITE' ) {
    $values{open_read_write} = 1;
  }
  elsif ( $open eq 'MOUNTED' or $open eq 'READ ONLY' or $open eq 'READ ONLY WITH APPLY' or $open eq 'MIGRATE' ) {
    $values{open_read_write} = 0;
  }

  return 0 unless scalar keys %values;

  my $sample = newest_sample( $perf, $instance_id );
  return 0 unless $sample;

  for my $metric ( keys %values ) {
    $sample->{$metric} = $values{$metric};
  }

  return 1;
}

# doc: README.md#sqlstat-statement-text
sub sqlstat_fulltext {
  my $rows = shift;

  my %text;
  return \%text unless ref($rows) eq "ARRAY";

  for my $row ( @{$rows} ) {
    my $sql_id = defined $row->{sql_id} && $row->{sql_id} ne "" ? $row->{sql_id} : $row->{m_name};
    next unless defined $sql_id && $sql_id ne "";
    next unless defined $row->{sql_text};

    my $text = $row->{sql_text};
    $text =~ s/\s+/ /g;
    $text =~ s/^\s+|\s+$//g;

    $text{$sql_id} = $text if $text ne "";
  }

  return \%text;
}

# doc: README.md#sqlstat-statement-text
sub clip_text {
  my ( $text, $max ) = @_;

  return $text unless defined $text && length($text) > $max;

  return substr( $text, 0, $max - 3 ) . "...";
}

# doc: README.md#sqlstat-statement-text
sub sqlstat_snippet {
  my $text = shift;

  return undef unless defined $text && $text =~ /\S/;

  my $flat = $text;
  $flat =~ s/\s+/ /g;
  $flat =~ s/^\s+|\s+$//g;
  return $flat if length($flat) <= $SQLSTAT_SNIPPET_MAX;

  # a join with all of its qualifiers, so a part never stops between `left` and `join`
  my $join = qr/(?:cross\s+|natural\s+|inner\s+|(?:left|right|full)\s+|outer\s+)*join\b/i;

  # what ends the clause a part is quoting, so it stops where the next one starts
  my $tail = qr/$join|\bwhere\b|\bgroup\s+by\b|\bhaving\b|\bconnect\s+by\b|\bstart\s+with\b|\border\s+by\b|\bunion\b|\bminus\b|\bintersect\b|\bwhen\s+(?:not\s+)?matched\b|$/i;

  my @parts;

  # an insert or a merge has no projection: its target and column list are what identify it
  if ( my ( $verb, $target, $columns ) = $flat =~ /^\s*((?:insert|merge)\b.*?\binto)\s+([^\s(]+)\s*(\([^)]*\))?/is ) {
    push( @parts, clip_text( join( " ", $verb, $target, defined $columns ? $columns : () ), $SQLSTAT_SNIPPET_PART ) );
  }

  # anywhere else the head is the verb and enough of the projection to tell two statements apart
  else {
    my ($head) = $flat =~ /^(.*?)\s+\bfrom\b/is;
    push( @parts, clip_text( defined $head ? $head : $flat, $SQLSTAT_SNIPPET_HEAD ) );
  }

  # the from clause, so the clipped projection is still followed by the tables it reads
  if ( $flat =~ /\b(from\s+.*?)(?=$tail)/is ) {
    push( @parts, clip_text( $1, $SQLSTAT_SNIPPET_PART ) );
  }

  # every join with its on condition
  while ( $flat =~ /\b($join\s+.*?)(?=$tail)/gis ) {
    push( @parts, clip_text( $1, $SQLSTAT_SNIPPET_PART ) );
  }

  # the predicate, which is what usually distinguishes two statements over the same tables
  if ( $flat =~ /\b(where\s+.*?)(?=\bgroup\s+by\b|\bhaving\b|\bconnect\s+by\b|\border\s+by\b|\bunion\b|\bminus\b|\bintersect\b|\bwhen\s+(?:not\s+)?matched\b|\bon\s*\(|$)/is ) {
    push( @parts, clip_text( $1, $SQLSTAT_SNIPPET_PART ) );
  }

  # a merge reads and matches where a select has a from and a where, so those are its predicate
  if ( $flat =~ /^\s*merge\b/i ) {

    # only a table source: a subquery one is already quoted by the from clause above
    if ( $flat =~ /\b(using\s+(?!\()\S+(?:\s+\w+)?)/is ) {
      push( @parts, clip_text( $1, $SQLSTAT_SNIPPET_PART ) );
    }

    if ( $flat =~ /\b(on\s*\(.*?)(?=\bwhen\s+(?:not\s+)?matched\b|$)/is ) {
      push( @parts, clip_text( $1, $SQLSTAT_SNIPPET_PART ) );
    }
  }

  my $snippet = join( " ... ", map { my $p = $_; $p =~ s/\s+$//; $p } @parts );
  $snippet =~ s/\.\.\. \.\.\. /... /g;

  return clip_text( $snippet, $SQLSTAT_SNIPPET_MAX );
}

# doc: README.md#sqlstat-statement-text
sub sqlstat_text {
  my ( $row, $fulltext, $snippet ) = @_;

  my $text = $fulltext->{ $row->{sql_id} };
  $text = $snippet->{ $row->{m_name} } unless defined $text && $text ne "";

  return defined $text && $text ne "" ? $text : undef;
}

# doc: README.md#sqlstat-varying-row-set
sub sample_set_changed {
  my ( $previous, $current ) = @_;

  # A first sighting is not a change: work_item_couters() seeds it with itself, so every counter
  # is already zero and there is nothing to distrust.
  return 0 unless defined $previous && $previous ne "";
  return 0 unless defined $current  && $current ne "";

  return $previous + 0 != $current + 0 ? 1 : 0;
}

# doc: README.md#top-sql-table
sub build_top_sql_table {
  my ( $rows, $fulltext, $snippet, $last_active, $conf, $conf_id ) = @_;

  return 0 unless ref($conf) eq "HASH" && defined $conf_id && $conf_id ne "";

  # the heaviest by total time, which is a different question from the watchlist's per-execution one
  my @top = sort { $b->{elapsed_time} <=> $a->{elapsed_time} } @{$rows};
  splice( @top, $TOP_SQL_ROWS ) if scalar @top > $TOP_SQL_ROWS;

  my @table;
  for my $row (@top) {
    my $text = sqlstat_text( $row, $fulltext, $snippet );

    push(
      @table, {
        sql_id           => $row->{sql_id},
        executions       => $row->{executions},
        elapsed_seconds  => $row->{elapsed_time},
        cpu_seconds      => $row->{cpu_time},
        elapsed_per_exec => $row->{executions} > 0
        ? sprintf( '%.4f', $row->{elapsed_time} / $row->{executions} )
        : 0,
        buffer_gets    => $row->{buffer_gets},
        disk_reads     => $row->{disk_reads},
        rows_processed => $row->{rows_processed},
        last_active    => $last_active->{ $row->{m_name} },
        sql_snippet    => sqlstat_snippet($text),
      }
    );
  }

  $conf->{$conf_id}{'Top SQL'} = encode_json( \@table );

  return scalar @table;
}

# doc: README.md#sqlstat-watchlist
sub build_sqlstat_perf {
  my ( $clp, $hostcfg_id, $counters, $timestamp, $parents, $architecture, $weird_perf, $conf, $conf_id ) = @_;

  return 0 unless ref($clp) eq "HASH";
  return 0 unless ref( $clp->{'SQL stats'} ) eq "ARRAY";

  # doc: README.md#sqlstat-statement-text
  my $fulltext = sqlstat_fulltext( $clp->{'SQL text'} );

  # doc: README.md#sqlstat-watchlist
  my ( @rows, %snippet, %last_active );
  for my $row ( @{ $clp->{'SQL stats'} } ) {
    next unless defined $row->{m_name} && $row->{m_name} ne "";
    next unless grep { defined $row->{$_} } @SQLSTAT_COUNTERS;

    $snippet{ $row->{m_name} }     = delete $row->{sql_snippet} if defined $row->{sql_snippet};
    $last_active{ $row->{m_name} } = delete $row->{last_active} if defined $row->{last_active};
    for my $metric (@SQLSTAT_COUNTERS) {
      $row->{$metric} = 0 unless defined $row->{$metric} && $row->{$metric} ne "";
    }
    $row->{sql_id} = $row->{m_name} unless defined $row->{sql_id} && $row->{sql_id} ne "";
    push( @rows, $row );
  }

  return 0 unless scalar @rows;

  # doc: README.md#top-sql-table
  build_top_sql_table( \@rows, $fulltext, \%snippet, \%last_active, $conf, $conf_id );

  # doc: README.md#sqlstat-varying-row-set
  # Captured before work_item_couters(), which seeds unseen ids with the current row and would
  # otherwise make a first sighting indistinguishable from an unchanged one.
  my %previous_rows;
  for my $id ( keys %{ $counters->{counters}{sqlstat} || {} } ) {
    $previous_rows{$id} = $counters->{counters}{sqlstat}{$id}{sample_rows};
  }

  # doc: README.md#counter-elapsed
  my $elapsed = sample_elapsed( $counters, 'sqlstat', $timestamp );

  my $candidates = work_item_couters( { sqlstat => \@rows }, 'sqlstat', $counters, $hostcfg_id, $hostcfg_id, $elapsed );
  return 0 unless $candidates->{result};

  # doc: README.md#sqlstat-varying-row-set
  my %unstable;
  for my $id ( keys %{ $candidates->{data} } ) {
    $unstable{$id} = 1 if sample_set_changed( $previous_rows{$id}, $candidates->{counters}{$id}{sample_rows} );
  }

  # score every candidate, then decide membership
  my %score;
  for my $id ( keys %{ $candidates->{data} } ) {
    next if $unstable{$id};
    my $sample = $candidates->{data}{$id};
    $score{$id} = avg_ms_per_event( $sample->{elapsed_time}, $sample->{executions} );
  }

  my $watch = $counters->{sqlwatch};
  $watch = {} unless ref($watch) eq "HASH";

  # retire anything that has not been a candidate for a while
  for my $id ( keys %{$watch} ) {
    my $last_seen = $watch->{$id}{last_seen};
    delete $watch->{$id}
      if !defined $last_seen || ( $timestamp - $last_seen ) > $SQLSTAT_RETIRE_SECONDS;
  }

  # keep the ones still showing up, refreshing their score
  for my $id ( keys %score ) {
    next unless exists $watch->{$id};
    $watch->{$id}{last_seen} = $timestamp;
    $watch->{$id}{score}     = $score{$id};
  }

  # then fill or contest the remaining slots, strongest candidate first
  for my $id ( sort { $score{$b} <=> $score{$a} } keys %score ) {
    next if exists $watch->{$id};
    next unless $score{$id} > 0;

    if ( scalar keys %{$watch} < $SQLSTAT_WATCH_MAX ) {
      $watch->{$id} = { score => $score{$id}, last_seen => $timestamp };
      next;
    }

    # displace the weakest member, but only if this candidate actually beats it
    my ($weakest) = sort { $watch->{$a}{score} <=> $watch->{$b}{score} } keys %{$watch};
    last unless defined $weakest && $score{$id} > $watch->{$weakest}{score};
    delete $watch->{$weakest};
    $watch->{$id} = { score => $score{$id}, last_seen => $timestamp };
  }

  $counters->{sqlwatch} = $watch;

  # doc: README.md#sqlstat-watchlist
  my %keep = ( %{ $candidates->{counters} }, map { $_ => 1 } keys %{$watch} );
  for my $id ( keys %{ $counters->{counters}{sqlstat} || {} } ) {
    delete $counters->{counters}{sqlstat}{$id} unless exists $keep{$id};
  }
  for my $id ( keys %{ $candidates->{counters} } ) {
    $counters->{counters}{sqlstat}{$id} = $candidates->{counters}{$id};
  }

  my $emitted = 0;
  for my $id ( keys %{$watch} ) {
    next unless $candidates->{data}{$id};
    my $row    = $candidates->{counters}{$id};
    my $sample = $candidates->{data}{$id};

    $sample->{avg_elapsed_ms} = avg_ms_per_event( $sample->{elapsed_time}, $sample->{executions} );
    $sample->{avg_cpu_ms}     = avg_ms_per_event( $sample->{cpu_time},     $sample->{executions} );

    # the same two averages in seconds, for the statements a millisecond axis cannot read
    $sample->{avg_elapsed_s} = $sample->{avg_elapsed_ms} / 1000;
    $sample->{avg_cpu_s}     = $sample->{avg_cpu_ms} / 1000;

    # doc: README.md#sqlstat-watchlist
    #push( @{$architecture}, create_arc_hash( $id, $snippet{ $row->{m_name} }, "sqlstat", $parents, $hostcfg_id ) );
    push( @{$architecture}, create_arc_hash( $id, $row->{sql_id}, "sqlstat", $parents, $hostcfg_id ) );

    # doc: README.md#sqlstat-varying-row-set
    # The item still exists, and still gets its statement text below; only this one sample is
    # meaningless, so the series gets a gap rather than a fabricated point.
    if ( !$unstable{$id} ) {
      $weird_perf->{oracledb}{sqlstat}{$id}{$timestamp} = $sample;
      $emitted++;
    }

    # doc: README.md#sqlstat-statement-text
    my $text = sqlstat_text( $row, $fulltext, \%snippet );
    $conf->{$id}{sql_table} = encode_json(
      [ { sql_id => $row->{sql_id}, sql_snippet => sqlstat_snippet($text), sql_text => $text } ] )
      if $conf && defined $text;
    $conf->{$id}{sql_snip} = sqlstat_snippet($text);
  }

  return $emitted;
}

# doc: README.md#asm-item-properties
sub store_item_props {
  my ( $conf, $item_id, $row, $props ) = @_;

  return 0 unless ref($conf) eq "HASH";
  return 0 unless defined $item_id && $item_id ne "";
  return 0 unless ref($row) eq "HASH" && ref($props) eq "ARRAY";

  my $stored = 0;
  for my $prop ( @{$props} ) {
    next unless defined $row->{$prop} && $row->{$prop} ne "";
    $conf->{$item_id}{$prop} = $row->{$prop};
    $stored++;
  }

  return $stored;
}

# doc: README.md#asm-per-instance-path
sub store_asmdisk_paths {
  my ( $conf, $item_id, $row ) = @_;

  return 0 unless ref($conf) eq "HASH";
  return 0 unless defined $item_id && $item_id ne "";
  return 0 unless ref($row) eq "HASH";
  return 0 unless defined $row->{paths} && $row->{paths} ne "";

  my $stored = 0;
  for my $pair ( split( /;/, $row->{paths} ) ) {
    # instance=path, and a path may legitimately contain no '=' -- split on the first only
    my ( $instance, $path ) = split( /=/, $pair, 2 );
    next unless defined $instance && defined $path;

    $instance =~ s/^\s+|\s+$//g;
    $path     =~ s/^\s+|\s+$//g;
    next if $instance eq "" || $path eq "";

    $conf->{$item_id}{ $ASMDISK_PATH_PREFIX . $instance } = $path;
    $stored++;
  }

  return $stored;
}

# doc: README.md#asm-diskgroup-status
sub asmdiskgroup_status {
  my $row = shift;

  my $state       = defined $row->{state} && $row->{state} ne '' ? uc( $row->{state} ) : "UNKNOWN";
  my $offline     = defined $row->{offline_disks} && $row->{offline_disks} ne '' ? $row->{offline_disks} + 0 : 0;
  my $usable_file = defined $row->{usable_file} && $row->{usable_file} ne '' ? $row->{usable_file} + 0 : 0;

  # doc: README.md#asm-diskgroup-status
  if ( $state ne "MOUNTED" && $state ne "CONNECTED" ) {
    return ( "error", "Diskgroup state is $state" );
  }
  if ( $offline > 0 ) {
    return ( "error", "$offline disk(s) offline in this diskgroup" );
  }
  if ( $usable_file < 0 ) {
    return ( "warning", "Not enough free space left to restore redundancy after a disk failure (usable file space is negative)" );
  }

  return ( "ok", "" );
}

# doc: README.md#asm-diskgroup-metrics
sub build_asmdiskgroup_perf {
  my ( $conf_hash, $hostcfg_id, $counters, $timestamp, $parents, $architecture, $weird_perf, $hs, $conf ) = @_;

  return 0 unless ref($conf_hash) eq "HASH";
  return 0 unless ref( $conf_hash->{'ASM diskgroups'} ) eq "ARRAY";

  my @rows;
  for my $row ( @{ $conf_hash->{'ASM diskgroups'} } ) {
    # doc: README.md#csv-section-parsing
    next unless defined $row->{m_name} && $row->{m_name} ne "";
    next unless defined $row->{state} && $row->{state} ne "";
    for my $metric (@ASMDISKGROUP_GAUGES) {
      $row->{$metric} = 0 unless defined $row->{$metric} && $row->{$metric} ne "";
    }
    $row->{name} = $row->{m_name} unless defined $row->{name} && $row->{name} ne "";
    push( @rows, $row );
  }

  return 0 unless scalar @rows;

  my $groups = work_item_couters( { asmdiskgroup => \@rows }, 'asmdiskgroup', $counters, $hostcfg_id, $hostcfg_id );
  return undef unless $groups->{result};

  for my $id ( keys %{ $groups->{counters} } ) {
    $counters->{counters}{asmdiskgroup}{$id} = $groups->{counters}{$id};
  }

  # doc: README.md#asm-disk-parent
  my %diskgroup_ids;

  for my $id ( keys %{ $groups->{data} } ) {
    my $row = $groups->{counters}{$id};
    $diskgroup_ids{ $row->{m_name} } = $id;

    push( @{$architecture}, create_arc_hash( $id, $row->{m_name}, "asmdiskgroup", $parents, $hostcfg_id ) );
    $weird_perf->{oracledb}{asmdiskgroup}{$id}{$timestamp} = $groups->{data}{$id};

    # doc: README.md#asm-item-properties
    store_item_props( $conf, $id, $row, \@ASMDISKGROUP_PROPS );

    next unless $hs;
    my ( $status, $detail ) = asmdiskgroup_status($row);
    push( @{$hs}, { "item_id" => $id, "type" => "health", "status" => $status, "data" => $detail } );
  }

  return \%diskgroup_ids;
}

# doc: README.md#asm-disk-status
sub asmdisk_status {
  my $row = shift;

  my $mode  = defined $row->{mode_status} && $row->{mode_status} ne '' ? uc( $row->{mode_status} ) : "UNKNOWN";
  my $state = defined $row->{state}       && $row->{state} ne ''       ? uc( $row->{state} )       : "UNKNOWN";
  my $rerr  = defined $row->{read_errs}   && $row->{read_errs} ne ''   ? $row->{read_errs} + 0     : 0;
  my $werr  = defined $row->{write_errs}  && $row->{write_errs} ne ''  ? $row->{write_errs} + 0    : 0;

  # doc: README.md#asm-disk-status
  if ( $mode eq "OFFLINE" ) {
    return ( "error", "Disk is OFFLINE" );
  }
  if ( $state eq "HUNG" || $state eq "FORCING" || $state eq "DROPPED" ) {
    return ( "error", "Disk state is $state" );
  }
  if ( $mode ne "ONLINE" ) {
    return ( "warning", "Disk mode status is $mode" );
  }
  if ( $state eq "DROPPING" || $state eq "ADDING" ) {
    return ( "warning", "Disk state is $state, a rebalance is in progress" );
  }
  if ( $rerr > 0 || $werr > 0 ) {
    return ( "warning", "$rerr read and $werr write error(s) reported for this disk" );
  }

  return ( "ok", "" );
}

# doc: README.md#asm-disk-metrics
sub merge_asmdisk_latency {
  my ($disks) = @_;

  return 0 unless ref($disks) eq "HASH" && $disks->{result};

  my $merged = 0;
  for my $id ( keys %{ $disks->{data} } ) {
    my $sample = $disks->{data}{$id};
    next unless ref($sample) eq "HASH";

    # doc: README.md#avg-ms-per-event
    $sample->{latency_read}  = avg_ms_per_event( delete $sample->{read_time},  $sample->{read} );
    $sample->{latency_write} = avg_ms_per_event( delete $sample->{write_time}, $sample->{write} );

    my $read  = $sample->{read}  // 0;
    my $write = $sample->{write} // 0;
    my $io    = $read + $write;
    $sample->{io_rate}   = $io;
    $sample->{rw_ratio}  = $io > 0 ? round( $read / $io * 100, 0 ) : 0;
    $sample->{data_rate} = ( $sample->{bytes_read} // 0 ) + ( $sample->{bytes_written} // 0 );

    $merged++;
  }

  return $merged;
}

# doc: README.md#asm-disk-metrics
sub build_asmdisk_perf {
  my ( $conf_hash, $diskgroup_ids, $hostcfg_id, $counters, $timestamp, $parents,
    $architecture, $weird_perf, $hs, $conf ) = @_;

  return 0 unless ref($conf_hash) eq "HASH";
  return 0 unless ref( $conf_hash->{'ASM disks'} ) eq "ARRAY";
  return 0 unless ref($diskgroup_ids) eq "HASH";

  my @rows;
  for my $row ( @{ $conf_hash->{'ASM disks'} } ) {
    # doc: README.md#csv-section-parsing
    next unless defined $row->{m_name} && $row->{m_name} ne "";
    next unless defined $row->{mode_status} && $row->{mode_status} ne "";

    # doc: README.md#asm-disk-parent
    next unless defined $row->{diskgroup} && defined $diskgroup_ids->{ $row->{diskgroup} };

    for my $metric ( @ASMDISK_GAUGES, @ASMDISK_COUNTERS ) {
      $row->{$metric} = 0 unless defined $row->{$metric} && $row->{$metric} ne "";
    }
    $row->{name} = $row->{m_name} unless defined $row->{name} && $row->{name} ne "";
    push( @rows, $row );
  }

  return 0 unless scalar @rows;

  # doc: README.md#counter-elapsed
  my $elapsed = sample_elapsed( $counters, 'asmdisk', $timestamp );

  my $disks = work_item_couters( { asmdisk => \@rows }, 'asmdisk', $counters, $hostcfg_id, $hostcfg_id, $elapsed );
  return 0 unless $disks->{result};

  for my $id ( keys %{ $disks->{counters} } ) {
    $counters->{counters}{asmdisk}{$id} = $disks->{counters}{$id};
  }

  merge_asmdisk_latency($disks);

  for my $id ( keys %{ $disks->{data} } ) {
    my $row = $disks->{counters}{$id};

    # doc: README.md#asm-disk-parent
    my $disk_parents = [ @{$parents}, $diskgroup_ids->{ $row->{diskgroup} } ];
    push( @{$architecture}, create_arc_hash( $id, $row->{m_name}, "asmdisk", $disk_parents, $hostcfg_id ) );
    $weird_perf->{oracledb}{asmdisk}{$id}{$timestamp} = $disks->{data}{$id};

    # doc: README.md#asm-item-properties, README.md#asm-per-instance-path
    store_item_props( $conf, $id, $row, \@ASMDISK_PROPS );
    store_asmdisk_paths( $conf, $id, $row );

    next unless $hs;
    my ( $status, $detail ) = asmdisk_status($row);
    push( @{$hs}, { "item_id" => $id, "type" => "health", "status" => $status, "data" => $detail } );
  }

  return 1;
}

# doc: README.md#main-info-row
sub main_info_row {
  my ( $conf_hash, $instance_name ) = @_;

  return undef unless ref($conf_hash) eq "HASH";
  return undef unless ref( $conf_hash->{'Main info'} ) eq "ARRAY";

  my $rows = $conf_hash->{'Main info'};
  return undef unless scalar @{$rows};

  if ( defined $instance_name && $instance_name ne "" ) {
    for my $row ( @{$rows} ) {
      next unless ref($row) eq "HASH" && defined $row->{'Instance name'};
      return $row if $row->{'Instance name'} eq $instance_name;
    }
  }

  return $rows->[0];
}

# doc: README.md#capacity-metrics
sub build_capacity_metrics {
  my ($conf_hash) = @_;

  return undef unless ref($conf_hash) eq "HASH";

  my %values;

  if ( ref( $conf_hash->{'Tablespace info'} ) eq "ARRAY" ) {
    my ( $allocated, $total, $files ) = ( 0, 0, 0 );
    for my $file ( @{ $conf_hash->{'Tablespace info'} } ) {
      next unless defined $file->{file_type} && $file->{file_type} eq 'DATA';
      $allocated += $file->{allocated_size} // 0;
      $total     += $file->{size}           // 0;
      $files++;
    }

    # doc: README.md#capacity-metrics
    if ($files) {
      $values{used} = $allocated;
      $values{free} = $total - $allocated;
    }
  }

  if ( ref( $conf_hash->{'Capacity'} ) eq "ARRAY" && ref( $conf_hash->{'Capacity'}[0] ) eq "HASH" ) {
    my $row = $conf_hash->{'Capacity'}[0];
    for my $metric ( keys %{$row} ) {
      next if $metric eq 'm_name';    # the section's own label, not a number
      next unless defined $row->{$metric} && $row->{$metric} ne "";
      $values{$metric} = $row->{$metric};
    }
  }

  return scalar keys %values ? \%values : undef;
}

# doc: README.md#capacity-metrics
sub merge_capacity_metrics {
  my ( $values, $perf, $item_ids ) = @_;

  return 0 unless ref($values) eq "HASH" && ref($item_ids) eq "ARRAY";

  my $merged = 0;
  for my $item_id ( @{$item_ids} ) {
    my $sample = newest_sample( $perf, $item_id );
    next unless $sample;
    for my $metric ( keys %{$values} ) {
      $sample->{$metric} = $values->{$metric};
    }
    $merged++;
  }

  return $merged;
}

# doc: README.md#blocking-snapshot
sub merge_blocking_snapshot {
  my ( $clp, $conf, $instance_ids, $state ) = @_;

  return 0 unless ref($clp) eq "HASH";

  my %chains;
  if ( ref( $clp->{'Blocking sessions'} ) eq "ARRAY" ) {
    for my $row ( @{ $clp->{'Blocking sessions'} } ) {
      my $name = defined $row->{instance_name} ? $row->{instance_name} : "";
      next unless $name ne "" && defined $instance_ids->{$name};
      next unless defined $row->{seconds_blocked};
      push( @{ $chains{ $instance_ids->{$name} } }, $row );
    }
  }

  my %confirmed_clear;
  if ( ref( $clp->{'Session state'} ) eq "ARRAY" ) {
    for my $row ( @{ $clp->{'Session state'} } ) {
      my $name = defined $row->{m_name} ? $row->{m_name} : "";
      next unless $name ne "" && defined $instance_ids->{$name};
      next unless defined $row->{sessions_blocked} && $row->{sessions_blocked} ne "";
      $confirmed_clear{ $instance_ids->{$name} } = 1 if $row->{sessions_blocked} + 0 == 0;
    }
  }

  my $written = 0;
  for my $instance_id ( values %{$instance_ids} ) {
    if ( $chains{$instance_id} ) {
      $conf->{$instance_id}{'Blocking sessions'} = encode_json( $chains{$instance_id} );
      $state->{blocking}{$instance_id} = 1;
      $written++;
    }
    elsif ( $confirmed_clear{$instance_id} && $state->{blocking} && $state->{blocking}{$instance_id} ) {
      $conf->{$instance_id}{'Blocking sessions'} = encode_json( [] );
      delete $state->{blocking}{$instance_id};
      $written++;
    }
  }

  return $written;
}

# doc: README.md#datafile-latency
sub merge_datafile_latency {
  my ($datafiles) = @_;

  return 0 unless ref($datafiles) eq "HASH" && $datafiles->{result};

  my $merged = 0;
  for my $id ( keys %{ $datafiles->{data} } ) {
    my $sample = $datafiles->{data}{$id};
    next unless ref($sample) eq "HASH";

    # doc: README.md#datafile-latency
    $sample->{latency_read}  = avg_ms_per_event( delete $sample->{readtim},  $sample->{read} );
    $sample->{latency_write} = avg_ms_per_event( delete $sample->{writetim}, $sample->{write} );

    my $read  = $sample->{read}  // 0;
    my $write = $sample->{write} // 0;
    my $io    = $read + $write;
    $sample->{rw_ratio} = $io > 0 ? round( $read / $io * 100, 0 ) : 0;
    $sample->{io_rate} = $io;

    $merged++;
  }

  return $merged;
}

# doc: README.md#avg-ms-per-event
sub avg_ms_per_event {
  my ( $time_rate, $event_rate ) = @_;

  return 0 unless defined $time_rate && defined $event_rate;
  return 0 unless $event_rate > 0;

  return ( $time_rate / $event_rate ) * 1000;
}

# doc: README.md#waitclass-metrics
sub build_waitclass_perf {
  my ( $clp, $scope, $hostcfg_id, $counters, $timestamp, $instance_items, $fallback_parents, $architecture, $weird_perf ) = @_;

  return 0 unless ref($clp) eq "HASH";

  my $rows = normalize_keyed_rows( $clp->{'Wait class Main'}, \@WAITCLASS_COUNTERS, 'wait_class', 'instance_name' );
  return 0 unless scalar @{$rows};

  my $classes = work_item_couters( { waitclass => $rows }, 'waitclass', $counters, $scope, $hostcfg_id );
  return 0 unless $classes->{result};

  for my $id ( keys %{ $classes->{counters} } ) {
    $counters->{counters}{waitclass}{$id} = $classes->{counters}{$id};
  }

  for my $id ( keys %{ $classes->{data} } ) {
    my $row    = $classes->{counters}{$id};
    my $sample = $classes->{data}{$id};
    my $parents =
      defined $row->{instance_name} && defined $instance_items->{ $row->{instance_name} }
      ? $instance_items->{ $row->{instance_name} }
      : $fallback_parents;

    # doc: README.md#waitclass-metrics
    $sample->{avg_wait_ms}    = avg_ms_per_event( $sample->{wait_time},    $sample->{waits} );
    $sample->{avg_wait_ms_fg} = avg_ms_per_event( $sample->{wait_time_fg}, $sample->{waits_fg} );

    push( @{$architecture}, create_arc_hash( $id, $row->{m_name}, "waitclass", $parents, $hostcfg_id ) );
    $weird_perf->{oracledb}{waitclass}{$id}{$timestamp} = $sample;
  }

  return 1;
}

# doc: README.md#active-service-map
sub active_service_map {
  my $clp = shift;

  return undef unless ref($clp) eq "HASH";
  return undef unless ref( $clp->{'Active services'} ) eq "ARRAY";

  my %active;
  for my $row ( @{ $clp->{'Active services'} } ) {
    my $m_name = defined $row->{m_name} ? $row->{m_name} : "";
    next unless index( $m_name, '@' ) > 0;
    next unless defined $row->{blocked} && $row->{blocked} ne "";
    $active{$m_name} = uc( $row->{blocked} );
  }

  return scalar keys %active ? \%active : undef;
}

# doc: README.md#service-identity
sub build_service_perf {
  my ( $clp, $scope, $hostcfg_id, $counters, $timestamp, $instance_items, $fallback_parents, $architecture, $weird_perf, $hs ) = @_;

  my $rows = merge_service_rows($clp);
  return 0 unless scalar @{$rows};

  my $services = work_item_couters( { service => $rows }, 'service', $counters, $scope, $hostcfg_id );
  return 0 unless $services->{result};

  my $active = active_service_map($clp);

  for my $id ( keys %{ $services->{counters} } ) {
    $counters->{counters}{service}{$id} = $services->{counters}{$id};
  }

  for my $id ( keys %{ $services->{data} } ) {
    my $row = $services->{counters}{$id};
    my $parents =
      defined $row->{instance_name} && defined $instance_items->{ $row->{instance_name} }
      ? $instance_items->{ $row->{instance_name} }
      : $fallback_parents;

    push( @{$architecture},
      create_arc_hash( $id, service_label( $row->{service_name}, $row->{instance_name} ), "service", $parents, $hostcfg_id ) );
    $weird_perf->{oracledb}{service}{$id}{$timestamp} = $services->{data}{$id};

    # doc: README.md#active-service-map
    next unless $hs && $active;
    my ( $status, $detail );
    if ( !defined $active->{ $row->{m_name} } ) {
      $status = "error";
      $detail = "Service is not started on this instance: present in v\$service_stats, absent from v\$active_services";
    }
    elsif ( $active->{ $row->{m_name} } eq 'YES' ) {
      $status = "warning";
      $detail = "Service is blocked and is refusing new connections";
    }
    else {
      $status = "ok";
      $detail = "";
    }
    push( @{$hs}, { "item_id" => $id, "type" => "health", "status" => $status, "data" => $detail } );
  }

  return 1;
}

# doc: README.md#dataguard-status
sub dataguard_status {
  my $row = shift;

  my $dest_status   = defined $row->{status}        && $row->{status} ne ''        ? uc( $row->{status} )        : "UNKNOWN";
  my $gap_status    = defined $row->{gap_status}    && $row->{gap_status} ne ''    ? uc( $row->{gap_status} )    : "NO GAP";
  my $recovery_mode = defined $row->{recovery_mode} && $row->{recovery_mode} ne '' ? uc( $row->{recovery_mode} ) : "UNKNOWN";
  my $error         = defined $row->{error} ? $row->{error} : "";
  $error =~ s/^\s+//;
  $error =~ s/\s+$//;

  if ( $dest_status ne "VALID" ) {
    return ( "error", "Destination status is $dest_status" . ( $error ne "" ? ": $error" : "" ) );
  }
  if ( $gap_status ne "NO GAP" ) {
    return ( "error", "Archive gap: $gap_status" );
  }
  if ( $recovery_mode eq "IDLE" ) {
    return ( "warning", "Redo apply is not running on this standby (recovery mode IDLE)" );
  }

  return ( "ok", "" );
}

# doc: README.md#dataguard-metrics
sub build_dataguard_perf {
  my ( $dg, $hostcfg_id, $counters, $timestamp, $parents, $architecture, $weird_perf, $hs, $conf, $conf_item_id ) = @_;

  return 0 unless ref($dg) eq "HASH";

  my @rows;
  if ( ref( $dg->{'DG destinations'} ) eq "ARRAY" ) {
    for my $row ( @{ $dg->{'DG destinations'} } ) {
      # doc: README.md#csv-section-parsing
      next unless defined $row->{m_name} && $row->{m_name} ne "";
      next unless defined $row->{status} && $row->{status} ne "";
      for my $metric (@DATAGUARD_GAUGES) {
        $row->{$metric} = 0 unless defined $row->{$metric} && $row->{$metric} ne "";
      }
      push( @rows, $row );
    }
  }

  if ($conf) {
    $conf->{$conf_item_id}{'Data Guard'} = encode_json( $dg->{'DG database'} )
      if ref( $dg->{'DG database'} ) eq "ARRAY";
    $conf->{$conf_item_id}{'Data Guard destinations'} = encode_json( \@rows ) if scalar @rows;
  }

  # doc: README.md#dataguard-metrics
  return 0 unless scalar @rows;

  my $dests = work_item_couters( { dataguard => \@rows }, 'dataguard', $counters, $hostcfg_id, $hostcfg_id );
  return 0 unless $dests->{result};

  for my $id ( keys %{ $dests->{counters} } ) {
    $counters->{counters}{dataguard}{$id} = $dests->{counters}{$id};
  }

  for my $id ( keys %{ $dests->{data} } ) {
    my $row = $dests->{counters}{$id};

    push( @{$architecture}, create_arc_hash( $id, $row->{m_name}, "dataguard", $parents, $hostcfg_id ) );
    $weird_perf->{oracledb}{dataguard}{$id}{$timestamp} = $dests->{data}{$id};

    next unless $hs;
    my ( $status, $detail ) = dataguard_status($row);
    push( @{$hs}, { "item_id" => $id, "type" => "health", "status" => $status, "data" => $detail } );
  }

  return 1;
}

$server->close();
