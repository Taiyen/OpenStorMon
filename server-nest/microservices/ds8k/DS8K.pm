package DS8K;

use strict;
use warnings;
use Data::Dumper;
use JSON qw(encode_json decode_json);
use Date::Parse;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use POSIX ":sys_wait_h";
use LWP::UserAgent;
use File::Copy;
use File::Temp qw(tempfile);
use Test;
use XormonLogger;
use Xormon;
no warnings 'utf8';
my $logger;

my $xormon;
my $cfg;
my $data_directory = "$FindBin::Bin";
my $st_type = "ds8k";
my $wrkdir = "";
my $service_data_in;
my %hosts;
my $enviroment = 1;
my %capacity;
my %volumes;
my %extens; ### for mirrors
my $last_perf_timestamp = 0;



sub get_status {
  my $rc = shift;
  my $task = shift;
  if ($rc eq "201" || $rc eq "200") {
    $logger->info("Task for $task ".$cfg->{hostalias}." is done. Status: successful");
    return "successful";
  } elsif ($rc eq "401") {
    $logger->error("Task for $task ".$cfg->{hostalias}." is done. Status: unauthorized");
    return "unauthorized";
  } else {
    $logger->error("Task for $task ".$cfg->{hostalias}." is done. Status: error");
    return "error";
  }
}

sub process_collected_data {
  $xormon = shift;
  $cfg    = shift;
  $wrkdir = shift;
  $logger = shift;

  my $status = "successful"; # status code

  #
  # test main variables
  #
  unless ( exists $cfg->{'hostcfg_id'} ) { Xormon::error("Cannot continue, 'hostcfg_id' is not configured!") && return "error"; }
  unless ( exists $cfg->{'hostalias'} )  { Xormon::error("Cannot continue, 'hostalias' is not configured!")  && return "error"; }
  $logger = XormonLogger->new( 'ds8k', $cfg->{hostcfg_id}, $cfg->{hostalias} );
  $service_data_in = $xormon->getData(); ## capacity once hour
  my $fetch = $cfg->{'fetch'};
  #print Dumper \$service_data_in;
  if (defined $service_data_in->{pool}){
    $capacity{pool} = $service_data_in->{pool};
  }
  if (defined $service_data_in->{host}){
    $hosts{host} = $service_data_in->{host};
  }
  if (defined $service_data_in->{volume_group}){
    $volumes{volume_group} = $service_data_in->{volume_group};
  }
  if (defined $service_data_in->{volume}){
    $capacity{volume} = $service_data_in->{volume};
  }
  if (defined $service_data_in->{rank}){
    $capacity{rank} = $service_data_in->{rank};
  }
  if (defined $service_data_in->{tier}){
    $capacity{tier} = $service_data_in->{tier};
  }
  if (defined $service_data_in->{"last_perf_timestamp"}){
    $last_perf_timestamp = $service_data_in->{"last_perf_timestamp"};
  }
  opendir( my $dir, "$wrkdir" ) || $logger->error( "Cannot open directory '$wrkdir' " . __FILE__ . ":" . __LINE__ ) && return "error";
  my @files = grep !/^\.\.?$/, readdir($dir);
  closedir($dir);
  chomp @files;

  my @perf_files = grep( /^$cfg->{'hostalias'}\.perf\.20/, @files );

  #
  # Hostcfg status
  #
  if ( scalar(@perf_files) > 0 ) {
    $xormon->isConnected(1);
    $xormon->hasData(1);
  }
  else {
    $xormon->isConnected(0, "perf file has not been created");
    $xormon->hasData(-1);
  }

  # useless for now (conf must be parsed every MS run)
  #
  # get microservice data
  #
  #my $service_data_in  = $xormon->getData();
  #my $service_data_out = {};
  #
  # save microservice data
  #
  #$xormon->saveData(\%{ $service_data_out });

  #
  # conf files, send architecture and conf data (every MS run, bcs there are capacity stats which are used in save perf)
  #
  #
  # perf files
  #
  if ( scalar(@perf_files) > 0 ) {
    chomp @perf_files;

    foreach my $file ( sort { lc $a cmp lc $b } @perf_files ) {
      $logger->info("parse perf file: $wrkdir/$file");
      my ($data, $conf)     = parse_perf("$wrkdir/$file");
      if (!keys %{$data} && $conf == 0){
        $logger->info("perf file $file is empty");
        remove_file("$wrkdir/$file");
        next;
      }
      #print Dumper \$data;
      my $perf_out = prepare_perf($data);
      my $count_sample_rate = int((time() - $last_perf_timestamp) / ($fetch * 60));
      if ($count_sample_rate > 1 && $count_sample_rate < 4){
        for (my $i = 1; $i < $count_sample_rate;$i++){
          $perf_out = calculate_missing_data($perf_out,$i,$fetch);
        }
      }
      $perf_out = delete_not_number_value($perf_out);
      #print Dumper \$perf_out;
      my $rc       = $xormon->saveJSON2($perf_out);
      $logger->info("save perf: $rc");

      if ( $rc eq "201" || $rc eq "200") {
        $status = "successful";
        if (defined $perf_out->{$st_type}{device}{$cfg->{'hostcfg_id'}}){
          my @keys = sort { $a <=> $b } keys %{$perf_out->{$st_type}{device}{$cfg->{'hostcfg_id'}}};
          if (Xormon::isdigit($keys[-1]) && $keys[-1] > $last_perf_timestamp){
            $last_perf_timestamp = $keys[-1];
          }
        }
      }
      elsif ( $rc eq "401" ) {
        $status = "unauthorized";
      }
      else {
        $status = "error";
      }
      if ($conf){
        my $data = parse_conf("$wrkdir/$file");
        send_conf($data,$perf_out);
        my %data_out;
        if (keys %capacity){
          if (defined $capacity{pool}){
            $data_out{pool} = $capacity{pool};
          }
          if (defined $capacity{volume}){
            $data_out{volume} = $capacity{volume};
          }
          if (defined $capacity{rank}){
            $data_out{rank} = $capacity{rank};
          }
          if (defined $capacity{tier}){
            $data_out{tier} = $capacity{tier};
          }
        }
        if (keys %hosts){
          $data_out{host} = $hosts{host};
        }
        if (keys %volumes){
          $data_out{volume_group} = $volumes{volume_group};
        }
        if (Xormon::isdigit($last_perf_timestamp) && $last_perf_timestamp > 0){
          $data_out{"last_perf_timestamp"} = $last_perf_timestamp;
        }
        if (keys %data_out && keys %data_out > 1){
          $logger->info("Update of configuration data");
          $logger->info("file is $file\n");
          my $save_data = $xormon->saveData(\%data_out);
          my $status_save_data = get_status($save_data, "saveData");
        }
      }
      else{
        if (Xormon::isdigit($last_perf_timestamp) && $last_perf_timestamp > 0){
          #print Dumper \$service_data_in;
          $service_data_in->{"last_perf_timestamp"} = $last_perf_timestamp;
          #print Dumper \$service_data_in;
          my $save_data = $xormon->saveData(\%{ $service_data_in });
          my $status_save_data = get_status($save_data, "saveData");
        }
      }
      remove_file("$wrkdir/$file");
    }
    # stop if data saving fails
    if ( $status ne 'successful' ) { return $status; }
  }
  return $status;
}

sub remove_file {
  my $file = shift;

  # do not remove perf and conf files for debug purposes
  if ( exists $ENV{KEEP_OUT_FILES} && ( $ENV{KEEP_OUT_FILES} eq "1" || $ENV{KEEP_OUT_FILES} eq "$cfg->{'hostalias'}" ) ) {
    return 1;
  }

  if ( -f $file ) {
    ### copy last 2 hour files to data directory for debug
    unless ( -d "$wrkdir/data" )   { mkdir( "$wrkdir/data", 0755 )   || $logger->error( "Cannot mkdir '$wrkdir/data': $!" . __FILE__ . ":" . __LINE__ ) && return 0; }
    copy( $file, "$wrkdir/data/" );
    unlink($file) || $logger->error( "Couldn't remove file $file $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    $logger->info("remove file: $file");
  }

  return 1;
}

sub delete_not_number_value{
  my $data = shift;

  foreach my $section (keys %{$data->{$st_type}}){
    foreach my $uid (keys %{$data->{$st_type}{$section}}){
      foreach my $timestamp (keys %{$data->{$st_type}{$section}{$uid}}){
        foreach my $metric (keys %{$data->{$st_type}{$section}{$uid}{$timestamp}}){
          if ($metric =~ m/^sfp_power/ && $section eq "port"){next;} ### value can be negative
          my $value = $data->{$st_type}{$section}{$uid}{$timestamp}{$metric};
          if (!defined $value || $value eq ""){
            delete $data->{$st_type}{$section}{$uid}{$timestamp}{$metric};
            next;
          }
          if (!Xormon::isdigit($value) || $value =~ m/^-/){
            $logger->error("Negative difference occured");
            $logger->error("subsystem $section uid $uid metric $metric value $value");
            delete $data->{$st_type}{$section}{$uid}{$timestamp}{$metric};
          }
        }
      }
    }
  }
  return $data;
}

sub calculate_missing_data{
  my $data = shift;
  my $iteration = shift;
  my $fetch = shift;

  foreach my $section (keys %{$data->{$st_type}}){
    foreach my $uid (keys %{$data->{$st_type}{$section}}){
      my @timestamps = sort { $a <=> $b } keys %{$data->{$st_type}{$section}{$uid}};
      next unless @timestamps;
      my $new_timestamp = $timestamps[-1] - ($iteration * $fetch * 60);
      foreach my $metric (keys %{$data->{$st_type}{$section}{$uid}{$timestamps[-1]}}){
        $data->{$st_type}{$section}{$uid}{$new_timestamp}{$metric} = $data->{$st_type}{$section}{$uid}{$timestamps[-1]}{$metric};
      }
    }
  }
  return $data;
}

sub parse_perf {
  my $perf_file = shift;
  open( IN, "<$perf_file" ) || $logger->error( "Couldn't open file $perf_file $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  my @lines = <IN>;
  close(IN);

  my %data_in;
  my $section    = "";
  my $act_header = "";
  my $stat_time  = "";
  my $conf = 0;

  my $line_idx = 0;
  foreach my $line (@lines) {
    chomp $line;
    $line_idx++;
    $line =~ s/^\s+//g;
    $line =~ s/\s+$//g;
    if ( $line =~ m/^----------/ ) { next; }
    if ( $line =~ m/^Configuration Data/){
      $conf = 1;
    }
    if ( $line =~ m/Port Level Statistics/ )         { $section    = "port"; next; }
    if ( $line =~ m/Rank Level Statistics/ )         { $section    = "rank"; next; }
    if ( $line =~ m/Volume Level Statistics/)        { $section    = "volume"; next; }
    if ( $line =~ m/^Port ID,|^Rank ID,|^Volume ID,/ ) {
      $act_header = $line;
      next;
    }
    if ( $line =~ m/Interval End:/ ) {
      # Interval End:     2017:09:18T13:40:55.000000+0200
      $line =~ s/Interval End:\s+//;
      $line =~ s/GMT.*//;
      $stat_time = str2time($line);
      if (defined $cfg->{DS8K_ENVIROMENT} && $cfg->{DS8K_ENVIROMENT} eq "development"){
        #fake
        $stat_time = time() - 300;
      }
      unless ( Xormon::isdigit($stat_time) ) { $stat_time = ""; }
      next;
    }
    if ( $line =~ m/^Interval\s+/ ) { next; }
    # clear out type when empty line
    if ( $line =~ m/^$/ ) { $section = ""; $act_header = ""; $stat_time = ""; next; }

    if ( defined $section && $section ne "" && Xormon::isdigit($stat_time)) {
      $line =~ s/^0x//;
      if ($section eq "rank"){
        my @datas = split(",",$line);
        if (!Xormon::isdigit($datas[0]) || $datas[0] =~ m/\./){next;}
      }
      if ($line =~ /(?:^|,)-\d+(?:\.\d+)?/ && $section ne "port") {
        $logger->error("Negative difference occured");
        $logger->error("Header: $act_header");
        $logger->error("Data: $line");
        #next;
      }
      if ($section eq "port" && $line =~ /(?:^|,)-\d+(?:\.\d+)?/){
        my @data = split(",",$line);
        if (grep { /^-\d/ } @data[0..$#data-2]){
          $logger->error("Negative difference occured");
          $logger->error("Header: $act_header");
          $logger->error("Data: $line");
          #next;
        }
      }
      $data_in{$stat_time}{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
    }
  }
  return (\%data_in, $conf);
}

sub prepare_perf {
  my $data_in = shift;
  my %data_out;

  foreach my $timestamp ( sort { $a <=> $b } keys %{ $data_in } ) {
    #
    # PORT
    #
    my $section = "port";
    if ( exists $data_in->{$timestamp}{$section} ) {
      my %convert_data;
      $convert_data{"I/O Rate"} = "io_rate";
      $convert_data{"Data Rate"} = "data_rate";
      $convert_data{"Avg Resp Time"} = "resp_t";
      #$convert_data{"FB KBs Read"} = "read";
      #$convert_data{"FB KBs Written"} = "write";
      $convert_data{"CRC Error"} = "crc";
      $convert_data{"Receive Buffer Zero"} = "buffer_zore_r";
      $convert_data{"Send Buffer Zero"} = "buffer_zore_w";
      $convert_data{"SFP Tx Power"} = "sfp_power_tx";
      $convert_data{"SFP Rx Power"} = "sfp_power_rx";
      $convert_data{"PPRC Receive I/Os"} = "pprc_read_io";
      $convert_data{"PPRC Send I/Os"} = "pprc_write_io";
      $convert_data{"PPRC KBs Received"} = "pprc_data_read";
      $convert_data{"PPRC KBs Sent"} = "pprc_data_write";
      $convert_data{"PPRC Accum Recv Time"} = "pprc_resp_t_r";
      $convert_data{"PPRC Accum Send Time"} = "pprc_resp_t_w";
      $convert_data{"SFP Tx Power"} = "sfp_power_tx";
      $convert_data{"SFP Rx Power"} = "sfp_power_rx";
      $convert_data{"Interval Length"} = "step";
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{$section} } ) {
        my $var = $data_in->{$timestamp}{$section}{$line_idx};
        #'Data Rate' => '11.093333',
        #'I/O Rate' => '2.616667',
        #'PPRC KBs Received' => '0',
        #'Port ID' => '0x0230',
        #'CKD KBs Read' => '0',
        #'PPRC Receive I/Os' => '0',
        #'FB Accum Read Time' => '0',
        #'FB Write I/Os' => '776',
        #'PPRC KBs Sent' => '0',
        #'CKD Read I/Os' => '0',
        #'FB Accum Write Time' => '64',
        #'CKD Write I/Os' => '0',
        #'CKD KBs Written' => '0',
        #'PPRC Accum Send Time' => '0',
        #'FB KBs Read' => '0',
        #'Avg Resp Time' => '0.081529',
        #'CKD Accum Read Time' => '0',
        #'FB KBs Written' => '3328',
        #'Avg Xfer Size' => '4.239490',
        #'CKD Accum Write Time' => '0',
        #'FB Read I/Os' => '9',
        #'PPRC Send I/Os' => '0',
        #'Speed (Gbps)' => '4.0',
        #'PPRC Accum Recv Time' => '0',
        #'Interval Length' => '300'
        ## fake
        #$var->{"SFP Tx Power"} = "";
        #$var->{"SFP Rx Power"} = "";
        ##
        if ( exists $var->{'Port ID'} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{'Port ID'}) );
          foreach my $metric (keys %{$var}){
            my $const = 1;
            my $rounded = 0;
            if (defined $convert_data{$metric} && Xormon::isdigit($var->{$metric})){
              if ($convert_data{$metric} =~ m/data_rate|data_read|data_write/){
                $const = 1000;
              }
              if ($convert_data{$metric} =~ m/resp_t/){
                $rounded = 3;
              }
              $data_out{$st_type}{$section}{$id}{$timestamp}{$convert_data{$metric}} = Xormon::round($var->{$metric} * $const,$rounded);
            }
            #else{
            #  if (defined $convert_data{$metric} && $convert_data{$metric} =~ m/^sfp_/){
            #    $data_out{$st_type}{$section}{$id}{$timestamp}{$convert_data{$metric}} = int(rand(5 + 20 + 1)) - 20;
            #  }
            #}
          }
        }
      }
    }

    ### RANK
    $section = "rank";
    if ( exists $data_in->{$timestamp}{$section} ) {
      ### rank
      my %convert_data;
      $convert_data{"Read I/O Rate"} = "read_io";
      $convert_data{"Write I/O Rate"} = "write_io";
      $convert_data{"Read Data Rate"} = "read";
      $convert_data{"Write Data Rate"} = "write";
      $convert_data{"Avg Read Resp Time"} = "resp_t_r";
      $convert_data{"Avg Write Resp Time"} = "resp_t_w";
      $convert_data{"Interval Length"} = "step";
      ###
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{$section} } ) {
        my $var = $data_in->{$timestamp}{$section}{$line_idx};
        if ( exists $var->{'Rank ID'} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{'Rank ID'}) );
          foreach my $metric (keys %{$var}){
            my $const = 1;
            my $rounded = 0;
            if (defined $convert_data{$metric} && Xormon::isdigit($var->{$metric})){
              if ($convert_data{$metric} =~ m/^read$|^write$/){
                $const = 1000;
              }
              if ($convert_data{$metric} =~ m/resp_t/){
                $rounded = 3;
              }
              $data_out{$st_type}{$section}{$id}{$timestamp}{$convert_data{$metric}} = Xormon::round($var->{$metric} * $const,$rounded);
            }
          }
        }
      }
    }
    ### VOLUME = Extent ## VOLUME is group of Extent ||| volume is volume
    $section = "volume";
    if ( exists $data_in->{$timestamp}{$section} ) {
      ###volume
      my %convert_data;
      $convert_data{"Non-seq Read I/Os"} = "non_seq_read_io";
      $convert_data{"Non-seq Write I/Os"} = "non_seq_write_io";
      $convert_data{"Seq Read I/Os"} = "seq_read_io";
      $convert_data{"Seq Write I/Os"} = "seq_write_io";
      $convert_data{"KBs Read"} = "read";
      $convert_data{"KBs Written"} = "write";
      $convert_data{"Accum Read Time"} = "resp_t_r";
      $convert_data{"Accum Write Time"} = "resp_t_w";
      $convert_data{"Backend Read Ops"} = "read_io_b";
      $convert_data{"Backend Write Ops"} = "write_io_b";
      $convert_data{"Backend KBs Read"} = "read_b";
      $convert_data{"Backend KBs Written"} = "write_b";
      $convert_data{"Backend Accum Read Time"} = "resp_t_r_b";
      $convert_data{"Backend Accum Write Time"} = "resp_t_w_b";
      $convert_data{"Read Hit Perc"} = "r_cache_hit";
      $convert_data{"Write Hit Perc"} = "w_cache_hit";
      $convert_data{"Pool ID"} = "pool_id";
      $convert_data{"Interval Length"} = "step";
      $convert_data{"Avg Resp Time"} = "resp_t";
      foreach my $line_idx ( sort { $a <=> $b } keys %{ $data_in->{$timestamp}{$section} } ) {
        my $var = $data_in->{$timestamp}{$section}{$line_idx};
        if ( exists $var->{'Volume ID'} ) {
          my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{'Volume ID'}) );
          foreach my $metric (keys %{$var}){
            my $const = 1;
            my $rounded = 0;
            if ($metric eq "Pool ID" && defined $var->{$metric} && $var->{$metric} ne "" && defined $convert_data{$metric}){
              if (defined $var->{$metric} && $var->{$metric} =~ m/\/P/){
                $var->{$metric} =~ s/^.*\/P//;
                if (Xormon::isdigit($var->{$metric})){
                  $data_out{$st_type}{$section}{$id}{$timestamp}{$convert_data{$metric}} = $var->{$metric};
                  next;
                }
              }
            }
            if (defined $convert_data{$metric} && Xormon::isdigit($var->{$metric})){
              if ($convert_data{$metric} =~ m/resp_t/){
                $rounded = 3;
              }
              if ($convert_data{$metric} =~ m/^read$|^write$|^read_b$|^write_b$|^data_rate$/){
                $const = 1000;
              }
              $data_out{$st_type}{$section}{$id}{$timestamp}{$convert_data{$metric}} = Xormon::round($var->{$metric} * $const,$rounded);
            }
          }
        }
      }
    }
  }
  ### pprc metrics convert from absolute data to gauge
  my $section = "port";
  foreach my $id (keys %{$data_out{$st_type}{$section}}){
    foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$id}}){
      my @weighted_avg = ();
      my $step = $data_out{$st_type}{$section}{$id}{$timestamp}{step};
      if (!Xormon::isdigit($step) || $step == 0){next;}
      my $pprc_rio = $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_read_io"};
      my $pprc_rt_r = $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_r"};
      if (Xormon::isdigit($pprc_rt_r) && Xormon::isdigit($pprc_rio)){
        if ($pprc_rio != 0){
          $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_r"} = Xormon::round($pprc_rt_r / $pprc_rio * 1000 ,3);
        }
        else{
          $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_r"} = 0;
        }
        my %hash;
        $hash{count} = $pprc_rio;
        $hash{value} = $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_r"};
        push(@weighted_avg,\%hash);
      }
      my $pprc_wio = $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_write_io"};
      my $pprc_rt_w = $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_w"};
      if (Xormon::isdigit($pprc_rt_w) && Xormon::isdigit($pprc_wio)){
        if ($pprc_wio != 0){
          $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_w"} = Xormon::round($pprc_rt_w / $pprc_wio * 1000 ,3);
        }
        else{
          $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_w"} = 0;
        }
        my %hash;
        $hash{count} = $pprc_wio;
        $hash{value} = $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_w"};
        push(@weighted_avg,\%hash);
      }

      my $io_rate = $data_out{$st_type}{$section}{$id}{$timestamp}{"io_rate"};
      my $data_rate = $data_out{$st_type}{$section}{$id}{$timestamp}{"data_rate"};
      if (Xormon::isdigit($io_rate) && Xormon::isdigit($data_rate)){
        if ($io_rate == 0){
          $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = 0;
        }
        else{
          $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = Xormon::round($data_rate / $io_rate,0);
        }
      }
      $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_io_rate"} = get_metrics_sum("pprc_read_io","pprc_write_io",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_data_rate"} = get_metrics_sum("pprc_data_read","pprc_data_write",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t"} = Xormon::calculate_weighted_avg(\@weighted_avg);
      #absolute to gauge
      foreach my $metric (keys %{$data_out{$st_type}{$section}{$id}{$timestamp}}){
        my $denominator = 0;
        if ($metric =~ m/resp_t/){
          $denominator = 3;
        }
        if ($metric =~ m/pprc_/){
          if (!Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$metric})){
            if ($metric eq "pprc_resp_t" && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_w"}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{"pprc_resp_t_r"})){
              $data_out{$st_type}{$section}{$id}{$timestamp}{$metric} = 0;
              next;
            }
          }
          $data_out{$st_type}{$section}{$id}{$timestamp}{$metric} = Xormon::round($data_out{$st_type}{$section}{$id}{$timestamp}{$metric} / $step,$denominator);
        }
      }
      #print Dumper \@weighted_avg;
      ###
      delete $data_out{$st_type}{$section}{$id}{$timestamp}{step};
    }
  }
  $section = "rank";
  foreach my $id (keys %{$data_out{$st_type}{$section}}){
    foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$id}}){
      my @weighted_avg = ();
      my $step = $data_out{$st_type}{$section}{$id}{$timestamp}{step};
      if (!Xormon::isdigit($step) || $step == 0){next;}
      my $read_io = $data_out{$st_type}{$section}{$id}{$timestamp}{"read_io"};
      my $resp_t_r = $data_out{$st_type}{$section}{$id}{$timestamp}{"resp_t_r"};
      if (Xormon::isdigit($read_io) && Xormon::isdigit($resp_t_r)){
        my %hash;
        $hash{count} = $read_io;
        $hash{value} = $resp_t_r;
        push(@weighted_avg,\%hash);
      }
      my $write_io = $data_out{$st_type}{$section}{$id}{$timestamp}{"write_io"};
      my $resp_t_w = $data_out{$st_type}{$section}{$id}{$timestamp}{"resp_t_w"};
      if (Xormon::isdigit($write_io) && Xormon::isdigit($resp_t_w)){
        my %hash;
        $hash{count} = $write_io;
        $hash{value} = $resp_t_w;
        push(@weighted_avg,\%hash);
      }
      $data_out{$st_type}{$section}{$id}{$timestamp}{"io_rate"} = get_metrics_sum("read_io","write_io",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"data_rate"} = get_metrics_sum("read","write",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"resp_t"} = Xormon::calculate_weighted_avg(\@weighted_avg);
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"io_rate","data_rate");
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_r"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"read_io","read");
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_w"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"write_io","write");
      #print Dumper \@weighted_avg;
      ###
      delete $data_out{$st_type}{$section}{$id}{$timestamp}{step};

      ### tier performance
      if (defined $capacity{tier}){
        my $section = "tier";
        foreach my $id (keys %{$capacity{tier}}){
          foreach my $metric (keys %{$capacity{tier}{$id}}){
            if (Xormon::isdigit($capacity{tier}{$id}{$metric})){
              $data_out{$st_type}{tier}{$id}{$timestamp}{$metric} = $capacity{tier}{$id}{$metric};
            }
          }
          ### calculate percent usage
          my $item_total = "capacity_total";
          my $item_used = "capacity_used";
          my $item_used_percent = "capacity_used_percent";
          if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_used})){
            if ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total} == 0){
              $data_out{$st_type}{$section}{$id}{$timestamp}{$item_used_percent} = 0;
            }
            else{
              my $pom = ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_used} / $data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) * 100;
              $data_out{$st_type}{$section}{$id}{$timestamp}{$item_used_percent} = Xormon::round($pom,2);
            }
          }
        }
        #print Dumper \$data_out{$st_type}{$section};
      }
    }
  }
  $section = "volume";
  foreach my $id (keys %{$data_out{$st_type}{$section}}){
    foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$id}}){
      my @weighted_avg = ();
      my $step = $data_out{$st_type}{$section}{$id}{$timestamp}{step};
      if (!Xormon::isdigit($step) || $step == 0){next;}
      $data_out{$st_type}{$section}{$id}{$timestamp}{"read_io"} = get_metrics_sum("non_seq_read_io","seq_read_io",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"write_io"} = get_metrics_sum("non_seq_write_io","seq_write_io",$data_out{$st_type}{$section}{$id}{$timestamp});

      my %metrics;
      $metrics{"resp_t_r"} = "read_io";
      $metrics{"resp_t_w"} = "write_io";
      $metrics{"resp_t_r_b"} = "read_io_b";
      $metrics{"resp_t_w_b"} = "write_io_b";
      foreach my $metric (keys %metrics){
        if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$metric}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$metrics{$metric}})){
          if ($data_out{$st_type}{$section}{$id}{$timestamp}{$metrics{$metric}} == 0){
            $data_out{$st_type}{$section}{$id}{$timestamp}{$metric} = 0;
          }
          else{
            $data_out{$st_type}{$section}{$id}{$timestamp}{$metric} = Xormon::round($data_out{$st_type}{$section}{$id}{$timestamp}{$metric} / $data_out{$st_type}{$section}{$id}{$timestamp}{$metrics{$metric}},3);
          }
        }
      }
      ### write and read is absolute must be convert to gauge
      my @metrics = ("read","write","read_b","write_b", "read_io", "write_io", "write_io_b", "read_io_b");
      foreach my $metric (@metrics){
        if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$metric})){
          $data_out{$st_type}{$section}{$id}{$timestamp}{$metric} = Xormon::round($data_out{$st_type}{$section}{$id}{$timestamp}{$metric} / $step,0);
        }
      }
      $data_out{$st_type}{$section}{$id}{$timestamp}{"io_rate"} = get_metrics_sum("read_io","write_io",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"data_rate"} = get_metrics_sum("read","write",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"data_rate_b"} = get_metrics_sum("read_b","write_b",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"io_rate_b"} = get_metrics_sum("read_io_b","write_io_b",$data_out{$st_type}{$section}{$id}{$timestamp});
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"io_rate","data_rate");
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_r"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"read_io","read");
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_w"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"write_io","write");
      ### resp_t_b
      my $value = $data_out{$st_type}{$section}{$id}{$timestamp}{"resp_t_r_b"};
      my $count = $data_out{$st_type}{$section}{$id}{$timestamp}{"read_io_b"};
      if (Xormon::isdigit($value) && Xormon::isdigit($count)){
        my %hash;
        $hash{count} = $count;
        $hash{value} = $value;
        push(@weighted_avg,\%hash);
      }
      $value = $data_out{$st_type}{$section}{$id}{$timestamp}{"resp_t_w_b"};
      $count = $data_out{$st_type}{$section}{$id}{$timestamp}{"write_io_b"};
      if (Xormon::isdigit($value) && Xormon::isdigit($count)){
        my %hash;
        $hash{count} = $count;
        $hash{value} = $value;
        push(@weighted_avg,\%hash);
      }
      $data_out{$st_type}{$section}{$id}{$timestamp}{"resp_t_b"} = Xormon::calculate_weighted_avg(\@weighted_avg);
      ###
      #print Dumper \$data_out{$st_type}{$section}{$id};
      if ( exists $data_out{$st_type}{$section}{$id}{$timestamp}{"pool_id"}) {
        my $pool_id_raw = $data_out{$st_type}{$section}{$id}{$timestamp}{"pool_id"};
        my $pool_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$pool_id_raw) );
        push( @{ $data_out{$st_type}{pool}{$pool_id}{$timestamp}{volumes} }, $id );
      }
      #print Dumper \@weighted_avg;
      ###
      @metrics = ("step", "non_seq_read_io", "seq_read_io","non_seq_write_io", "seq_write_io", "pool_id");
      foreach my $metric (@metrics){
        delete $data_out{$st_type}{$section}{$id}{$timestamp}{$metric};
      }
      #capacity
      if (defined $capacity{$section} && defined $capacity{$section}{$id}){
        foreach my $item (keys %{$capacity{$section}{$id}}){
          $data_out{$st_type}{$section}{$id}{$timestamp}{$item} = $capacity{$section}{$id}{$item};
        }
      }
    }
  }
  #
  # POOL
  #
  $section = "pool";
  my $subsystem = "volume";
  my @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate","read_io_b","write_io_b","io_rate_b","data_rate_b","read_b","write_b");
  my @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' }, { count_key => 'read_io_b', value_key => 'resp_t_r_b' }, { count_key => 'write_io_b', value_key => 'resp_t_w_b' }, { count_key => 'io_rate_b', value_key => 'resp_t_b' } );
  foreach my $id (keys %{$data_out{$st_type}{$section}}){
    foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$id}}){
      my $values2avg;
      my $values2weighted_avg;
      if (!defined $data_out{$st_type}{$section}{$id}{$timestamp}{volumes}){next;}
      foreach my $volume_id (@{$data_out{$st_type}{$section}{$id}{$timestamp}{volumes}}){
        foreach my $met_act ( @met_aggregate ) {
          if ( defined $data_out{$st_type}{$subsystem}{$volume_id} && defined $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp} && Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act})) {
            if ( Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$met_act})) {
              $data_out{$st_type}{$section}{$id}{$timestamp}{$met_act} += $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act};
            }
            else {
              $data_out{$st_type}{$section}{$id}{$timestamp}{$met_act} = $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act};
            }
          }
        }
        foreach my $met_act ( @met_weighted_avg ) {
          if ( exists $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
            push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
          }
        }
      }
      # calculate weighted avg
      foreach my $met_act ( @met_weighted_avg ) {
        if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
          my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
          #print "$met_act->{value_key} = $value\n";
          if ( defined $value ) { $data_out{$st_type}{$section}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
        }
      }
      ## capacity
      if (defined $capacity{$section} && defined $capacity{$section}{$id}){
        foreach my $item (keys %{$capacity{$section}{$id}}){
          $data_out{$st_type}{$section}{$id}{$timestamp}{$item} = $capacity{$section}{$id}{$item};
        }
        ### calculate percent usage
        my $item_total = "capacity_total";
        my $item_used = "capacity_used";
        my $item_used_percent = "capacity_used_percent";
        if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_used})){
          if ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total} == 0){
            $data_out{$st_type}{$section}{$id}{$timestamp}{$item_used_percent} = 0;
          }
          else{
            my $pom = ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_used} / $data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) * 100;
            $data_out{$st_type}{$section}{$id}{$timestamp}{$item_used_percent} = Xormon::round($pom,2);
          }
        }
        if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_total}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used})){
          if ($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_total} == 0){
            $data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used_percent} = 0;
          }
          else{
            my $pom = ($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used} / $data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_total}) * 100;
            $data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used_percent} = Xormon::round($pom,2);
          }
        }
        ### calculate oversubscription
        if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{virtual_capacity_total}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total})){
          $data_out{$st_type}{$section}{$id}{$timestamp}{capacity_oversubscr} = $data_out{$st_type}{$section}{$id}{$timestamp}{virtual_capacity_total} - $data_out{$st_type}{$section}{$id}{$timestamp}{$item_total};
          if ($data_out{$st_type}{$section}{$id}{$timestamp}{capacity_oversubscr} < 0){
            $data_out{$st_type}{$section}{$id}{$timestamp}{capacity_oversubscr} = 0;
            $data_out{$st_type}{$section}{$id}{$timestamp}{capacity_oversubscr_percent} = 0;
          }
          elsif ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total} > 0){
            $data_out{$st_type}{$section}{$id}{$timestamp}{capacity_oversubscr_percent} = Xormon::round(($data_out{$st_type}{$section}{$id}{$timestamp}{virtual_capacity_total} / $data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) * 100, 0);
          }
        }
      }
      #print Dumper \$values2weighted_avg;
      #block_size
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"io_rate","data_rate");
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_r"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"read_io","read");
      $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_w"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"write_io","write");
      delete $data_out{$st_type}{$section}{$id}{$timestamp}{volumes};
    }
  }
  $section = "host";
  @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate");
  @met_weighted_avg = ( { count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' } );
  #print Dumper \%hosts;
  if (defined $hosts{$section}){
    foreach my $id (keys %{$hosts{$section}}){
      my $values2avg;
      my $values2weighted_avg;
      if (!defined $hosts{$section}{$id}{volumes}){next;}
      foreach my $volume_id (@{$hosts{$section}{$id}{volumes}}){
        if (defined $data_out{$st_type}{$subsystem}{$volume_id}){
          foreach my $timestamp (keys %{$data_out{$st_type}{$subsystem}{$volume_id}}){
            foreach my $met_act ( @met_aggregate ) {
              if (Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act})){
                if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$met_act})){
                  $data_out{$st_type}{$section}{$id}{$timestamp}{$met_act} += $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act};
                }
                else{
                  $data_out{$st_type}{$section}{$id}{$timestamp}{$met_act} = $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act};
                }
              }
            }
            foreach my $met_act ( @met_weighted_avg ) {
              if ( exists $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{count_key} } && exists $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{value_key} } ) {
                push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{count_key} }, value => $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{value_key} } } );
              }
            }
          }
        }
      }
      # calculate weighted avg
      #print Dumper \$hosts{$section}{$id}{volumes};
      #print Dumper \$values2weighted_avg;
      foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$id}}){
        foreach my $met_act ( @met_weighted_avg ) {
          if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
            my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
            if ( defined $value ) { $data_out{$st_type}{$section}{$id}{$timestamp}{ $met_act->{value_key} } = $value; }
          }
        }
        ### block size
        $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"io_rate","data_rate");
        $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_r"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"read_io","read");
        $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_w"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"write_io","write");
      }
    }
  }

  $section = "device";
  @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate","capacity_total","capacity_used","capacity_free","virtual_capacity_total","logical_capacity_total","logical_capacity_used","logical_capacity_free");
  my $values2avg;
  my $values2weighted_avg;
  foreach my $pool (keys %{$data_out{$st_type}{"pool"}}){
    foreach my $timestamp (keys %{$data_out{$st_type}{pool}{$pool}}){
      foreach my $met_act ( @met_aggregate ) {
        if (Xormon::isdigit($data_out{$st_type}{pool}{$pool}{$timestamp}{$met_act})){
          if (Xormon::isdigit($data_out{$st_type}{$section}{$cfg->{'hostcfg_id'}}{$timestamp}{$met_act})){
            $data_out{$st_type}{$section}{$cfg->{'hostcfg_id'}}{$timestamp}{$met_act} += $data_out{$st_type}{pool}{$pool}{$timestamp}{$met_act};
          }
          else{
            $data_out{$st_type}{$section}{$cfg->{'hostcfg_id'}}{$timestamp}{$met_act} = $data_out{$st_type}{pool}{$pool}{$timestamp}{$met_act};
          }
        }
      }
      foreach my $met_act ( @met_weighted_avg ) {
        if ( exists $data_out{$st_type}{pool}{$pool}{$timestamp}{ $met_act->{count_key} } && exists $data_out{$st_type}{pool}{$pool}{$timestamp}{ $met_act->{value_key} } ) {
          push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{$st_type}{pool}{$pool}{$timestamp}{ $met_act->{count_key} }, value => $data_out{$st_type}{pool}{$pool}{$timestamp}{ $met_act->{value_key} } } );
        }
      }
    }
  }
  foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$cfg->{'hostcfg_id'}}}){
    foreach my $met_act ( @met_weighted_avg ) {
      if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
        my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
        if ( defined $value ) { $data_out{$st_type}{$section}{$cfg->{'hostcfg_id'}}{$timestamp}{ $met_act->{value_key} } = $value; }
      }
    }

    ### calculate percent usage
    my $item_total = "capacity_total";
    my $item_used = "capacity_used";
    my $item_used_percent = "capacity_used_percent";
    my $id = $cfg->{'hostcfg_id'};
    if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{$item_used})){
      if ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_total} == 0){
        $data_out{$st_type}{$section}{$id}{$timestamp}{$item_used_percent} = 0;
      }
      else{
        my $pom = ($data_out{$st_type}{$section}{$id}{$timestamp}{$item_used} / $data_out{$st_type}{$section}{$id}{$timestamp}{$item_total}) * 100;
        $data_out{$st_type}{$section}{$id}{$timestamp}{$item_used_percent} = Xormon::round($pom,2);
      }
    }
    ### logical capacity percent
    if (Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_total}) && Xormon::isdigit($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used})){
      if ($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_total} > 0){
        $data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used_percent} = Xormon::round(($data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_used} / $data_out{$st_type}{$section}{$id}{$timestamp}{logical_capacity_total}) * 100, 2);
      }
    }
    ### block size
    $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"io_rate","data_rate");
    $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_r"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"read_io","read");
    $data_out{$st_type}{$section}{$id}{$timestamp}{"block_size_w"} = calculate_block_size($data_out{$st_type}{$section}{$id}{$timestamp},"write_io","write");
  }
  ### create volume section
  @met_aggregate    = ("io_rate","read_io","write_io","read","write","data_rate","read_io_b","write_io_b","io_rate_b","data_rate_b","read_b","write_b", "capacity_total","capacity_used","capacity_free","logical_capacity_total","logical_capacity_used","logical_capacity_free");
  @met_weighted_avg = ( { count_key => 'cache', value_key => 'r_cache_hit' },{ count_key => 'cache', value_key => 'w_cache_hit' },{ count_key => 'read_io', value_key => 'resp_t_r' }, { count_key => 'write_io', value_key => 'resp_t_w' }, { count_key => 'io_rate', value_key => 'resp_t' }, { count_key => 'read_io_b', value_key => 'resp_t_r_b' }, { count_key => 'write_io_b', value_key => 'resp_t_w_b' }, { count_key => 'io_rate_b', value_key => 'resp_t_b' } );
  $section = "volume";
  $subsystem = "volume_group";
  foreach my $volume (keys %{$volumes{$subsystem}}){
    my $values2avg;
    my $values2weighted_avg;
    my $volume_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$subsystem.$volume) );
    foreach my $extent (@{$volumes{$subsystem}{$volume}}){
      #print Dumper \$data_out{$st_type}{$section}{$extent};
      if (!defined $data_out{$st_type}{$section}{$extent}){next;}
      foreach my $timestamp (keys %{$data_out{$st_type}{$section}{$extent}}){
        foreach my $met_act ( @met_aggregate ) {
          if (Xormon::isdigit($data_out{$st_type}{$section}{$extent}{$timestamp}{$met_act})){
            if (Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act})){
              $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act} += $data_out{$st_type}{$section}{$extent}{$timestamp}{$met_act};
            }
            else{
              $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{$met_act} = $data_out{$st_type}{$section}{$extent}{$timestamp}{$met_act};
            }
          }
        }
        # add value 1 for cache_hit calculate
        $data_out{$st_type}{$section}{$extent}{$timestamp}{cache} = 1;
        foreach my $met_act ( @met_weighted_avg ) {
          if ( exists $data_out{$st_type}{$section}{$extent}{$timestamp}{ $met_act->{count_key} } && exists $data_out{$st_type}{$section}{$extent}{$timestamp}{ $met_act->{value_key} } ) {
            push(@{ $values2weighted_avg->{ $met_act->{value_key} } }, { count => $data_out{$st_type}{$section}{$extent}{$timestamp}{ $met_act->{count_key} }, value => $data_out{$st_type}{$section}{$extent}{$timestamp}{ $met_act->{value_key} } } );
          }
        }
      }
    }
    #print Dumper \$values2weighted_avg;
    foreach my $timestamp (keys %{$data_out{$st_type}{$subsystem}{$volume_id}}){
      foreach my $met_act ( @met_weighted_avg ) {
        if ( exists $values2weighted_avg->{ $met_act->{value_key} } ) {
          #print Dumper \$met_act;
          my $value = Xormon::calculate_weighted_avg($values2weighted_avg->{ $met_act->{value_key} });
          if ( defined $value ) { $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{ $met_act->{value_key} } = $value; }
        }
      }
      ### block size
      $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{"block_size"} = calculate_block_size($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp},"io_rate","data_rate");
      $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{"block_size_r"} = calculate_block_size($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp},"read_io","read");
      $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{"block_size_w"} = calculate_block_size($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp},"write_io","write");
      if (Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{capacity_total}) && Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{capacity_used})){
        if ($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{capacity_total} > 0){
          $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{capacity_used_percent} = Xormon::round(($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{capacity_used} / $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{capacity_total}) * 100, 2);
        }
      }
      if (Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{logical_capacity_total}) && Xormon::isdigit($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{logical_capacity_used})){
        if ($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{logical_capacity_total} > 0){
          $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{logical_capacity_used_percent} = Xormon::round(($data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{logical_capacity_used} / $data_out{$st_type}{$subsystem}{$volume_id}{$timestamp}{logical_capacity_total}) * 100, 2);
        }
      }
      #print Dumper \$data_out{$st_type}{$subsystem}{$volume_id}{$timestamp};
    }
  }
  return \%data_out;
}


sub get_metrics_sum{
  my $item1 = shift;
  my $item2 = shift;
  my $data_tmp = shift;
  my %data = %{$data_tmp};
  my $value1 = $data{$item1};
  my $value2 = $data{$item2};

  if (Xormon::isdigit($value2)){
    if (Xormon::isdigit($value1)){
      return ($value2 + $value1);
    }
    else{
      return $value2;
    }
  }
  elsif(Xormon::isdigit($value1)){
    return $value1;
  }
  return "";

}

sub parse_conf {
  my $conf_file = shift;

  open( IN, "<$conf_file" ) || $logger->error( "Couldn't open file $conf_file $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  my @lines = <IN>;
  close(IN);

  my %data_in;
  my $section    = "";
  my $act_header = "";

  my $line_idx = 0;
  foreach my $line (@lines) {
    chomp $line;
    $line_idx++;

    $line =~ s/^\s+//g;
    $line =~ s/\s+$//g;
    if ($line eq ""){$section = ""; $act_header = "";next;}

    if ( $line =~ m/^----------/ )          { next; }
    if ( $line =~ m/Port Level Configuration/ )   { $section = "port";      next; }
    if ( $line =~ m/Rank Level Configuration/)    { $section = "rank";      next;}
    if ( $line =~ m/Volume Level Configuration/)    { $section = "volume";      next;}
    if ( $line =~ m/Pool Level Configuration/)       { $section    = "pool"; next;}
    if ( $line =~ m/Host Level Configuration/)       { $section    = "host"; next;}
    if ( $line =~ m/Storage Image Level Configuration/) {$section = "device"; next;}
    if ( $line =~ m/ Level Configuration/){
      $section = $line;
      $section =~ s/ Level Configuration//g;
      next;
    }
    if ($section =~ m/^[A-Z]/){ ### hs
      if ($line =~ m/State|Accstate|Datastate/){
        $act_header = $line;
        next;
      }
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }
    # main cfg, Configuration Data
    if ( $section eq "device" ) {
      if ($line =~ m/^Name,ID,Storage Unit/){
        $act_header = $line;
        next;
      }
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }

    # Pool Level Configuration
    if ( $section eq "pool" ) {
      # parse header
      if ( $line =~ m/^Pool Name,Pool ID,/ ) {
        $act_header = $line;
        next;
      }
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }

    # Volume Level Configuration
    if ( $section eq "volume" ) {
      # parse header
      if ( $line =~ m/^Volume ID,/ ) {
        $act_header = $line;
        next;
      }
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $line =~ s/^0x//;
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }

    # Port Level Configuration
    if ( $section eq "port" ) {
      # parse header
      if ( $line =~ m/^Port ID,Location,Type/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $line =~ s/^0x//;
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }
    if ( $section eq "rank" ) {
      # parse header
      if ( $line =~ m/^Rank ID,Pool ID/ ) {
        $act_header = $line;
        next;
      }
      # parse data lines
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $line =~ s/^0x//;
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }
    # Host Level Configuration
    if ( $section eq "host" ) {
      # parse header
      if ( $line =~ m/^host_id,id,name,/ ) {
        $act_header = $line;
        next;
      }
      if (defined $section && $section ne "" && defined $act_header && $act_header ne ""){
        $line =~ s/^0x//;
        $data_in{$section}{$line_idx} = Xormon::parse_CSV_line_by_header(",",$act_header,$line);
      }
    }

  }
  return \%data_in;
}

sub get_capacity_pool{
  my $data_tmp = shift;
  my $capacity = shift;
  my %data = %{$data_tmp};
  if (!defined $data{"extsize"} && !Xormon::isdigit($data{$capacity})){return "";}
  if ($data{"extsize"} =~ m/MiB|GiB/ ){
    $data{"extsize"} =~ s/$&//g;
    if (Xormon::isdigit($data{extsize})){
      return int(Xormon::returnBytes($data{$capacity} * $data{"extsize"},$&));
    }
  }
  if ($data{"extsize"} =~ m/cyl/ ){
    $data{"extsize"} =~ s/$&//g;
    if (Xormon::isdigit($data{extsize})){
      return $data{$capacity} * $data{"extsize"} * 849960;
    }
  }
  return "";
}

sub send_conf {
  my $data = shift;
  my $data_perf = shift;
  my $conf = shift;

  my @architecture;
  my %conf;
  my @health_status;
  my @health_status_global;
  my $hs_global = "ok";
  my $hs_global_description = "";
  undef %capacity;
  undef %hosts;
  undef %volumes;
  #
  # DEVICE
  #
  # Architecture
  my %device_arch = (
    "item_id"    => $cfg->{'hostcfg_id'},
    "hostcfg_id" => $cfg->{'hostcfg_id'},
    "label"      => $cfg->{'hostalias'},
    "hw_type"    => $st_type,
    "subsystem"  => "device",
    "parents"    => []
  );
  push(@architecture, \%device_arch);

  ### health status
  foreach my $section (keys %{$data}){
    if ($section =~ m/^pool$|^volume$|^rank$|^host$|^port$|^device$|^RC Pair$|^RC Path$/){
      next;
    }
    foreach  (sort keys %{$data->{$section}}){
      # health state
      my $var = $data->{$section}{$_};
      if ((exists $var->{"State"} || exists $var->{"Accstate"} || exists $var->{"Datastate"})){
        if (!defined $var->{"State"}){
          $var->{"State"} = $var->{"Accstate"};
        }
        if (!defined $var->{"Datastate"}){
          $var->{"Datastate"} = "";
        }
        my ( $description, $level1, $description2, $level2 ) = get_description_for_health_status( $section, $var->{"State"}, $var->{"Datastate"} );
        my %hs;
        my $id = "";
        if ($section eq "Array Site"){
          $id = $var->{"arsite"};
        }
        elsif ($section eq "Array"){
          $id = $var->{"Array ID"};
        }
        elsif ($section eq "Drive"){
          $id = $var->{"Drive ID"};
        }
        elsif ($section eq "Host Adapter"){
          $id = $var->{ID};
        }
        elsif ($section eq "Device Adapter"){
          $id = $var->{"DA ID"};
        }
        elsif ($section eq "Storage Enclosure"){
          $id = $var->{"Enclosure ID"};
        }
        if (!defined $id){next;}
        $hs{id} = $id;
        $hs{name} = $id;
        $hs{component} = lc($section);
        $hs{level1} = $level1;
        $hs{level2} = $level2;
        $hs{description1} = $description;
        $hs{description2} = $description2;
        if (($level1 eq "warning" || $level2 eq "warning") && ($level1 ne "error" && $level2 ne "error")){
          $hs_global = "warning";
          if ($level1 eq "warning"){
            $hs_global_description = $description;
          }
          else{
            $hs_global_description = $description2;
          }
        }
        if ($level1 eq "error" || $level2 eq "error"){
          $hs_global = "error";
          if ($level1 eq "error"){
            $hs_global_description = $description;
          }
          else{
            $hs_global_description = $description2;
          }
        }
        push(@health_status,\%hs);
      }
    }
  }

  #
  # POOL
  #
  my $section = "pool";
  if ( exists $data->{$section} ) {
    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      if ( exists $var->{"Pool Name"} && exists $var->{"Pool ID"}) {
        $var->{"Pool ID"} =~ s/P//g;
        if (!Xormon::isdigit($var->{"Pool ID"})){next;}
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$var->{"Pool ID"}) );
        #if (!defined $data_perf->{$st_type}{$section}{$id}){$logger->error("item does not exist in perf data $section : $id"); next;}
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{"Pool Name"},
          "hw_type"    => "$st_type",
          "subsystem"  => $section,
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        if (Xormon::isdigit($var->{"Total Logical Capacity TiB"})){
          $capacity{$section}{$id}{logical_capacity_total} = int(Xormon::returnBytes($var->{"Total Logical Capacity TiB"},"TiB"));
        }
        if (Xormon::isdigit($var->{"Used Logical Capacity TiB"})){
          $capacity{$section}{$id}{logical_capacity_used} = int(Xormon::returnBytes($var->{"Used Logical Capacity TiB"},"TiB"));
        }
        if (Xormon::isdigit($capacity{$section}{$id}{logical_capacity_total}) && Xormon::isdigit($capacity{$section}{$id}{logical_capacity_used})){
          $capacity{$section}{$id}{logical_capacity_free} = $capacity{$section}{$id}{logical_capacity_total} - $capacity{$section}{$id}{logical_capacity_used};
        }
        if (Xormon::isdigit($var->{"Total Physical Capacity TiB"})){
          $capacity{$section}{$id}{capacity_total} = int(Xormon::returnBytes($var->{"Total Physical Capacity TiB"},"TiB"));
        }
        if (Xormon::isdigit($var->{"Used Physical Capacity TiB"})){
          $capacity{$section}{$id}{capacity_used} = int(Xormon::returnBytes($var->{"Used Physical Capacity TiB"},"TiB"));
        }
        if (Xormon::isdigit($capacity{$section}{$id}{capacity_total}) && Xormon::isdigit($capacity{$section}{$id}{capacity_used})){
          $capacity{$section}{$id}{capacity_free} = $capacity{$section}{$id}{capacity_total} - $capacity{$section}{$id}{capacity_used};
        }
        if (Xormon::isdigit($var->{"Provisioned Capacity TiB"})){
          $capacity{$section}{$id}{virtual_capacity_total} = int(Xormon::returnBytes($var->{"Provisioned Capacity TiB"},"TiB"));
        }
        if (Xormon::isdigit($var->{"Compression Ratio"})){
          $capacity{$section}{$id}{compression_ratio} = $var->{"Compression Ratio"};
        }
        push(@architecture, \%arch);
      }
    }
  }


  #
  # PORT
  #
  $section  = "port";
  if ( exists $data->{$section} ) {

    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      if ( exists $var->{"Port ID"} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{"Port ID"}) );
        #if (!defined $data_perf->{$st_type}{$section}{$id}){$logger->error("item does not exist in perf data $section : $id"); next;}
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{"Port ID"},
          "hw_type"    => $st_type,
          "subsystem"  => $section,
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        if (exists $var->{"WWPN"}){
          $var->{"WWPN"} =~ s/^0x//;
          $arch{wwn} = Xormon::formatWWN($var->{"WWPN"});
          $conf{$id}{wwn} = $var->{"WWPN"};
        }
        # health state
        if (exists $var->{"State"}){
          my ( $description, $level1, $description2, $level2 ) = get_description_for_health_status( $section, $var->{"State"}, "" );
          my %hs;
          $hs{id} = "0x" . $var->{"Port ID"};
          $hs{name} = "0x" . $var->{"Port ID"};
          $hs{component} = "port";
          $hs{level1} = $level1;
          $hs{level2} = $level2;
          $hs{description1} = $description;
          $hs{description2} = $description2;
          if (($level1 eq "warning" || $level2 eq "warning") && ($level1 ne "error" && $level2 ne "error")){
            $hs_global = "warning";
            if ($level1 eq "warning"){
              $hs_global_description = $description;
            }
            else{
              $hs_global_description = $description2;
            }
          }
          if ($level1 eq "error" || $level2 eq "error"){
            $hs_global = "error";
            if ($level1 eq "error"){
              $hs_global_description = $description;
            }
            else{
              $hs_global_description = $description2;
            }
          }
          push(@health_status,\%hs);
        }

        push(@architecture, \%arch);
      }
    }
  }
  # RANK
  $section = "rank";
  if ( exists $data->{$section} ) {

    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      if ( exists $var->{"Rank ID"} ) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{"Rank ID"}) );
        #if (!defined $data_perf->{$st_type}{$section}{$id}){$logger->error("item does not exist in perf data $section : $id"); next;}
        # mapping to pool (tier capacity)
        if (defined $var->{"Pool ID"} && $var->{"Pool ID"} ne ""){
          my (undef, $pool_id) = split("/",$var->{"Pool ID"});
          if (defined $pool_id){
            $pool_id =~ s/P//g;
            my $uid = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$pool_id) );
            if (defined $capacity{pool}{$uid} ){
              foreach my $key (keys %{$capacity{pool}{$uid}}){
                $capacity{rank}{$id}{$key} = $capacity{pool}{$uid}{$key};
              }
            }
          }
        }
        # Architecture
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{"Rank ID"},
          "hw_type"    => $st_type,
          "subsystem"  => $section,
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        push(@architecture, \%arch);
        # health state
        if (exists $var->{"State"}){
          my ( $description, $level1, $description2, $level2 ) = get_description_for_health_status( $section, $var->{"State"}, "" );
          my %hs;
          $hs{id} = "0x" . $var->{"Rank ID"};
          $hs{name} = "0x" . $var->{"Rank ID"};
          $hs{component} = $section;
          $hs{level1} = $level1;
          $hs{level2} = $level2;
          $hs{description1} = $description;
          $hs{description2} = $description2;
          if (($level1 eq "warning" || $level2 eq "warning") && ($level1 ne "error" && $level2 ne "error")){
            $hs_global = "warning";
            if ($level1 eq "warning"){
              $hs_global_description = $description;
            }
            else{
              $hs_global_description = $description2;
            }
          }
          if ($level1 eq "error" || $level2 eq "error"){
            $hs_global = "error";
            if ($level1 eq "error"){
              $hs_global_description = $description;
            }
            else{
              $hs_global_description = $description2;
            }
          }
          push(@health_status,\%hs);
        }
      }
    }
  }
  $section = "Array";
  if (defined $data->{$section}){
    my %tiers;
    foreach (sort keys %{$data->{$section}}){
      my $var = $data->{$section}{$_};
      if (defined $var->{diskclass} && defined $var->{Rank} && $var->{diskclass} =~ m/Flash|SSD|High|CapFlash|ENT|NL|SATA/i){
        my (undef, $id) = split("/",$var->{Rank});
        if (defined $id){
          $id =~ s/R//g;
          if (!Xormon::isdigit($id)){next;}
          if ($id < 10){
            $id = "0$id";
          }
        }
        my $uid = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."rank".$id) );
        my @metrics = ("capacity_total","capacity_used","capacity_free");
        if (defined $capacity{rank}{$uid}){
          my $uid_tier = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."tier".$var->{diskclass}) );
          #if (!defined $data_perf->{$st_type}{$section}{$id}){$logger->error("item does not exist in perf data $section : $uid_tier"); next;}
          foreach my $metric (@metrics){
            if (Xormon::isdigit($capacity{rank}{$uid}{$metric})){
              if (Xormon::isdigit($capacity{tier}{$uid_tier}{$metric})){
                $capacity{tier}{$uid_tier}{$metric} += $capacity{rank}{$uid}{$metric};
              }
              else{
                $capacity{tier}{$uid_tier}{$metric} = $capacity{rank}{$uid}{$metric};
              }
            }
          }
          if (!defined $tiers{$var->{diskclass}}){
            # Architecture
            my %arch = (
              "item_id"    => $uid_tier,
              "label"      => $var->{diskclass},
              "hw_type"    => $st_type,
              "subsystem"  => "tier",
              "hostcfg_id" => $cfg->{'hostcfg_id'},
              "parents"    => [$cfg->{'hostcfg_id'}]
            );
            push(@architecture, \%arch);
            $tiers{$var->{diskclass}} = 1;
          }
        }
        #print Dumper \$capacity{rank}{$uid};
      }
    }
  }
  # VOLUME = Extent
  #
  $section = "volume";
  if ( exists $data->{$section} ) {
    my %vol_unique;
    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      if ( exists $var->{"Volume ID"} && exists $var->{"Volume Nickname"}) {
        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{"Volume ID"}) );
        #if (!defined $data_perf->{$st_type}{$section}{$id}){next;}
        #if (!defined $data_perf->{$st_type}{$section}{$id}){$logger->error("item does not exist in perf data $section : $id"); next;}
        # Architecture
        my $label = $var->{"Volume Nickname"} . " " . $var->{"Volume ID"};
        my %arch = (
          "item_id"    => $id,
          "label"      => $label,
          "hw_type"    => $st_type,
          "subsystem"  => $section,
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        $extens{$id} = $label;
        # parent is volume
        my $volume_uid = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group".$var->{"Volume Nickname"}) );
        #if (!defined $data_perf->{$st_type}{volume}{$volume_uid}){$logger->error("item does not exist in perf data $section : $id"); next;}
        push(@{ $arch{parents} }, $volume_uid);

        ### volume name for mapping extens
        push(@{$volumes{volume_group}{$var->{"Volume Nickname"}}},$id);
        my %arch2 = (
          "item_id"    => $volume_uid,
          "label"      => $var->{"Volume Nickname"},
          "hw_type"    => $st_type,
          "subsystem"  => "volume_group",
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}]
        );
        if ( exists $var->{'Pool ID'} && $var->{'Pool ID'} =~ m/\/P/) {
          $var->{'Pool ID'} =~ s/^.*\/P//;
          if (defined $var->{'Pool ID'} ){
            push(@{ $arch{parents} }, lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."pool".$var->{'Pool ID'}) ));
          }
        }
        if (exists $var->{'Volume Size'}){
          $capacity{$section}{$id}{capacity_total} = int(Xormon::returnBytes($var->{'Volume Size'},"GiB"));
        }
        if (Xormon::isdigit($var->{"Total Logical Capacity MiB"})){
          $capacity{$section}{$id}{logical_capacity_total} = int(Xormon::returnBytes($var->{"Total Logical Capacity MiB"},"MiB"));
        }
        if (Xormon::isdigit($var->{"Used Logical Capacity MiB"})){
          $capacity{$section}{$id}{logical_capacity_used} = int(Xormon::returnBytes($var->{"Used Logical Capacity MiB"},"MiB"));
        }
        if (Xormon::isdigit($capacity{$section}{$id}{logical_capacity_total}) && Xormon::isdigit($capacity{$section}{$id}{logical_capacity_used})){
          $capacity{$section}{$id}{logical_capacity_free} = $capacity{$section}{$id}{logical_capacity_total} - $capacity{$section}{$id}{logical_capacity_used};
          if ($capacity{$section}{$id}{logical_capacity_total} > 0){
            $capacity{$section}{$id}{logical_capacity_used_percent} = Xormon::round(($capacity{$section}{$id}{logical_capacity_used} / $capacity{$section}{$id}{logical_capacity_total}) * 100, 2);
          }
        }
        if (Xormon::isdigit($var->{"Used Physical Capacity MiB"})){
          $capacity{$section}{$id}{capacity_used} = int(Xormon::returnBytes($var->{"Used Physical Capacity MiB"},"MiB"));
        }
        if (Xormon::isdigit($capacity{$section}{$id}{capacity_total}) && Xormon::isdigit($capacity{$section}{$id}{capacity_used})){
          $capacity{$section}{$id}{capacity_free} = $capacity{$section}{$id}{capacity_total} - $capacity{$section}{$id}{capacity_used};
          if ($capacity{$section}{$id}{capacity_total} > 0){
            $capacity{$section}{$id}{capacity_used_percent} = Xormon::round(($capacity{$section}{$id}{capacity_used} / $capacity{$section}{$id}{capacity_total}) * 100, 2);
          }
        }
        if (exists $var->{"Volume UID"}){
          $conf{$id}{"lun_id"} = Xormon::formatWWN($var->{"Volume UID"});
          $arch{"wwn"} = Xormon::formatWWN($var->{"Volume UID"});
        }
        # health state
        if (exists $var->{"Datastate"} && exists $var->{"Accstate"}){
          my ( $description, $level1, $description2, $level2 ) = get_description_for_health_status( $section, $var->{"Accstate"}, $var->{"Datastate"} );
          my %hs;
          $hs{id} = "0x" . $var->{"Volume ID"};
          $hs{name} = $var->{"Volume Nickname"};
          $hs{component} = $section;
          $hs{level1} = $level1;
          $hs{level2} = $level2;
          $hs{description1} = $description;
          $hs{description2} = $description2;
          if (($level1 eq "warning" || $level2 eq "warning") && ($level1 ne "error" && $level2 ne "error")){
            $hs_global = "warning";
            if ($level1 eq "warning"){
              $hs_global_description = $description;
            }
            else{
              $hs_global_description = $description2;
            }
          }
          if ($level1 eq "error" || $level2 eq "error"){
            $hs_global = "error";
            if ($level1 eq "error"){
              $hs_global_description = $description;
            }
            else{
              $hs_global_description = $description2;
            }
          }
          push(@health_status,\%hs);
        }
        push(@architecture, \%arch);
        if (!defined $vol_unique{$volume_uid}){
          push(@architecture, \%arch2);
          $vol_unique{$volume_uid} = 1;
        }
      }
    }
  }
  #HOST
  $section = "host";
  if ( exists $data->{$section} ) {
    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      if ( exists $var->{"host_id"} && exists $var->{"Volume IDs"} && exists $var->{name}) {

        my $id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}.$section.$var->{"host_id"}) );
        #if (!defined $data_perf->{$st_type}{$section}{$id}){$logger->error("item does not exist in perf data $section : $id"); next;}
        my @vol_ids = split(" ",$var->{"Volume IDs"});
        foreach my $vol_id (@vol_ids){
          $vol_id =~ s/^0x//;
          my $volume_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$vol_id) );
          push(@{$hosts{$section}{$id}{volumes}},$volume_id);
        }
        my %arch = (
          "item_id"    => $id,
          "label"      => $var->{"name"},
          "hw_type"    => "$st_type",
          "subsystem"  => $section,
          "hostcfg_id" => $cfg->{'hostcfg_id'},
          "parents"    => [$cfg->{'hostcfg_id'}],
          "children"   => $hosts{$section}{$id}{volumes}
        );
        #### volume children
        #if (defined $var->{"Volume Names"}){
        #  my %vol_unique;
        #  my @vol_names = split(" ",$var->{"Volume Names"});
        #  foreach my $vol_name (@vol_names){
        #    if (defined $vol_unique{$vol_name}){next;}
        #    $vol_unique{$vol_name} = 1;
        #    my $volume_id = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume_group".$vol_name) );
        #    push(@{$arch{children}},$volume_id);
        #  }
        #}
        #print Dumper \%arch;
        push(@architecture, \%arch);
      }
    }
  }
  $section = "device";
  my %convert;
  $convert{"Name"} = "node_name";
  $convert{"Model"} = "model";
  $convert{"Code Level"} = "version";
  $convert{"ID"} = "id";
  $convert{"Storage Unit"} = "serial";
  $convert{"State"} = "state";
  if (exists $data->{$section}){
    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      foreach my $item (keys %convert){
        if (exists $var->{$item}){
          $conf{$cfg->{'hostcfg_id'}}{$convert{$item}} = $var->{$item};
        }
      }
    }
    if (exists $conf{$cfg->{'hostcfg_id'}}{"state"}){
      my ( $description, $level1, $description2, $level2 ) = get_description_for_health_status( $section, $conf{$cfg->{'hostcfg_id'}}{"state"}, "" );
      my %hs;
      my $id = $conf{$cfg->{'hostcfg_id'}}{id};
      my $name = $conf{$cfg->{'hostcfg_id'}}{node_name};
      if (!defined $id){$id = $cfg->{'hostalias'};}
      if (!defined $name ){$name = $id;}
      $hs{id} = $id;
      $hs{name} = $name;
      $hs{component} = $section;
      $hs{level1} = $level1;
      $hs{level2} = $level2;
      $hs{description1} = $description;
      $hs{description2} = $description2;
      if (($level1 eq "warning" || $level2 eq "warning") && ($level1 ne "error" && $level2 ne "error")){
        $hs_global = "warning";
        if ($level1 eq "warning"){
          $hs_global_description = $description;
        }
        else{
          $hs_global_description = $description2;
        }
      }
      if ($level1 eq "error" || $level2 eq "error"){
        $hs_global = "error";
        if ($level1 eq "error"){
          $hs_global_description = $description;
        }
        else{
          $hs_global_description = $description2;
        }
      }
      unshift(@health_status,\%hs);
    }
  }
  if ($conf{$cfg->{'hostcfg_id'}}{serial}){
    my ( undef, $serial_num ) = split( /-/, $conf{$cfg->{'hostcfg_id'}}{serial} );
    if ( defined $serial_num && $serial_num ne '' ) {
      $conf{$cfg->{'hostcfg_id'}}{serial} = $serial_num;
    }
  }
  #add ip_address
  my $ip_address = "";
  if (defined $cfg->{'hmc1'} && $cfg->{'hmc1'} ne ""){
    $ip_address = $cfg->{'hmc1'};
  }
  if (defined $cfg->{'hmc2'} && $cfg->{'hmc2'} ne ""){
    if ($ip_address ne "" && $ip_address ne $cfg->{'hmc2'}){
      $ip_address .= "," . $cfg->{'hmc2'};
    }
    else{
      $ip_address = $cfg->{'hmc2'};
    }
  }
  $conf{$cfg->{'hostcfg_id'}}{'ip_address'} = $ip_address;
  if (@health_status){
    $conf{$cfg->{'hostcfg_id'}}{components} = encode_json(\@health_status);
  }
  my %vm_status = (
    "item_id" => $cfg->{'hostcfg_id'},
    "status" => $hs_global,
    "data" => $hs_global_description
  );
  push(@health_status_global, \%vm_status);

  #### mirrors
  my %mirrors_uid;
  $section = "RC Pair";
  my %mirrors;
  my %group_hash_check;
  if (defined $data->{$section}){
    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      my $volume_source = "";
      my $storage_source = "";
      my $storage_target = "";
      my $volume_target = "";
      my $vol_name_source  = "";
      my $vol_name_target = "";
      my $type_state = "";
      my $severity = "ok";
      my $uid = "";
      my $group = "";
      my $source_id = "";
      my $target_id = "";
      my $role = "secondary";
      if (defined $var->{Src} && $var->{Src} !~ m/^$|^-$/){
        $var->{Src}   =~ s/^\s+|\s+$//g;
        ( $storage_source, $volume_source ) = split( "/", $var->{Src} );
        if ( !defined $volume_source ) {
          $volume_source = "";
        }
        else{
          $uid = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$volume_source) );
          if (defined $mirrors_uid{$uid}){
            my $scalar = join ', ', map { "$_ : $var->{$_}" } keys %{$var};
            #$logger->error("mirror is already defined");
            #$logger->error($mirrors_uid{$uid});
            #$logger->error($scalar);
            #next;
          }
          else{
            my $scalar = join ', ', map { "$_ : $var->{$_}" } keys %{$var};
            $mirrors_uid{$uid} = $scalar;
          }
          if (defined $extens{$uid}){
            $vol_name_source = $extens{$uid};
          }
          $volume_source = "0x$volume_source";
        }
        if (defined $storage_source){
          ( undef, $source_id ) = split( "-", $storage_source );
          if (!defined $source_id){$source_id = "N/A";}
          if (defined $conf{$cfg->{hostcfg_id}}->{id} && $conf{$cfg->{hostcfg_id}}{id} eq $storage_source){
            $storage_source = $conf{$cfg->{hostcfg_id}}{node_name};
          }
        }
      }
      if (defined $var->{Tgt} && $var->{Tgt} !~ m/^$|^-$/){
        $var->{Tgt}   =~ s/^\s+|\s+$//g;
        ( $storage_target, $volume_target ) = split( "/", $var->{Tgt} );
        if ( !defined $volume_target ) {
          $volume_target = "";
        }
        else{
          my $uid = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$volume_target) );
          if (defined $extens{$uid}){
            $vol_name_target = $extens{$uid};
          }
          $volume_target = "0x$volume_target";
        }
        if (defined $storage_target){
          ( undef, $target_id ) = split( "-", $storage_target );
          if (!defined $target_id){$target_id = "N/A";}
          if (defined $conf{$cfg->{hostcfg_id}}{id} && $conf{$cfg->{hostcfg_id}}{id} eq $storage_target){
            $storage_target = $conf{$cfg->{hostcfg_id}}{node_name};
          }
        }
      }
      if (defined $var->{State} && $var->{State} !~ m/^$|^-$/){
        $var->{State} =~ s/^\s+|\s+$//g;
        if ($var->{State} eq "Full Duplex"){
          $role = "primary";
        }
        $var->{State} =~ s/Target //g;
        $var->{State} =~ s/^\s+|\s+$//g;
        if ( $var->{State} =~ m/^Invalid State$|^Volume Inaccessible$/ ) {
          $severity = "error";
        }
        if ($var->{State} =~ m/^Suspended$|^Target Suspended$|^Validation Required$/){
          $severity = "ok";
        }
        $type_state = $var->{State};
        if (defined $var->{Type} && $var->{Type} !~ m/^$|^-$/){
          $type_state = $var->{Type} ." / ". $var->{State};
        }
      }
      if (defined $var->{SourceLSS}){
        if ($var->{SourceLSS} =~ m/^$|^-$/){
          $group = "N/A";
        }
        else{
          my ( $prefix, $postfix ) = split( "/", $var->{SourceLSS} );
          if ( defined $postfix ) {
            $group = $postfix;
          }
        }
      }
      if ($uid ne "" && $type_state ne ""){
        my %mirror_hash = (
          source_hostcfg_id       => $cfg->{'hostcfg_id'},
          source_vol_id           => $volume_source,
          target_vol_id           => $volume_target,
          target_vol_name         => $vol_name_target,
          source_vol_name         => $vol_name_source,
          system_name             => $storage_source,
          remote_system_name      => $storage_target,
          type_state              => $type_state,
          severity                => $severity,
          item_id                 => $uid,
          consistency_group_id    => "$group $source_id-$target_id",
          consistency_group_label => "$group $source_id-$target_id",
          role                    => $role
          # freeze_time?: number,
          # progress?: number,
        );
        if (!defined $group_hash_check{"$group $source_id-$target_id"}){
          my %group_hash = (
            consistency_group_id => "$group $source_id-$target_id",
            label => "$group $source_id-$target_id"
          );
          push(@{$mirrors{'consistencyGroups'} }, \%group_hash);
          $group_hash_check{"$group $source_id-$target_id"} = 1;
        }
        push(@{$mirrors{'mirrors'}},\%mirror_hash);
      }
    }
  }
  $section = "FlashCopy";
  my %snapshots;
  if (defined $data->{$section}){
    my %snapshot_status_map = (
      "Validation Required" => "warning",
      "Tgt Failed"          => "error",
      "Volume Inaccessible" => "error",
      "Invalid"             => "error"
    );
    foreach ( sort keys %{ $data->{$section} } ) {
      my $var = $data->{$section}{$_};
      my %snapshot_hash;
      if (defined $var->{Src} && $var->{Src} !~ m/^$|^-$/ && defined $var->{Tgt} && $var->{Tgt} !~ m/^$|^-$/){
        $var->{Src}   =~ s/^\s+|\s+$//g;
        ( undef, my $volume_source_id ) = split( "/", $var->{Src} );
        if ( !defined $volume_source_id ) {
          next;
        }
        $var->{Tgt}   =~ s/^\s+|\s+$//g;
        ( undef, my $volume_target_id ) = split( "/", $var->{Tgt} );
        if ( !defined $volume_target_id ) {
          next;
        }
        my $status_val = exists $var->{'State'} ? $var->{'State'} : undef;
        my $start_time = str2time($var->{'DateCreated'}) if exists $var->{'DateCreated'};
        $status_val =~ s/^\s+|\s+$//g if defined $status_val;
        $snapshot_hash{'source_item_id'} = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$volume_source_id) );
        $snapshot_hash{'target_item_id'} = lc( Xormon::create_hash_key($cfg->{'hostcfg_id'}."volume".$volume_target_id) );
        $snapshot_hash{'source_hostcfg_id'} = $cfg->{'hostcfg_id'};
        $snapshot_hash{'source_vol_id'} = "0x$volume_source_id";
        $snapshot_hash{'target_vol_id'} = "0x$volume_target_id";
        $snapshot_hash{'severity'} = (defined $status_val && exists $snapshot_status_map{$status_val}) ? $snapshot_status_map{$status_val} : 'ok';
        $snapshot_hash{'start_time'}        = $start_time * 1000 if Xormon::isdigit($start_time);
        push(@{$snapshots{'snapshots'}},\%snapshot_hash);

      }
    }
  }
  #save architecture
  my $rc_arch = $xormon->saveArchitecture(\@architecture);
  $logger->info("save architecture: $rc_arch");

  #save configuration
  #print Dumper \%conf;
  my $rc_conf = $xormon->saveConfJSON(\%conf);
  $logger->info("save conf: $rc_conf");

  my $rc = $xormon->saveStatus(\@health_status_global);
  $logger->info("save hs: $rc");
  #print Dumper \$capacity{tier};

  ## Save mirrors
  if (keys %mirrors){
    my $rc_mirror = $xormon->saveMirrors(\%mirrors);
    $logger->info("save mirror: $rc_mirror");
  }
  ## Save snapshots
  if (keys %snapshots){
    my $rc_snapshot = $xormon->saveSnapshots(\%snapshots);
    $logger->info("save snapshot: $rc_snapshot");
  }
  return 1;
}

sub connection_test{
  my $client = shift;
  my $cfg = shift;
  my $dscliPath = "/opt/ibm/dscli";
  my $test = Test->new($client);
  my @variables = ("hostcfg_id", "hostalias", "hmc1","hmc2", "devid", "apiUsername");
  foreach my $variable (@variables){
    unless ( exists $cfg->{$variable} ){
      $test->addSection("Validation of variables", 0 , "Cannot continue, $variable is not configured!");
      #return $test->genResult();
      return $test->stop();
    }
  }
  $test->addSection("Validation of variables", 1 , "");

  ### dscliPath check is installed
  if (exists $cfg->{dscliPath} && $cfg->{'dscliPath'} ne ""){
    $dscliPath = $cfg->{dscliPath};
  }
  if (!-f "$dscliPath/dscli"){
    $test->addSection("DSCLI install",0,"DSCLI binnary does not exist here : $dscliPath/dscli\nIf it is installed then configure proper path via form, param DSCLI path\n");
    return $test->stop();
  }
  else{
    $test->addSection("DSCLI install",1);
  }
  ### tcp test
  my %tcp_test;
  my $tcp_text = "";
  my $tcp_test = 1;
  push(@{$tcp_test{$cfg->{'hmc1'}}},1750);
  if (defined $cfg->{'hmc2'}){
    push(@{$tcp_test{$cfg->{'hmc2'}}},1750);
  }
  push(@{$tcp_test{$cfg->{'hmc1'}}},1751);
  if (defined $cfg->{'hmc2'}){
    push(@{$tcp_test{$cfg->{'hmc2'}}},1751);
  }
  foreach my $ip (keys %tcp_test){
    foreach my $port (@{$tcp_test{$ip}}){
      my ($code, $text) = Xormon::conntest_tcp($ip,$port);
      $tcp_text = $tcp_text . "$text\n";
      if ($code == 0){
        $tcp_test = 0;
      }
    }
  }
  if ($tcp_test == 0){
    $test->addSection("API host network connection (Warning)", 1, $tcp_text);
  }
  else{
    $test->addSection("API host network connection", $tcp_test, $tcp_text);
  }
  ### dscli test
  my $index = 0;
  #print Dumper \%tcp_test;
  my $hmc_cmd = "-hmc1 $cfg->{'hmc1'}";
  if (defined $cfg->{'hmc2'}){
    $hmc_cmd = "-hmc1 $cfg->{'hmc1'} -hmc2 $cfg->{'hmc2'}";
  }
  #foreach my $ip (keys %tcp_test){
  #  $index++;
  #  my $hmc = "hmc$index";
  #  my $cmd        = "$dscliPath/dscli -$hmc $ip -user " . $cfg->{apiUsername} . " whoami";
  #  my ($code, $cmd_output) = cmd($cmd,60);
  #  if ($code) {
  #    $output = $output . "$cmd_output\n";
  #  }
  #  else {
  #    $ip_active  = $ip;
  #    $active_hmc = $hmc;
  #    last;
  #  }
  #}
  my $cmd        = "$dscliPath/dscli $hmc_cmd -user " . $cfg->{apiUsername} . " whoami";
  my ($code, $cmd_output) = cmd($cmd,60);
  if ( $cmd_output =~ m/DSCLI command failed/) {
    $cmd_output = $cmd_output . $cfg->{apiUsername} . " user on all IBM DS8K must belong to \"monitor\" role at least\n";
    $test->addSection("DSCLI apitest", 0, $cmd_output);
    return $test->stop();
  }
  $cmd        = "$dscliPath/dscli $hmc_cmd -user " . $cfg->{apiUsername} . " lssi -fullid " . $cfg->{devid};
  ($code,$cmd_output) = cmd($cmd,60);
  if ( $cmd_output =~ m/DSCLI command failed/ || $code) {
    $test->addSection("DSCLI apitest", 0, $cmd_output);
    return $test->stop();
  }
  $test->addSection("DSCLI apitest", 1, $cmd_output);
  ### apitest data
  $cmd        = "$dscliPath/dscli $hmc_cmd -user " . $cfg->{apiUsername} . " lsfbvol -dev " . $cfg->{devid};
  ($code,$cmd_output) = cmd($cmd,60);
  my @data       = split( "\n", $cmd_output );
  my $vol_global = "";
  foreach my $line (@data) {
    chomp $line;
    if ( $line =~ m/Online/ ) {
      $line =~ s/ +/ /g;
      my ( undef, $id ) = split( " ", $line );
      if ( defined $id && $id ne "" ) {
        $vol_global = $id;
        last;
      }
    }
  }
  if ( $vol_global eq "" ) {
    $cmd        = "$dscliPath/dscli $hmc_cmd -user " . $cfg->{apiUsername} . " lsckdvol -dev " . $cfg->{devid};
    ($code,$cmd_output) = cmd($cmd,60);
    my @data       = split( "\n", $cmd_output );
    foreach my $line (@data) {
      chomp $line;
      if ( $line =~ m/Online/ ) {
        $line =~ s/ +/ /g;
        my ( undef, $id ) = split( " ", $line );
        if ( defined $id && $id ne "" ) {
          $vol_global = $id;
          last;
        }
      }
    }
    if ( $vol_global eq "" ) {
      $test->addSection("DSCLI apidatatest", 0, "no found volume\n$cmd_output");
      return $test->stop();
    }
  }
  $cmd        = "$dscliPath/dscli $hmc_cmd -user " . $cfg->{apiUsername} . " showfbvol -metrics " . $cfg->{devid} . "/$vol_global";
  ($code,$cmd_output) = cmd($cmd,60);
  if ( $cmd_output =~ m/DSCLI command failed/ || $code) {
    $test->addSection("DSCLI apidatatest", 0, $cmd_output);
    return $test->stop();
  }
  $test->addSection("DSCLI apidatatest", 1, $cmd_output);


  return $test->stop();
}


sub calculate_block_size{
  my $data = shift;
  my $metric_io = shift;
  my $metric_data = shift;
  if (Xormon::isdigit($data->{$metric_io}) && Xormon::isdigit($data->{$metric_data})){
    if ($data->{$metric_io} == 0){return 0;}
    else{
      return Xormon::round($data->{$metric_data} / $data->{$metric_io},0);
    }
  }
  return "";
}

sub get_description_for_health_status {
  my $section = shift;
  my $status  = shift;
  my $status2 = shift;
  if ( $section eq "device" ) {
    if ( $status =~ m/^Online$/i ) {
      return ( "Indicates that the storage system is available to process all functions.", "normal", "", "" );
    }
    if ( $status =~ m/^Offline$/i ) {
      return ( "Indicates that the storage system is offline and not capable of processing any functions.", "error", "", "" );
    }
    if ( $status =~ m/^Resuming$/i ) {
      return ( "Indicates that the storage system is preparing to come online.", "error", "", "" );
    }
    if ( $status =~ m/^Quiescing$/i ) {
      return ( "Indicates that the storage system is preparing to go offline.", "error", "", "" );
    }
    if ( $status =~ m/^Quiesce Exception$/i ) {
      return ( "Indicates that the storage system is in the quiesce exception state.", "error", "", "" );
    }
    if ( $status =~ m/^Forced Quiescing$/i ) {
      return ( "Indicates that the storage system is preparing for a force offline operation.", "error", "", "" );
    }
    if ( $status =~ m/^Fenced$/i ) {
      return ( "Indicates that the storage system failed and is offline.", "error", "", "" );
    }
  }
  if ( $section eq "Storage Enclosure" ) {
    if ( $status =~ m/online|normal/i ) {
      return ( "", "normal", "", "" );
    }
    else {
      return ( "", "error", "", "" );
    }
  }
  if ( $section eq "Device Adapter" || $section eq "Host Adapter" ) {
    if ( $status =~ m/online/i ) {
      return ( "", "normal", "", "" );
    }
    else {
      return ( "", "error", "", "" );
    }
  }
  if ( $section eq "port" ) {
    if ( $status =~ m/^Online$/i ) {
      return ( "Indicates that the storage system can process all functions (default).", "normal", "", "" );
    }
    if ( $status =~ m/^Offline$/i ) {
      return ( "Indicates that the storage system is not capable of processing any functions.", "normal", "", "" );
    }
    if ( $status =~ m/^Resuming$/i ) {
      return ( "Indicates that the storage system is coming online.", "warning", "", "" );
    }
    if ( $status =~ m/^Quiescing$/i ) {
      return ( "Indicates that the storage system is going offline.", "warning", "", "" );
    }
    if ( $status =~ m/^Deconfigured$/i ) {
      return ( "Indicates that the I/O port is being deleted.", "normal", "", "" );
    }
    if ( $status =~ m/^Fenced$/i ) {
      return ( "Indicates that the storage system failed and is offline.", "error", "", "" );
    }
    else{
      return ($status, "normal", "", "");
    }
  }
  if ( $section eq "Drive" ) {
    if ( $status =~ m/^Normal$/i ) {
      return ( "The storage device is operational and functional in its current disk usage.", "normal", "", "" );
    }
    if ( $status =~ m/^New$/i ) {
      return ( "Indicates the initial state when a DDM is inserted or first discovered.", "normal", "", "" );
    }
    if ( $status =~ m/^Installing$/i ) {
      return ( "A new storage device that was identified.", "normal", "", "" );
    }
    if ( $status =~ m/^Verifying$/i ) {
      return ( "The storage device is made accessible to the device adapter. The characteristics are determined, cabling is checked, and diagnostics are run.", "normal", "", "" );
    }
    if ( $status =~ m/^Formatting$/i ) {
      return ( "A verified storage device requires low-level formatting and the formatting operation is in progress.", "warning", "", "" );
    }
    if ( $status =~ m/^Initializing$/i ) {
      return ( "The storage device is being initialized with all zero sectors.", "warning", "", "" );
    }
    if ( $status =~ m/^Certifying$/i ) {
      return ( "The storage device is read-accessed to determine that all sectors can be read.", "warning", "", "" );
    }
    if ( $status =~ m/^Rebuilding$/i ) {
      return ( "The storage device is being rebuilt with data from the array that it is associated with.", "warning", "", "" );
    }
    if ( $status =~ m/^Migration Target$/i ) {
      return ( "DDM migration is migrating another array member storage device to this spare storage device.", "warning", "", "" );
    }
    if ( $status =~ m/^Migration Source$/i ) {
      return ( "DDM migration is migrating this array member storage device to another spare storage device.", "warning", "", "" );
    }
    if ( $status =~ m/^Failed$/i ) {
      return ( "The storage device failed and an immediate repair action is required.", "error", "", "" );
    }
    if ( $status =~ m/^Failed - Deferred Service$/i ) {
      return ( "The storage device failed and a repair action is not immediately required.", "error", "", "" );
    }
    if ( $status =~ m/^Removed$/i ) {
      return ( "The storage device is removed from the system and removal was processed by the system.", "normal", "", "" );
    }
    if ( $status =~ m/^Inappropriate$/i ) {
      return ( "The storage device is incompatible with the system; for example, a storage device that has the wrong capacity or rpm. The DDM is not failed because it can be valid for other systems and locations.", "normal", "", "" );
    }
    if ( $status =~ m/^Inter failed$/i ) {
      return ( "Indicates that the DDM is faulty but still working.", "warning", "", "" );
    }
    if ( $status =~ m/^PFSed$/i ) {
      return ( "Indicates that the DDM is prepared for service, and ready to be removed without impacting the system.", "normal", "", "" );
    }
  }
  if ( $section eq "Array Site" ) {
    if ( $status =~ m/^assigned$/i ) {
      return ( "Specifies that the designated array site is defined as an array.", "normal", "", "" );
    }
    if ( $status =~ m/^unassigned$/i ) {
      return ( "Specifies that the array site is available to be defined as an array.", "normal", "", "" );
    }
    if ( $status =~ m/^unavailable$/i ) {
      return ( "Specifies that the designated array site is unassigned and at least one disk is not in the normal state. Also, the array site is not in the initializing state.", "error", "", "" );
    }
    if ( $status =~ m/^initializing$/i ) {
      return ( "Specifies that the array site is unassigned and all disks are either in the normal or initializing state. Also, at least one disk is in the initializing state.", "warning", "", "" );
    }
  }
  if ( $section eq "Array" ) {
    if ( $status =~ m/^assigned$/i ) {
      return ( "The array is assigned to a rank.", "normal", "", "" );
    }
    if ( $status =~ m/^unassigned$/i ) {
      return ( "The array is not assigned to a rank and all of the storage devices that are indicated by the disk serial numbers attribute are in the normal state.", "normal", "", "" );
    }
    if ( $status =~ m/^unavailable$/i ) {
      return ( "The array is not assigned to a rank and one or more of the disk drive modules (DDMs) that are indicated by the disk serial numbers attribute are not in the normal state.", "warning", "", "" );
    }
  }
  if ( $section eq "rank" ) {
    if ( $status =~ m/^Normal$/i ) {
      return ( "Indicates that rank is assigned to an extent pool ID and none of the other state conditions apply.", "normal", "", "" );
    }
    if ( $status =~ m/^Unassigned$/i ) {
      return ( "Indicates that the rank is not assigned to an extent pool ID.", "normal", "", "" );
    }
    if ( $status =~ m/^Reserved$/i ) {
      return ( "Indicates that the rank extents are not eligible for volume assignment.", "warning", "", "" );
    }
    if ( $status =~ m/^Depopulating$/i ) {
      return ( "Indicates that the extents on a rank are not eligible for allocation and the existing allocations are to be moved to another rank in the extent pool by using dynamic extent relocation.", "warning", "", "" );
    }
    if ( $status =~ m/^Configuring$/i ) {
      return ( "Indicates that the rank is being initially configured.", "warning", "", "" );
    }
    if ( $status =~ m/^Unassigned Reserved$/i ) {
      return ( "Indicates that a rank is not assigned to any extent pools, and it is also reserved. A rank with this state will change to Reserved state after it is assigned to an extent pool or changed to the Unassigned state after it is released.", "warning", "", "" );
    }
    if ( $status =~ m/^Depopulation Error$/i ) {
      return ( "Indicates that depopulating the specified rank failed and efforts to depopulate the rank were stopped. (A failed rank can occur when the state of the rank is not valid.) A rank with this state changes to Reserved state if it is reserved, or change to Normal state if it is released.", "error", "", "" );
    }
    if ( $status =~ m/^Configuration Error$/i ) {
      return ( "Indicates that a rank configuration process failed to complete successfully. This state reflects an internal error condition and not an error in the user's request to create the rank. To correct this state, you must delete the designated rank configuration.", "error", "", "" );
    }
    if ( $status =~ m/^Deconfiguring$/i ) {
      return ( "Indicates that the rank is being deleted.", "warning", "", "" );
    }
    if ( $status =~ m/^Deconfiguration Error$/i ) {
      return ( "Indicates that a rank removal process did not complete successfully. This state indicates that there is an internal error condition and it is not an indication that there was a user input error. This configuration state is corrected by reissuing the rmrank command.", "error", "", "" );
    }
  }
  if ( $section eq "volume" ) {
    my $des1   = "";
    my $level1 = "";
    my $des2   = "";
    my $level2 = "";
    if ( $status =~ m/^Online$/i ) {
      $des1   = "The logical volume is accessible to a host.";
      $level1 = "normal";
    }
    if ( $status =~ m/^Fenced$/i ) {
      $des1   = "The logical volume is in the volume fenced state and is not accessible to the host.";
      $level1 = "error";
    }
    if ( $status2 =~ m/^Normal$/i ) {
      $des2   = "Indicates that none of the other data states apply. The access state is Online.";
      $level2 = "normal";
    }
    if ( $status2 =~ m/^Read only$/i ) {
      $des2   = "Indicates that the logical volume is read only because one or more extents on the logical volume are on a rank in the read only data state. The access state is Online.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Inaccessible$/i ) {
      $des2   = "Indicates that one or more extents that are associated with the logical volume are on a rank that is in the inaccessible data state. The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Virtual space fault$/i ) {
      $des2   = "Indicates that the logical volume has a storage allocation method of track space-efficient. Not enough space was available to convert a virtual logical track to a real logical track. The access state is Online.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Indeterminate data loss$/i ) {
      $des2   = "The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Rank failed$/i ) {
      $des2   = "Indicates that one or more extents that are associated with the logical volume are on a rank that is in the Failed data state. The access state is Fenced. This data state transitions to the Rank repairing state if the rank transitions to the Rank repairing state through use of the repair array function.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Rank Repairing$/i ) {
      $des2   = "Indicates that one or more extents that are associated with the logical volume are on ranks in the repairing data state. The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Rank Repaired$/i ) {
      $des2   = "Indicates that one or more extents that are associated with the logical volume are on ranks that were in the repairing state, but are not in the repairing state now. The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Global inaccessible$/i ) {
      $des2   = "Indicates that the global metadata that is associated with the logical volume configuration is inaccessible. Some of the data that is associated with the logical volume might be inaccurate. The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^Global lost data$/i ) {
      $des2   = "Indicates that global metadata that is associated with the logical volume configuration was lost. As a result, some of the data that is associated with the logical volume might be inaccurate. The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^NVS data inaccessible$/i ) {
      $des2   = "Indicates that active NVS data is inaccessible for one or more logical volumes of an LSS group. The logical volumes in the LSS group cannot be made accessible. The access state is fenced.";
      $level2 = "error";
    }
    if ( $status2 =~ m/^ - $/i ) {
      $des2   = "Indicates that the logical volume is designated as a CKD alias.";
      $level2 = "normal";
    }
    return ( $des1, $level1, $des2, $level2 );
  }
  return ( "", "", "", "" );
}

sub cmd {
  my $cmd  = shift;
  my $timeout = shift;
  my @out  = ();
  my @data = ();
  my $code = 0;
  eval {
    # Set alarm
    my $act_time = localtime();
    local $SIG{ALRM} = sub { die "$act_time: died in SIG ALRM"; };
    alarm($timeout);
    @out = `$cmd 2>&1;echo \$? 2>&1`;
    $code = pop(@out);
    chop $code;
    # end of alarm
    alarm(0);
  };
  if ($@) {
    if ( $@ =~ /died in SIG ALRM/ ) {
      my $act_time = localtime();
      push( @data, "command timed out in eval after : $timeout seconds\n" );
      push( @data, "DSCLI command failed: \"$cmd\"\n" );
      my $scal = join( "", @data );
      return (1,$scal);
    }
  }
  if ($code ne "0"){
    unshift(@out,"DSCLI command failed: \"$cmd\"\n");
  }
  my $scal = join( "", @out );
  return ($code, $scal);
}



1;
