package CMC_COMMON;

use strict;
use warnings;

use Data::Dumper;


sub load_config {
  my $config = shift;

  my $host          = $config->{'host'};
  $host .= ":$config->{'port'}" if $config->{'port'} && $config->{'port'} != 443;
  my $username      = $config->{'clientID'};
  my $password      = $config->{'secret'};

  my $proxy         = $config->{'proxyUrl'}       || "";
  my $proxy_proto   = $config->{'protocol'}       || "";
  my $proxy_user    = $config->{'proxyUser'}      || "";
  my $proxy_pwd     = $config->{'proxyPassword'}  || "";

  my $proxy_url = "";

  if ( $proxy && $proxy_proto ) {
    if ( $proxy_user && $proxy_pwd) {
      print "INFO: running with proxy user + pwd\n";
      $proxy_url = "${proxy_proto}://${proxy_user}\:${proxy_pwd}\@${proxy}";
    }
    else {
      print "INFO: running with proxy\n";
      $proxy_url = "${proxy_proto}://${proxy}";
    }
  }

  return ($host, $username, $password, $proxy_url);
}

sub unique_id {
  # create id for cmc,
  # reason: all UUIDs on System/Partition level are the same as in HMC
  #         metrics are different
  my $console_uuid    = shift;
  my $section         = shift || "";
  my $section_item_id = shift || "";

  my $unique_id = "${console_uuid}";

  if ( $section && $section_item_id ){

    $unique_id .= ".${section}";
    $unique_id .= ".${section_item_id}";

  }

  return $unique_id;
}

sub use_api_data {
  my $loc_console_name = shift;

  my $production_state = 1;

  my ${loc_development_data_dir} = get_development_data_dir();
  my $testing_file = "$loc_development_data_dir/${loc_console_name}/CMC-${loc_console_name}-inventory_tags.json";

  if ( -f "$testing_file") {
    print "WARNING: DEVELOPMENT DATA MODE!! \n This should never happen in user environment! \n";
    $production_state = 0;
  }
  else {
    $production_state = 1;
  }

  print "PRODUCTION STATE [$loc_console_name]: $production_state \n";

  return $production_state;
}

sub get_development_data_dir {
  my ${development_data_dir} = "/home/lpar2rrd/lpar2rrd/data/PEP2";

  return $development_data_dir;
}

sub conf_multiplier {
  my $GIBI_BYTE = 1024*1024*1024;
  return (
    'Pools' => {
      'mem_available' => $GIBI_BYTE,
      'mem_installed' => $GIBI_BYTE,
      'base_memory'   => $GIBI_BYTE,
    },
    'Systems' => {
      'mem_available' => $GIBI_BYTE,
      'mem_installed' => $GIBI_BYTE,
      'base_memory'   => $GIBI_BYTE,
    },
  );
}

sub os_stats {
  return (
    "Base" => {

      #"BaseMemory" =>  "base_memory",

      "BaseCores" => {
        "BaseAnyOSCores"      => "base_core_any_os",
        "BaseLinuxVIOSCores"  => "base_core_linuxvios",

        "BaseRHELCoreOSCores" => "base_core_rhcos",
        "BaseRHELCores"       => "base_core_rhel",
        "BaseSLESCores"       => "base_core_sles",
        "BaseAIXCores"        => "base_core_aix",
        "BaseIBMiCores"       => "base_core_ibmi",
      },
    },
    "Usage" => {
      "AverageCoreUsage" => {
        "AIX"         => "core_aix",
        "IBMi"        => "core_ibmi",

        "RHELCoreOS"  => "core_rhelcoreos",
        "RHEL"        => "core_rhel",
        "SLES"        => "core_sles",
        "OtherLinux"  => "core_other_linux",
        "VIOS"        => "core_vios",

        "Total"       => "core_total",
      },
      "AverageMemoryUsage" => {
        "AIX"             => "mem_aix",
        "IBMi"            => "mem_ibmi",

        "RHELCoreOS"      => "mem_rhelcoreos",
        "RHEL"            => "mem_rhel",
        "SLES"            => "mem_sles",
        "OtherLinux"      => "mem_other_linux",
        "VIOS"            => "mem_vios",

        "SystemOther"     => "mem_system_other",

        "Total"           => "mem_total",
      },
    }

  );
}

1;
