use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;                
use lib "$FindBin::Bin/"; # use lib in this folder
use Xormon;
use VmwareX;
use POSIX ":sys_wait_h";
use POSIX qw( WNOHANG );

#use lib '/home/xormon/nextgen/server-nest/microservices/vmware';
use lib "../../../server-nest/microservices/vmware";
use lib "../../../server-nest/microservices/vmware/lpar2rrd/bin";
use File::Copy;
use lib "../../../perl-modules/vmware-lib";
use VMware::VIRuntime;

# $SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3107;
my $port = Xormon::checkPrefixPort($DEFAULT_PORT);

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

my %result_hash = ();
my $conn;
 # waiting for a new client connection
while ($client = $server->accept()) {

  my $pid;
  unless ( defined( $pid = fork() ) ) {
    Xormon::error("Wait for fork");
    sleep 5;
  }

#  waitpid( -1, 0 );    # take stats of forks and remove 'defunct' processes
  waitpid( -1, WNOHANG );    # take stats of forks and remove 'defunct' processes

  if ($pid == 0) {

    # get information about a newly connected client
    my $client_address = $client->peerhost();
    my $client_port = $client->peerport();
    Xormon::log("Connection from $client_address:$client_port");

    # received data template 
    #
    # { 
    #   "jwt"  : "<backendToken>",
    #   "task" : "<taskName>"
    #   "data" : {
    #     <configuration_from_hostcfg>
    #   }
    # }

    # read up to 2048 characters from the connected client
    my $data = "";
    $client->recv($data, 2048);

    my $decoded = decode_json($data);
        
    Xormon::log("Received task: ".$decoded->{task});
    my $response = '';

    # my %result_hash = (); # is global var

    if ($decoded->{task} eq "fetch") {

      $client->send("Task $decoded->{task} successfuly started");
      $client->shutdown(SHUT_WR);

      # print Dumper ("81 xormon",$xormon);

      my $cfg = $decoded->{data};
      my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'vmware', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

      $xormon->startJob($decoded->{task}, $cfg->{hostalias}, $$);

      ############################### AGENT SECTION ###############################

      # target destinations check
      if (defined $decoded->{'destinations'}) {
        $xormon->setDestinations($decoded->{'destinations'});
      }
            
      $ENV{VI_PASSWORD}   = $cfg->{password};
      $ENV{VI_USERNAME}   = $cfg->{username};
	  if (! exists $cfg->{proto}) {
		$ENV{VI_PROTOCOL} = 'https'
	  }
	  else {
        $ENV{VI_PROTOCOL}   = $cfg->{proto};
	  }
      $ENV{VI_PORTNUMBER} = $cfg->{port};
      $ENV{VI_SERVER}     = $cfg->{host};
      $ENV{HOSTCFG_ID}    = $cfg->{hostcfg_id};
      $ENV{HOSTALIAS}     = $cfg->{hostalias};

      my $pwd = `pwd`;
	  chomp $pwd;
	  # my $vmware_log_dir = "$pwd"."/../../logs";
	  my $vmware_log_dir = join('/', (split(m[/],$pwd))[0..(split(m[/],$pwd)-3)])."/logs";
      # print "PWD = $pwd\n";
	  # print "\$vmware_log_dir $vmware_log_dir\n";

      # prepare dirs for vmware
	  my $vmware_vmware_dir = "$vmware_log_dir/vmware";
	  if (!-d $vmware_vmware_dir) {
        if (! mkdir($vmware_vmware_dir)) {
          Xormon::error("Cannot create dir:$vmware_vmware_dir!");
		}
	  }
	  my $vmware_vmware_dir_data = "$vmware_log_dir/vmware/data";
	  if (!-d $vmware_vmware_dir_data) {
        if (! mkdir($vmware_vmware_dir_data)) {
          Xormon::error("Cannot create dir:$vmware_vmware_dir_data !");
		}
	  }
	  my $vmware_vmware_dir_tmp = "$vmware_log_dir/vmware/tmp";
	  if (!-d $vmware_vmware_dir_tmp) {
        if (! mkdir($vmware_vmware_dir_tmp)) {
          Xormon::error("Cannot create dir:$vmware_vmware_dir_tmp !");
		}
	  }
	  my $vmware_vmware_dir_logs = "$vmware_log_dir/vmware/logs";
	  if (!-d $vmware_vmware_dir_logs) {
        if (! mkdir($vmware_vmware_dir_logs)) {
          Xormon::error("Cannot create dir:$vmware_vmware_dir_logs !");
		}
	  }

      Xormon::log( "--------- vCenter ------- $ENV{HOSTALIAS} $ENV{VI_SERVER} $ENV{HOSTCFG_ID} pid= $$\n");

      # push architecture from last run
#      VmwareX::vmware_json2ng($xormon, $cfg->{host});
            
      # next 2 lines only for debug, only arch file by file from tmp/arch_$cfg->{host}... has been sent
      # $xormon->endJob($decoded->{task}, $cfg->{hostalias}, "199", $$);
      # exit();

      my $vmware_scr = "$pwd/lpar2rrd/load_vmware.sh";
      my $vmware_out = "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.tmp"; # not $client_port
	  if (!-f "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.touch") {
        #`touch "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.touch"`;
		open(my $fht, '>', "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.touch") or Xormon::error("Cannot touch $vmware_log_dir/vmware_load_".$ENV{VI_SERVER}."touch !");
        close($fht);
	  }
	  move "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.out","$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.prev";
	  copy "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.tmp","$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.out";
      # `cat "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.prev" >> "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.day"`;
	  if (open my $outf, '>>', "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.day") {
	    if (open my $inf, '<', "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.tmp") {
          while (my $line = <$inf>) {
              print $outf $line;
          }
          close $inf;
        } else {
          Xormon::error("Could not open $vmware_log_dir/vmware_load_".$ENV{VI_SERVER}.".tmp for reading\n");
	    }
	    close $outf;
	  }
	  else {
	    Xormon::error( "Could not open $vmware_log_dir/vmware_load_".$ENV{VI_SERVER}.".day for appending\n");	
	  } 
	  if ((time() - (stat("$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.touch"))[9]) > 86400) { # older one day
        unlink "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.touch" or warn $!;
		unlink "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.last_day" or warn $!;
		move "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.day","$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.last_day" or warn $!;
      } 

      my $pid_file = "$vmware_log_dir/vmware_load_$ENV{VI_SERVER}.pid";

      # following 2 lines you can use as a test
  	  # my $conn_vmware = `perl $pwd/lpar2rrd/vmware-lib/apps/connect.pl --server $ENV{VI_SERVER} --username '$ENV{VI_USERNAME}' --password $ENV{VI_PASSWORD} --protocol $ENV{VI_PROTOCOL} 2>&1`;
      # print "106 \$ENV{VI_SERVER} $ENV{VI_SERVER} \$ENV{VI_USERNAME} $ENV{VI_USERNAME} \$ENV{VI_PASSWORD} $ENV{VI_PASSWORD} \$ENV{VI_PORTNUMBER} $ENV{VI_PORTNUMBER} \$ENV{VI_PROTOCOL} $ENV{VI_PROTOCOL} \$conn_vmware = ,$conn_vmware,\n";

      # get data from technology
      #
      ### run another perl script
      # `/home/xormon/nextgen/server-nest/microservices/vmware/lpar2rrd/load_vmware.sh > /home/xormon/nextgen/server-nest/microservices/vmware/lpar2rrd/load_vmware.out 2>&1`;
	  if (!-f $vmware_scr) {
        Xormon::error("File \$vmware_scr $vmware_scr does not exist!"); 
	  }
      if (!-f $vmware_out) {
        Xormon::error("File \$vmware_out $vmware_out does not exist!");
      }
      Xormon::log("Calling cmd system ($vmware_scr > $vmware_out 2>&1)");
      #my $vmw_res = `"$vmware_scr" > "$vmware_out" 2>&1`;
	  # system(`"$vmware_scr" > "$vmware_out" 2>&1`);
	  system("$vmware_scr > $vmware_out 2>&1");
	  print "142 result=,$!, pid= $$ $ENV{HOSTALIAS} $ENV{VI_SERVER}\n"; 
	  # print "128 \$vmw_res ,$vmw_res, ".localtime()."\n";
			 
      # test if previous 'push arch' is finished
	  if (-f $pid_file) {
        Xormon::error("Something is WRONG, $pid_file exists, trying to kill the process and erase the file");
        Xormon::log("Something is WRONG, $pid_file exists, trying to kill the process and erase the file");
        if (open my $FH, "$pid_file") { 
		  my $process = <$FH>;
          close $FH;
		  chomp $process;
		  kill 1, $process or Xormon::error("Cannot kill $process");
		  unlink $pid_file or Xormon::error("Cannot erase $pid_file");
		}
		else {
		  Xormon::error( "can't open $pid_file");
		}
	  }
      # push architecture from this run in sub process, so main process can finish to enable another load
      my $pid_x;
      if ( !defined( $pid_x = fork() ) ) {
        Xormon::error("Cannot fork for pushing architecture and data, continue in main service");
        Xormon::log("Cannot fork for pushing architecture and data, continue in main service");
		$pid_x = 0; # go on as main service
        # exit;
      }

      if ($pid_x != 0) {
		Xormon::log("This is ok, closing main service");
		$xormon->endJob($decoded->{task}, $cfg->{hostalias}, "successful", $$);
		exit;
	  }
      if (open my $FH,">", "$pid_file") {
        print $FH "$$";
        close $FH;
		Xormon::log("created $pid_file at start of pushing arch and data");
      }
      else {
        Xormon::error( "can't open (and write to) $pid_file");
      }

      VmwareX::vmware_json2ng($xormon, $cfg->{host});

      %result_hash = ();
      my $dataToBackend = api2csv($xormon,$cfg);
      if ($dataToBackend eq "99") {
        $xormon->hasData(1);
		$xormon->isConnected(1);
	  }
	  else {
        $xormon->hasData(0);
        $xormon->isConnected(0);
	  }

      # print Dumper ($result_hash{ESXI});
      # print Dumper (\%result_hash);

      # testing 
      # sleep(30);

      # send data to backend
      # status code
      my $status;

      my $time_taken = time();
      my $time_one = time();
      my $time_dif = 0;

      my $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{ESXI},"vmware","esxi") if (defined $result_hash{ESXI});
      $time_dif = time() - $time_one;
      $status .= "ESXI $rc($time_dif"."s), ";
	  $time_one = time();
      
	  $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{VM},"vmware","vm") if (defined $result_hash{VM});
	  $time_dif = time() - $time_one;
      $status .= "VM $rc($time_dif"."s), ";
	  $time_one = time();
      
	  $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{RESGROUP},"vmware","respool") if (defined $result_hash{RESGROUP});
	  $time_dif = time() - $time_one;
      $status .= "RESPOOL $rc($time_dif"."s), ";
	  $time_one = time();
      
	  $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{CLUSTER},"vmware","cluster") if (defined $result_hash{CLUSTER});
	  $time_dif = time() - $time_one;
      $status .= "CLUSTER $rc($time_dif"."s), ";
	  $time_one = time();

      $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{DATASTORE},"vmware","datastore") if (defined $result_hash{DATASTORE});
	  $time_dif = time() - $time_one;
      $status .= "DATASTORE $rc($time_dif"."s), ";
	  $time_one = time();

      $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{DATASTORE_VM},"vmware","datastore_vm") if (defined $result_hash{DATASTORE_VM});
	  $time_dif = time() - $time_one;
      $status .= "DATASTORE_VM $rc($time_dif"."s), ";
      #print Dumper ($result_hash{DATASTORE_VM}) if ($rc == 500); #sometimes is Argument "not defined" isn't numeric in numeric eq (==)
	  $time_one = time();

      $rc = "not defined";
      $rc = $xormon->saveCSV($result_hash{ESXI_VM},"vmware","esxi_vm") if (defined $result_hash{ESXI_VM});
	  $time_dif = time() - $time_one;
      $status .= "ESXI_VM $rc($time_dif"."s), ";

      $time_taken = time() - $time_taken;
      if ($time_taken > 2) { # do not know what is normal/long
        print "246 saving %perf took $time_taken seconds $ENV{HOSTALIAS} $ENV{VI_SERVER}\n";
      }

      my $status_all = $status;
      ############################### END AGENT SECTION ###############################
      # $status = "successful";
      # status code
      # my $status;
      # if ($rc eq "201") {
      #   $status = "successful";
      # } elsif ($rc eq "401") {
      # $status = "unauthorized";
      # } else {
      # $status = "error";
      # }

      # VmwareX::vmware_json2ng($xormon); # do it before vmware load

      if (-f $pid_file) {
		Xormon::log("going to erase $pid_file at the end of pushing arch and data");
		# sleep 600; # for debug
        unlink $pid_file or Xormon::error("Cannot erase $pid_file at the end of pushing arch and data");
      }

      Xormon::log("Task [$decoded->{task}] for ".$cfg->{hostalias}." is done: status $status_all\n-----------------------------------");
      $xormon->endJob($decoded->{task}, $cfg->{hostalias}, "successful", $$);
	  
    } elsif ($decoded->{task} eq "test") {

        my $cfg = $decoded->{data};
        $response = apitest($cfg);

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
$server->close();
#
# end of vmware-service.pl
#

sub api2csv {
  my $xormon = shift;
  my $cfg = shift;

  #Xormon::log( "--------- api2csv data -------\n");
  # print Dumper \$cfg;

  #my $host_name = "10.22.11.10";
  my $host_name = $cfg->{host};

  my $exit_value = VmwareX::push_data_from_timed_files($xormon,$host_name,\%result_hash);
  print "sub: push_data_from_timed_files has \$exit_value $exit_value\n";
  return $exit_value;
}

sub apitest {
    my $cfg = shift;
    my @rows;

    my %result_con = connTest( $cfg->{host}, $cfg->{port} );
	push @rows, $result_con{msg};
	my $return_status = $result_con{status};

#    if ( $result{status} eq "1" ) {
#      $msg .= "$result{msg} </br>";
#    }
#    elsif ( $result{status} eq "0" ) {
#      $err_msg .= "$result{msg} </br>";
#    }
    my %result_auth = authorization_test ($cfg);
	push @rows, $result_auth{msg};
	$return_status = $result_auth{status};

    my %result_data = vmware_data_test ($cfg);
	push @rows, $result_data{msg};
	$return_status = $result_data{status};

#   use next paragraph only if you have no other possibility
#    my $pwd_st = `pwd`;
#    chomp $pwd_st;
#    if (-f "$pwd_st/lpar2rrd/bin/spec_test.pl") {
#	  my $password = $cfg->{password};
#      my $username = $cfg->{username};
#      my $proto    = 'https';
#      if ( exists $cfg->{proto}) {
#        $proto     = $cfg->{proto};
#      }
#      my $port     = $cfg->{port};
#      my $host     = $cfg->{host};
#
#      my $outext = `perl $pwd_st/lpar2rrd/bin/spec_test.pl $host $username $password`;
#      Xormon::log("spec_test.pl result:$outext");
#	}

    return Xormon::conn_test($return_status, \@rows);
}

sub authorization_test {
  my $cfg = shift;
  my %result;

  my $password = $cfg->{password};
  my $username = $cfg->{username};
  my $proto    = 'https';
  if ( exists $cfg->{proto}) {
    $proto     = $cfg->{proto};
  }
  my $port     = $cfg->{port};
  my $host     = $cfg->{host};

  my $pwd = `pwd`;
  chomp $pwd;

  Opts::set_option ('password', "$password");
  Opts::set_option ('username', "$username");
  Opts::set_option ('protocol', "$proto");
  Opts::set_option ('portnumber', "$port");
  Opts::set_option ('server', "$host");

  # get_vcenter_version_with_restapi($host,$username,$password);

sub display_servertime {
   my $host = shift;
   Util::trace(0, "\nConnection Successful\n");
   my $conn1 = "\nConnection Successful\n";

   my $si_moref = ManagedObjectReference->new(type => 'ServiceInstance',
                                              value => 'ServiceInstance');
   my $si_view = Vim::get_view(mo_ref => $si_moref);
   Util::trace(0, "$host Server Time : ". $si_view->CurrentTime()."\n");
   $conn1 .= "Server Time : ". $si_view->CurrentTime()."\n";
   return $conn1;
}

  eval {
    local $SIG{ALRM} = sub { die 'Timed Out'; };
    alarm 5;
    $Util::script_version = "1.0";

    Opts::parse();
    Opts::validate();
    Util::connect();
    $conn = display_servertime($host);
    Util::disconnect();

    alarm 0;
  };
  alarm 0;    # race condition protection

  $conn = "ERROR" if not defined $conn;
  # print "----- conn $conn\n";
  if ( $@ && $@ =~ /Timed Out/ ) {
	$result{status} = 0;
    $result{msg} = "$@ API login to $host timed out after 5 seconds!";
  }
  elsif ( $conn =~ "Connection Successful" ) {
	$result{status} = 1;
    # $result{msg} = "API authorization to $host($username) is OK.@ainc,";
	$result{msg} = "API authorization to $host($username) is OK.";
  }
  else {
    if ( $conn =~ "Server version unavailable" ) {
      my $outext = `perl $pwd/lpar2rrd/bin/perl_modules_check.pl`;
      if ( $outext =~ "Perl module has not been found" ) {
        # $outext =~ s/\n/<br>\n/g;
		$result{status} = 0;
        $result{msg} = "$conn\n$outext\n";
      }
      else {
		$result{status} = 0;
        $result{msg} = "API authorization to $host has failed!\n$conn\n";
      }
    }
    else {
	  $result{status} = 0;
      $result{msg} = "API authorization to $host has failed!\n$conn\n";
    }
    # try REST API
	get_vcenter_version_with_restapi($host,$username,$password);
  }
  return %result;
}

sub connTest {
  my $host = shift;
  my $port = shift;
  my %result;

  use IO::Socket::INET;
  my $sock;

  eval {
    local $SIG{ALRM} = sub { die 'Timed Out'; };
    alarm 10;
    $sock = new IO::Socket::INET(
      PeerAddr => $host,
      PeerPort => $port,
      Proto    => 'tcp',
      Timeout  => 3
    );

    alarm 0;
  };
  alarm 0;    # race condition protection
  if ( $@ && $@ =~ /Timed Out/ ) {
    $result{status} = 0;
    $result{msg}    = "TCP connection to $host:$port timed out after 10 seconds!";
  }
  elsif ($sock) {
    $result{status} = 1;
    $result{msg}    = "TCP connection to $host:$port is OK.";
  }
  else {
    $result{status} = 0;
    $result{msg}    = "TCP connection to $host:$port has failed! Open it on the firewall.";
  }
  return %result;
}

sub vmware_data_test {
  my $cfg = shift;
  my %result;

  my $password = $cfg->{password};
  my $username = $cfg->{username};
  my $proto    = 'https';
  if ( exists $cfg->{proto}) {
    $proto     = $cfg->{proto};
  }
  my $port     = $cfg->{port};
  my $host     = $cfg->{host};

  my $pwd = `pwd`;
  chomp $pwd;
# push @INC, "$pwd/../../../perl-modules/";
# push @INC, "/home/xormon/nextgen/perl-modules/vmware-lib";
  my $conn     = "OK";

  # save STDOUT and redirect actual one to /dev/null,
  # Opts::validate() can print on stdout some garbage what leds to incorect answer to front-end
  open( my $oldout, ">&STDOUT" );
  open( LOG,        ">/dev/null" );
  *STDOUT = *LOG;

  eval {
    local $SIG{ALRM} = sub { die 'Timed Out'; };
    alarm 20;

    require VMware::VIRuntime;

    # easy test if at least one VM and one HostSystem presented
    $ENV{VI_SERVER}    = "$host";
    $ENV{VI_USERNAME}  = "$username";
    #$ENV{VI_CREDSTORE} = "$credstore";
    $ENV{VI_PASSWORD}  = $cfg->{password};
    $ENV{VI_PROTOCOL}  = $proto;
    $ENV{VI_PORTNUMBER} = $cfg->{port};
	
    Opts::parse();
    Opts::validate();
    Util::connect();

    my $obj_views = Vim::find_entity_views( view_type => 'VirtualMachine', properties => ['name'] );
    if ( !defined $obj_views || $obj_views eq "" || !defined @$obj_views[0] ) {
      $conn = "not presented any VirtualMachine - is there Read-only permission for all Vmware folders?";
    }
    $obj_views = Vim::find_entity_views( view_type => 'HostSystem', properties => ['name'] );
    if ( !defined $obj_views || $obj_views eq "" || !defined @$obj_views[0] ) {
      $conn = "not presented any HostSystem - is there Read-only permission for all Vmware folders?";
    }
    Util::disconnect();
    alarm 0;

    # recovery of STDOUT
    close(LOG);
    open( STDOUT, ">&", $oldout ) or die "Can't dup \$oldout: $!";

    if ( $conn =~ "not presented" ) {
      $result{status} = 0;
	  $result{msg} = "API data test:$conn";
    }
    else {
	  $result{status} = 1;
      $result{msg} = "API data test:$conn";
    }
  };
  alarm 0;    # race condition protection

  if ($@) {

    # recovery of STDOUT
    close(LOG);
    open( STDOUT, ">&", $oldout ) or die "Can't dup \$oldout: $!";
    if ( $@ =~ /Timed Out/ ) {
      $result{status} = 0;
      $result{msg} = "API data test timed out after 20 seconds!";
    }
    else {
      if ( $@ =~ /stty failed/ ) {
		$result{status} = 0;
		$result{msg} = "API data test failed: Most probably you have more entries of that vCenter in Configuration. Edit it and remove all except one and try it again";
      }
      else {
		$result{status} = 0;
		$result{msg} = "API data test failed: $@";
      }
    }
  }
  return %result;
}

$server->close();

sub get_vcenter_version_with_restapi {
  my $host_ip = shift;
  my $host_username = shift;
  my $host_password = shift;

# create HTTP client
  my $ua = LWP::UserAgent->new;
# Ignore non valid/self-signed SSL certificates
    $ua->ssl_opts(
                verify_hostname => 0,
                SSL_verify_mode => 0
                );
  my $login_url = "https://$host_ip/api/session";
    print "Autentization through RESTAPI for vCenter: $host_ip ...\n";
# create POST request with Basic Authentication
  my $req_login = HTTP::Request->new(POST => $login_url);
    $req_login->authorization_basic($host_username, $host_password);
    my $res_login = $ua->request($req_login);
    if (!$res_login->is_success) {
        print "Error when autentization: " . $res_login->status_line . "\n" . $res_login->decoded_content;
        return;
    }
# Decode JSON answer and get token # vCenter API returns token directly as string in "" or as JSON object
  my $session_id = JSON->new->allow_nonref->decode($res_login->decoded_content);
    print " Success. Get info about version...\n";
# URL endpoint to get version of appliance
  my $version_url = "https://$host_ip/api/appliance/system/version";
# create GET request
  my $req_version = HTTP::Request->new(GET => $version_url);
# add token into HTTP heading
    $req_version->header('vmware-api-session-id' => $session_id);
    my $res_version = $ua->request($req_version);
    if (!$res_version->is_success) {
        print "Error when getting version: " . $res_version->status_line;
        return;
    }
# print result
  my $version_data = decode_json($res_version->decoded_content);
    print "--- Info about vCenter (REST API) ---\n";print "Product:    " . $version_data->{product} . "\n";print "Version:      " . $version_data->{version} . "\n";print "Build:      " . $version_data->{build} . "\n";print "Released:     " . $version_data->{releasedate} . "\n";print "Type:        " . $version_data->{type} . "\n";print "--------------------------------------\n";
# check version if > 9.0
  my $act_version = $version_data->{version};
  $act_version =~ s/\s//g;
  (my $main, my $minor, undef) = split(/\./, $act_version);
  print "this vcenter version $main.$minor\n";
  if ($main > 8 and $minor > 0) {
    print "ATTENTION, this vcenter version $main . $minor is not supported, ask XORUX help\n";
  }
# end session in vCenter (if necessary)
  my $logout_req = HTTP::Request->new(DELETE => $login_url);
    $logout_req->header('vmware-api-session-id' => $session_id);
    $ua->request($logout_req);
}

