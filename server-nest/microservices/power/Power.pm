package Power;

use strict;
use warnings;

use HTTP::Request::Common;
use LWP;
use Data::Dumper;
use JSON;
use POSIX qw(strftime ceil);
use Date::Parse;
use Time::Local;
use JSON qw(decode_json);

use Xormon;
use XormonLogger;

require "xml.pl";

my $hw_type = 'power';

my $DEFAULT_TIMEOUT                   = 180;
my $REQUEST_DURATION_WARNING_LIMIT    = 10;
my $DEBUG_HMC_RESPONSE                = 0; # print REST API response

# preventive flag PURE_PRODUCTION
# - false => allows API simulation mode (switch by host)
# - true => no simulation allowed
# - flag does not corrupt standard loads by itself
# - false causes extensive warn logging
my $PURE_PRODUCTION = 1;

# TODO: external simulation, get rid of this flag
if (! $PURE_PRODUCTION) {
  print STDERR "WARNING: RUN MODE IS NOT PURE PRODUCTION! \n";
}

# DEVELOPMENT feature
# For debug purpouses, NG can simulate a big environment by duplicating the current environment LPARs.
# If set to 100, it will create 100 copies of all current LPARs.
sub lpar_multiplicator {
  my $multiplicator = 1;
  return $multiplicator;
}

#------------------------------------------------------------------------------------------------
# Power init
#------------------------------------------------------------------------------------------------
#   xormon
#   logger - XormonLogger
#
#   Power is later extended by following keys:
#     microservice_data
#     microservice_data_into_db
#     session
#
#------------------------------------------------------------------------------------------------
# TASKS:
#------------------------------------------------------------------------------------------------
# TODO: fix: encode password resulting in HMC error
# TODO: Logs: automatic server log
# TODO: Logs/Debug: option to log summary of all REST API call times
# TODO: refactor: error prone $subsystem usage
#
#------------------------------------------------------------------------------------------------
# Network
#------------------------------------------------------------------------------------------------
# TODO: measure VirtualNetwork endpoints response times - consider separate task?
#
#------------------------------------------------------------------------------------------------
#
# SEA connections:
#   LPAR - client adapter - vSwitch - VLAN - VIOS - SEA Trunk - SEA - Physical Adapter
#
# SR-IOV connections:
#   LPAR - vNIC - SR-IOV Logical Port - SR-IOV Adapter - SR-IOV Physical
#
#------------------------------------------------------------------------------------------------
sub new {
  my($self, $cfg) = @_;

  my $power = {};

  for my $cfg_item ( keys %{$cfg} ) {
    $power->{$cfg_item} = $cfg->{$cfg_item};
  }

  # DUAL HMC: save hosts at init
  # NOTE: host key is overwritten during session generation, so that only connective HMC is used for requests
  $power->{'host_primary'}   = $power->{'host'};
  $power->{'host_secondary'} = $power->{'second_host'} || "";

  if ( ( ! $PURE_PRODUCTION ) && hostname_activates_simulation_mode($power->{'host_primary'}) ) {
    # used to simulate in api_simulation_mode
    $power->{"SIMULATION_MODE"} = 1;
  }

  $power->{'INIT_TIME'} = time;

  # All configuration data collected during run
  # - use instead of local hashes
  # - few configuration elements are collected from performance
  # - structure: subsystem -> ID -> metric name -> value
  $power->{'conf'} = {};

  #print Dumper $cfg;

  $power->{'xormon'} = Xormon->new($cfg->{'client_address'}, $cfg->{'jwt'}, $hw_type, $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, $cfg->{debug});

  $power->{'logger'} = XormonLogger->new($hw_type, $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, 1, $cfg->{'debug'});

  # TODO: getters (+setters?) - could be better - definitely better than direct access to hash elements
  # prevention of double saved status for HMC | Server
  # TODO: refactor connection methods: keep one check variable
  $power->{'HMC_CONNECTION_SAVED'}      = 0;
  $power->{'SERVER_CONNECTION_SAVED'}   = 0;
  $power->{'HMC_CONNECTION_STATE'}      = 0;

  # Types of data status save:
  # - global = HMC connection issue -> save error / unknown
  # - all available servers - removed will not be updated in this case
  $power->{'SERVER_DATA_STATUS_SAVED'}  = 0;

  # DEBUG_HMC_RESPONSE: print anonymized response to log
  $power->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'}       = $cfg->{'DEBUG_HMC_RESPONSE'}        || $DEBUG_HMC_RESPONSE        || 0;
  $power->{'OPTIONS'}{'DEFAULT_TIMEOUT'}          = $cfg->{'DEFAULT_TIMEOUT'}           || $DEFAULT_TIMEOUT           || 120;
  $power->{'OPTIONS'}{'HMC_RESPONSE_SNAPSHOT'}    = $cfg->{'HMC_RESPONSE_SNAPSHOT'}     || 0;

  # edge case: workaround for environment with missing values at the end of the interval
  $power->{'OPTIONS'}{'HMC_COLLECTION_OVERLAP'}   = $cfg->{'HMC_COLLECTION_OVERLAP'}    || 0;

  # Following debug variables can be used to save daily rotating HMC REST API performance samples
  # Useful for problem debug
  # HMC_DEBUG_SYSTEMUTIL_DAY = save all systemUtil samples, this could be large in a day (~ 1-15MB/sample)
  # HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR = LPAR name, debug activation, save only processor samples for this LPAR (~180KB/sample)
  $power->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_DAY'}           = $cfg->{'HMC_DEBUG_SYSTEMUTIL_DAY'}    || 0;
  $power->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'} = $cfg->{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'}   || 0;
  $power->{'SYSTEMUTIL_DAY_LPAR_READY'}         = 0;
  $power->{'SYSTEMUTIL_DAY_LPAR_SAMPLES'}       = ();

  # warn log notification about API calls taking > warning limit
  $power->{'OPTIONS'}{'REQUEST_DURATION_WARNING_LIMIT'}  = $cfg->{'REQUEST_DURATION_WARNING_LIMIT'} || $REQUEST_DURATION_WARNING_LIMIT   || 5;

  # option to save last response for debug - apply for test/(+apply once option - set only for specific endpoints?)
  $power->{'KEEP_LAST_RESPONSE'} = 0;
  $power->{'LAST_RESPONSE'}->{'URL'}          = '';
  $power->{'LAST_RESPONSE'}->{'_content'}     = '';
  $power->{'LAST_RESPONSE'}->{'_msg'}         = '';
  $power->{'LAST_RESPONSE'}->{'_rc'}          = '';
  $power->{'LAST_RESPONSE'}->{'is_success'}   = '';

  $power->{'status'}                      = ();
  $power->{'architecture_server'}         = ();
  $power->{'architecture_lpar'}           = ();
  $power->{'architecture_lpar_migration'} = ();
  $power->{'architecture_vios'}           = ();

  $power->{'map_server_uuid_serial'}      = (); # for faster agent mapping search

  return (bless $power);
}


sub save_microservice_data {
  my ($self) = @_;

  $self->{'logger'}->info("Saving microservice data");

  # check current data
  my $ms_data_latest = $self->{'xormon'}->getData();

  # do not overwrite logs
  if ( defined $ms_data_latest && hash_check($ms_data_latest) && defined $ms_data_latest->{'lastFetchHWLog'} ) {
    if ( $self->{'task'} ne 'hmclogs' ) {
      $self->{'microservice_data_into_db'}{'lastFetchHWLog'} = $ms_data_latest->{'lastFetchHWLog'};
    }
  }
  else {
    $self->{'logger'}->info("WARNING: MS data: no MS data or lastFetchHWLog not found.");
    $self->{'logger'}->info(Dumper $ms_data_latest);
  }

  my $resp = $self->{'xormon'}->saveData($self->{'microservice_data_into_db'});
  $self->{'logger'}->info("Save Microservice Data ($resp)");
}

# Purpose:
# - subsystems available to save
# - saving order
sub available_subsystems (){
  return [
    { subsystem => 'server',          label => 'Server' },
    { subsystem => 'pool',            label => 'Shared CPU Pool' },
    { subsystem => 'resourcegroup',   label => 'Resource Group' },
    { subsystem => 'vm',              label => 'LPAR' },
    # { subsystem => 'mempool',        label => 'Memory Pool' },

    { subsystem => 'ioadapter',     label => 'IO Adapter' },
    { subsystem => 'iobus',         label => 'IO Bus' },
    { subsystem => 'ioslot',        label => 'IO Slot' },
    { subsystem => 'profileioslot', label => 'Profile IO Slot' },

    # NETWORK RELATED
    # Virtual Network + Switch
    { subsystem => 'virtual_network', label => 'Virtual Network' },
    { subsystem => 'virtual_switch',  label => 'Virtual Switch' },
    # SEA
    { subsystem => 'sea',           label => 'SEA' },
    { subsystem => 'sea_cfg',       label => 'SEA CFG' }, # duplicate, keep until you resolve id collision
    { subsystem => 'sea_trunk',     label => 'SEA Trunk' },
    { subsystem => 'sea_physical',  label => 'Backing SEA' },
    # VEA
    { subsystem => 'virtualethernet',         label => 'Virtual Ethernet' }, # performance
    { subsystem => 'client_network_adapter',  label => 'Client Network Adapter' },  # LPAR VEA - duplication
    # Link Aggregation
    { subsystem => 'linkaggregation',     label => 'Link Aggregation' },
    { subsystem => 'freelinkaggregation', label => 'Freelink Aggregation' },
    # all adapters
    { subsystem => 'generic',   label => 'LAN Adapter (REA)' },
    { subsystem => 'genericv',  label => 'vLAN Adapter (Trunk)' },
    # Host Ethernet Adapter
    { subsystem => 'hea', label => 'HEA' },
    # SR-IOV
    { subsystem => 'sriov',         label => 'SR-IOV Adapter' },
    { subsystem => 'sriovphysical', label => 'SR-IOV Physical' },
    { subsystem => 'sriovlogical',  label => 'SR-IOV Logical' },
    # vNIC
    { subsystem => 'dedicated_vnic',  label => 'Dedicated vNIC' }, # LPAR

    # STORAGE RELATED
    { subsystem => 'fiber',             label => 'SAN' },
    { subsystem => 'genericvirtual',    label => 'vSCSI' }, #TODO: check this
    { subsystem => 'genericphysical',   label => 'SAS' }, #TODO: check this
    { subsystem => 'virtualfibrenpiv',  label => 'NPIV' },
    { subsystem => 'physicalvolume',    label => 'Physical Volume' },
    { subsystem => 'sharedstoragepool', label => 'Shared Storage Pool' }, #not used

  ];
}

# Purpose: LAN topology
# parent - child is not ideal, below relation names are saved into configuration
# could get reduced later, check topology
# TODO: refactor conf: split standard configuration and mapping part
my $RELATION_NAME_VIRTUAL_SWITCH   = 'related_virtual_switch';
my $RELATION_NAME_VIRTUAL_NETWORK  = 'related_virtual_network';
my $RELATION_NAME_VIOS             = 'related_vios';
my $RELATION_NAME_LPAR             = 'related_lpar';
my $RELATION_NAME_TRUNK            = 'related_trunk';
my $RELATION_NAME_SEA              = 'related_sea';
my $RELATION_NAME_ETHERNET_ADAPTER = 'related_ethernet_adapter';
my $RELATION_NAME_SRIOV            = 'related_sriov';
my $RELATION_NAME_SRIOV_PHYS       = 'related_sriov_physical';


sub save_architecture {
  my $self = shift;

  foreach my $available_subsystem (@{$self->available_subsystems}){

    if (  defined $self->{'architecture'}->{$available_subsystem->{'subsystem'}} &&
          ref( $self->{'architecture'}->{$available_subsystem->{'subsystem'}} ) eq "ARRAY" ){

      #print Dumper $self->{'architecture'}->{$available_subsystem->{'subsystem'}};
      my $item_count = scalar( @{$self->{'architecture'}->{$available_subsystem->{'subsystem'}}} );

      my $architecture_rc = $self->{'xormon'}->saveArchitecture( $self->{'architecture'}->{$available_subsystem->{'subsystem'}} );
      $architecture_rc = defined $architecture_rc ? $architecture_rc : "unknown" ;

      $self->{'logger'}->info("Save Architecture ($architecture_rc) $available_subsystem->{'label'} - $item_count");

    }
  }
}


sub save_configuration {
  my $self = shift;

  my %conf_out = %{$self->{'conf'}};
  foreach my $available_subsystem (@{$self->available_subsystems}){

      if (defined $conf_out{$available_subsystem->{'subsystem'}} && $conf_out{$available_subsystem->{'subsystem'}} ne ""){

          my $item_count = scalar( keys %{$conf_out{$available_subsystem->{'subsystem'}}} );

          my $configuration_rc = $self->{'xormon'}->saveConfJSON($conf_out{$available_subsystem->{'subsystem'}});
          $self->{'logger'}->info("Save Configuration ($configuration_rc) $available_subsystem->{'label'} - $item_count ");

      }
      else {
          #$self->{'logger'}->info("No Configuration for host $self->{'hostcfg_id'} ($available_subsystem->{'label'})");
      }
  }

}

sub format_mac {
  my $mac_uc_in = shift || "";
  my @array = ( $mac_uc_in =~ m/../g );
  my $ret_mac = join(":", @array);
  return lc($ret_mac);
}

# Typically Memory is not reported in bytes but in MiBi bytes. So these are the values to convert the values reported by the API.
# TODO: refactor usage of this thing
my $convertValues = {
  'ConfigurableSystemMemory' => 1048576,
  'ConfiguredMirroredMemory' => 1048576,
  'CurrentAvailableMirroredMemory' => 1048576,
  'CurrentAvailableSystemMemory' => 1048576,
  'CurrentMirroredMemory' => 1048576,
  'DeconfiguredSystemMemory' => 1048576,
  'InstalledSystemMemory' => 1048576,
  'MemoryUsedByHypervisor' => 1048576,
  'PendingAvailableSystemMemory' => 1048576,
  'assignedMem' => 1048576,
  'configurableMem' => 1048576,
  'assignedMemToLpars' => 1048576,
  'availableMem' => 1048576,
  'totalMem' => 1048576,
  'mappedIOMemToLpars' => 1048576,
  'totalIOMem' => 1048576,
  'assignedMemToLpars' => 1048576,
  'assignedMemToSysFirmware' => 1048576,
  'logicalMem' => 1048576,
  'utilizedMem' => 1048576,
  'backedPhysicalMem' => 1048576,
  'virtualPersistentMem' => 1048576,
};

sub checkInputParams {
  for (@_){
    if (!defined $_){
      warn "test: $_\n";
      return 1;
    }
  }
  return 0;
}

# Architecture from props + duplicity check
# Keep as option for now
sub generate_architecture {
  my ($self, %props) = @_;

  my $item_id   = $props{'item_id'}   || "";
  my $label     = $props{'label'}     || "";
  my $subsystem = $props{'subsystem'} || "";
  my $parents   = $props{'parents'}   || [];

  if (!$item_id || !$label || !$subsystem) {
    $self->{'logger'}->info("ARCH: Missing required parameter!");
    print Dumper \%props;
    return
  }

  if (ref($parents) ne "ARRAY") {
    $self->{'logger'}->info("ARCH: Parents are not an array!");
    print Dumper \%props;
    return
  }

  if ($subsystem ne "server" && !scalar(@$parents)) {
    $self->{'logger'}->info("ARCH: subsystem $subsystem has no parents!");
    print Dumper \%props;
    return
  }

  if (!defined $self->{'architecture_duplicates_check'}->{$props{'item_id'}}){
    my %arch = (
        'item_id'     => $props{'item_id'},
        'label'       => $props{'label'},
        'hw_type'     => $hw_type,
        'subsystem'   => $subsystem,
        'parents'     => $props{'parents'},
        'hostcfg_id'  => $self->{'hostcfg_id'},
    );
    push(@{$self->{'architecture'}{$subsystem}}, \%arch);
    $self->{'architecture_duplicates_check'}->{$props{'item_id'}} = 1;
  }
}


sub collect_server_energy_performance {
  # NOTE: temperatures are in this response at thermalUtil, baseboardTemperatures, cpuTemperatures
  my ($self, $data_out, $sample, $server_uid) = @_;

  $self->{'logger'}->info("collect_server_energy_performance");

  my $link  = $sample->{'link'};
  my $energyJsonContent = $self->getJsonContent($link);
  for my $serverSample (@{ $energyJsonContent->{'systemUtil'}{'utilSamples'} }){
    my $timeStamp = str2time ( $serverSample->{'sampleInfo'}{'timeStamp'} );
    my $subsystem = 'server';
    my $energyUtil = $serverSample->{'energyUtil'};

    # watts
    my $powerUtil = $energyUtil->{'powerUtil'};
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'powerReading'} = defined $powerUtil->{'powerReading'}[0] ? $powerUtil->{'powerReading'}[0] : undef;

  }
  return 0;
}


sub collect_server_performance {
  my ($self, $data_out, $sample, $server_uid, $shared_processor_pools, $server_cpu_data) = @_;

  if (checkInputParams($sample, $server_uid, $shared_processor_pools)){
    $self->{'logger'}->error("collect_server_performance Params error $sample, $server_uid, $shared_processor_pools");
    return {};
  }
  else {
    $self->{'logger'}->debug("collect_server_performance Params seem ok, $sample, $server_uid, $shared_processor_pools");
  }


  #
  # Resource Group: ID - UUID map per server
  #
  my %resource_group_map_id_uuid = ();
  my $resource_group_data = $self->apiRequest('GET', 'application/xml', "/rest/api/uom/ManagedSystem/$server_uid/ResourceGroup");

  eval {
    if (hash_check($resource_group_data)
      && defined $resource_group_data->{'entry'}) {

      if (defined $resource_group_data->{'entry'}{'content'}) {
        # case: single resource group
        my %single_grp = %{$resource_group_data->{'entry'}{'content'}{'ResourceGroup:ResourceGroup'}};

        my $resource_group_uuid = $single_grp{"Metadata"}{"Atom"}{"AtomID"};
        my $resource_group_id = $single_grp{"ResourceGroupID"}{"content"};

        $resource_group_map_id_uuid{$resource_group_id} = $resource_group_uuid;
      }
      else {
        for my $res_grp_id  (keys %{$resource_group_data->{'entry'}}) {
          my %single_grp = %{$resource_group_data->{'entry'}{$res_grp_id}{'content'}{'ResourceGroup:ResourceGroup'}};

          my $resource_group_uuid = $single_grp{"Metadata"}{"Atom"}{"AtomID"};
          my $resource_group_id = $single_grp{"ResourceGroupID"}{"content"};

          $resource_group_map_id_uuid{$resource_group_id} = $resource_group_uuid;
        }
      }

    }
  };
  if ($@) {
    print STDERR "ERROR: Resource Group: $@";
  }

  my $link  = $sample->{'link'};
  my $processedJsonContent = $self->getJsonContent($link);

  if (!%{$processedJsonContent}){
    $self->{'logger'}->error("No SERVERs processed metrics JSONs found for $server_uid");
  }

  if (defined $self->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_DAY'} && $self->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_DAY'}) {
    my $twenty_min_secs = 20*60;
    my $day_cycle_counter = int((time() % 86400)/$twenty_min_secs);
    my $save_filename = "systemUtilSamples-$server_uid-sample-$day_cycle_counter";

    $self->{'logger'}->info("HMC_DEBUG_SYSTEMUTIL_DAY: SAVING RESPONSE: FILE: $save_filename");
    Xormon::keepLastResponse($processedJsonContent, "power", $self->{hostcfg_id}, $save_filename);
  }

  my $mock_counter = 0;
  for my $serverSample (@{ $processedJsonContent->{'systemUtil'}{'utilSamples'} }){
    my $timeStamp = str2time ( $serverSample->{'sampleInfo'}{'timeStamp'} );
    if ($self->api_simulation_mode()) {
      $timeStamp = $self->{'INIT_TIME'} - $mock_counter * 30;
      $mock_counter =  $mock_counter + 1;
    }
    my $subsystem = 'vm';

    # ManagedSystem Performance
    my $serverUtil = $serverSample->{'serverUtil'};
    my $systemFirmwareUtil = $serverSample->{'systemFirmwareUtil'};
    my $serverProcessor = $serverUtil->{'processor'};
    my $serverMemory = $serverUtil->{'memory'};
    my $serverSharedMemoryPool = $serverUtil->{'sharedMemoryPool'};
    my $serverSharedProcessorPool = $serverUtil->{'sharedProcessorPool'};
    my $serverNetwork = $serverUtil->{'network'};
    my $serverPhysicalProcessorPool = $serverUtil->{'physicalProcessorPool'};
    my $resourceGroupData = $serverUtil->{'resourceGroup'};

    #print Dumper $resourceGroupData;
    $subsystem = 'resourcegroup';

    for my $resourceGroupSample (@{$resourceGroupData}){
      my $res_grp_id = $resourceGroupSample->{'id'};
      my $res_grp_uuid = $resource_group_map_id_uuid{$res_grp_id};
      if (!defined $res_grp_uuid) {
        next;
      }

      my @data_res_grp = (
        "utilizedProcUnits",
        "availableProcUnits",
        "configuredProcUnits",
        "borrowedProcUnits",
        "assignedProcUnits",
      );

      my @conf_data_res_grp = (
        "availableProcUnits",
        "configuredProcUnits",
        "borrowedProcUnits",
        "assignedProcUnits",
      );

      for my $datapoint (@conf_data_res_grp) {
        if ((defined $resourceGroupSample->{$datapoint}[0])
          && (!defined $self->{'conf'}{$subsystem}{$res_grp_uuid}{$datapoint}) ) {

          $self->{'conf'}{$subsystem}{$res_grp_uuid}{$datapoint} = $resourceGroupSample->{$datapoint}[0];
        }
      }

      for my $datapoint (@data_res_grp) {
        if (defined $resourceGroupSample->{$datapoint}[0]) {
          $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{$datapoint} = $resourceGroupSample->{$datapoint}[0];
        }
        else {
          $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{$datapoint} = undef;
        }
      }

      if (
        defined $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{'utilizedProcUnits'}
        && defined $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{'assignedProcUnits'}
        && $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{'assignedProcUnits'}
      ) {
        $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{'utilizedProcUnitsPercent'} = 100 * $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{'utilizedProcUnits'} / $data_out->{$hw_type}{$subsystem}{$res_grp_uuid}{$timeStamp}{'assignedProcUnits'};
      }
    }

    # ViosUtil Performance
    $subsystem = 'vm';
    my $viosUtil = $serverSample->{'viosUtil'};

    for my $vios (@{$viosUtil}){

      my $vios_uid = $vios->{'uuid'};
      my $vios_label = $vios->{'name'};

      if (defined $self->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'}
          && $self->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'} eq $vios_label) {

        $self->{'SYSTEMUTIL_DAY_LPAR_READY'} = 1;
        push(@{$self->{'SYSTEMUTIL_DAY_LPAR_SAMPLES'}}, $vios->{'processor'});
      }

      my $proc = $vios->{'processor'};
      my $mem = $vios->{'memory'};
      my $stor = $vios->{'storage'};
      my $netw = $vios->{'network'};

      if (!defined $vios_uid){
        $self->{'logger'}->error("vios_uid not defined for $vios_label on $server_uid.");
        next;
      }

      #-------------------------------------------------------------------------------------------------
      # Processor
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'vm';
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'} = defined $proc->{'currentVirtualProcessors'}[0] && $proc->{'currentVirtualProcessors'}[0] > 0 ? sprintf("%d", $proc->{'currentVirtualProcessors'}[0]) : sprintf("%d", $proc->{'entitledProcUnits'}[0]);
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'maxVirtualProcessors'} = defined $proc->{'maxVirtualProcessors'}[0] ? sprintf("%d", $proc->{'maxVirtualProcessors'}[0]) : undef;

      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} = defined $proc->{'entitledProcUnits'}[0] ? $proc->{'entitledProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'} = defined $proc->{'utilizedProcUnits'}[0] ? $proc->{'utilizedProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'maxProcUnits'} = defined $proc->{'maxProcUnits'}[0] ? $proc->{'maxProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'logicalMem'} = defined $mem->{'assignedMem'}[0] ? sprintf("%d", $mem->{'assignedMem'}[0] * $convertValues->{'assignedMem'}) : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'backedPhysicalMem'} = defined $mem->{'backedPhysicalMem'}[0] ? sprintf("%d", $mem->{'backedPhysicalMem'}[0]* $convertValues->{'backedPhysicalMem'}) : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'virtualPersistentMem'} = defined $mem->{'virtualPersistentMem'}[0] ? sprintf("%d", $mem->{'virtualPersistentMem'}[0]* $convertValues->{'virtualPersistentMem'}) : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'utilizedMem'} = defined $mem->{'utilizedMem'}[0] ? sprintf("%d", $mem->{'utilizedMem'}[0] * $convertValues->{'utilizedMem'}) : undef;
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'assignedMem'} = defined $mem->{'assignedMem'}[0] ? sprintf("%d", $mem->{'assignedMem'}[0] * $convertValues->{'assignedMem'}) : undef;

      #
      # 1. use utilizedProcUnitsDeductIdle and idleProcUnits
      #  usage = utilizedProcUnitsDeductIdle
      #  phys  = utilizedProcUnitsDeductIdle + idleProcUnits
      #
      # 2. usage = capped + uncapped - idle
      #   - if usage < 0 (<=> unrealistic (?) idle)  => set usage = undef - That indicated some problem with returned idle
      #       - condition: dedicated LPAR + kvm + VM x86 win XP
      #       - condition: VIOS in mode shared_idle_procs_always -> idle could be > cap + uncapped
      # 3. If response includes utilizedProcUnitsDeductIdle, use it as usage regardless of the previous steps!
      #
      # 4. sum usage to server sum, if undefined usage, add 0
      #   - TODO: if all lpar usages are undef, then sum = undef
      if (  defined $proc->{'utilizedProcUnitsDeductIdle'}[0] &&
            defined $proc->{'idleProcUnits'}[0]) {
        # use this computation first, shared_idle_procs_always mode returns idle > cap + uncap
        my $cpu_physical = $proc->{'utilizedProcUnitsDeductIdle'}[0] + $proc->{'idleProcUnits'}[0];
        my $cpu_usage    = $proc->{'utilizedProcUnitsDeductIdle'}[0];

        if ( defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'} ) {
          if ( ($cpu_physical+0.0) > ($data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'}+0.01))  { # NOTE: 0.01 used in order for perls > to work
            # prevention: extreme idle value
            $cpu_physical = undef;
          }
        }

        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'}    = $cpu_physical;
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} = $cpu_usage;
      }
      elsif ( defined $proc->{'utilizedCappedProcUnits'}[0] &&
              defined $proc->{'utilizedUncappedProcUnits'}[0] &&
              defined $proc->{'idleProcUnits'}[0]) {

        # just for clarity, TODO: remove declaration
        my $cpu_util_capped   = $proc->{'utilizedCappedProcUnits'}[0];
        my $cpu_util_uncapped = $proc->{'utilizedUncappedProcUnits'}[0];
        my $cpu_idle          = $proc->{'idleProcUnits'}[0];

        my $cpu_physical = $cpu_util_capped + $cpu_util_uncapped;
        my $cpu_usage    = $cpu_util_capped + $cpu_util_uncapped - $cpu_idle;

        if ( $cpu_usage < 0 ) {
            $cpu_usage = undef;
        }

        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'}    = $cpu_physical;
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} = $cpu_usage;
      }
      else {
        #rest_api_log("PROBLEM: unexpected metrics");

        if ( defined $proc->{'utilizedProcUnits'}[0] && defined $proc->{'utilizedProcUnitsDeductIdle'}[0] ) {
          $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'}    = $proc->{'utilizedProcUnits'}[0];
          $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} = $proc->{'utilizedProcUnitsDeductIdle'}[0];
        }
        elsif ( defined $proc->{'utilizedProcUnits'}[0] ) {
          $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'}    = $proc->{'utilizedProcUnits'}[0];
          $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} = undef;
        }
        else {
          # NOT DONE!
          # TODO: all API possibilities
          #rest_api_log("PROBLEM: expected metrics NOT FOUND!");

          $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'}    = undef;
          $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} = undef;
        }

      }

      # If REST API returns Usage, use it
      # there might be some problem with idle values
      if ( defined $proc->{'utilizedProcUnitsDeductIdle'}[0] ) {
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} = $proc->{'utilizedProcUnitsDeductIdle'}[0];
      }

      # warning - use only if there is no utilizedProcUnitsDeductIdle for the server!!
      if ( defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} ) {
        # do not devalue whole server stats if one lpar returns idle > capped + uncapped
        $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_utilization_cores'} += $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'};
      }
      else {
        $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_utilization_cores'} += 0;
      }


      if ( defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'} ) {
        $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_physical_cores'}    += $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'};
      }
      else {
        $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_physical_cores'} += 0;
      }


      if (defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'idleProcUnits'} ){
        $server_cpu_data->{$server_uid}{$timeStamp}{'idle'} += $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'idleProcUnits'};
      }
      else {
        $server_cpu_data->{$server_uid}{$timeStamp}{'idle'} += 0;
      }

      #create these metric for xormon
      $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnitsPercent'} = (defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} && $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'})) : undef;

      if (defined $proc->{'mode'} && $proc->{'mode'} eq "cap") {
        # capped LPAR == use entitlement as CPU limit for %
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_percent'} = (defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} && $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'})) : undef;
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_percent'} = (defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} && defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} && $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} / $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'entitledProcUnits'})) : undef;
      }
      else {
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_percent'} = (defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'} && $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'})) : undef;
        $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_percent'} = (defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} && defined $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'} && $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'cpu_utilization_cores'} / $data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'currentVirtualProcessors'})) : undef;
      }

      # TODOCU
      # Do not store there metrics for now. it can be useful in future
      #$data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'utilizedCappedProcUnits'} = $proc->{'utilizedCappedProcUnits'}[0];
      #$data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'utilizedUncappedProcUnits'} = $proc->{'utilizedUncappedProcUnits'}[0];
      #$data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'idleProcUnits'} = $proc->{'idleProcUnits'}[0];
      #$data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'donatedProcUnits'} = $proc->{'donatedProcUnits'}[0];
      #$data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'timeSpentWaitingForDispatch'} = $proc->{'timeSpentWaitingForDispatch'}[0];
      #$data_out->{$hw_type}{$subsystem}{$vios_uid}{$timeStamp}{'timePerInstructionExecution'} = $proc->{'timePerInstructionExecution'}[0];

      #-------------------------------------------------------------------------------------------------
      # SEA
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'sea';
      for my $sea_adapter (@{ $netw->{'sharedAdapters'} }){
        #my $sea_adapter_uid = $subsystem.'-'.$sea_adapter->{'physicalLocation'}.'-'.$sea_adapter->{'id'};

        if ( !defined $sea_adapter->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [sea]: physicalLocation");
          next;
        }

        my $sea_adapter_uid = $sea_adapter->{'physicalLocation'};

        $data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $sea_adapter->{'sentBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $sea_adapter->{'receivedBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $sea_adapter->{'sentPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $sea_adapter->{'receivedPackets'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'id'} = $sea_adapter->{'id'};
        #$data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'type'} = $sea_adapter->{'type'};
        #$data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'transferredBytes'} = $sea_adapter->{'transferredBytes'}[0];
        #$data_out->{$hw_type}{$subsystem}{$sea_adapter_uid}{$timeStamp}{'droppedPackets'} = $sea_adapter->{'droppedPackets'}[0];

        #architecture sea
        if (!defined $self->{'architecture_duplicates_check'}->{$sea_adapter_uid}){
          my $label = $sea_adapter->{'id'} ? $sea_adapter->{'id'} : $sea_adapter_uid;
          my (@physLocParts) = split('\.', $sea_adapter->{'physicalLocation'});
          $label    = $physLocParts[-1] ? "$vios_label $label" : $label;

          my %sea_arch = (
            'item_id'     => $sea_adapter_uid,
            'label'       => $label,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}->{$subsystem}}, \%sea_arch);
          $self->{'architecture_duplicates_check'}->{$sea_adapter_uid} = 1;

        }
      }

      #-------------------------------------------------------------------------------------------------
      # generic Adapters
      # - switch by type: virtual = saved as genericv
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'generic';
      for my $generic_adapter (@{ $netw->{'genericAdapters'} }){

        if ( !defined $generic_adapter->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [generic/virtual]: physicalLocation");
          next;
        }
        my $generic_adapter_uid = $generic_adapter->{'physicalLocation'};

        $subsystem = $generic_adapter->{'type'} eq 'virtual' ? 'genericv' : 'generic';

        if ($subsystem eq 'genericv'){
          # Generic adapter of type "virtual" has the same UID as HEA... Need to be implemented in other way. Skip them for now as they break the item_properties table (same uid as HEA)
          $generic_adapter_uid .= '-virtual';
        }
        #my $generic_adapter_uid = $subsystem.'-'.$generic_adapter->{'physicalLocation'}.'-'.$generic_adapter->{'id'};
        #print "debug generic : $generic_adapter_uid\n";
        $data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $generic_adapter->{'sentBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $generic_adapter->{'receivedBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $generic_adapter->{'sentPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $generic_adapter->{'receivedPackets'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'id'} = $generic_adapter->{'id'};
        #$data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'type'} = $generic_adapter->{'type'};
        #$data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'transferredBytes'} = $generic_adapter->{'transferredBytes'}[0];
        #$data_out->{$hw_type}{$subsystem}{$generic_adapter_uid}{$timeStamp}{'droppedPackets'} = $generic_adapter->{'droppedPackets'}[0];

        #architecture generic adapters
        if (!defined $self->{'architecture_duplicates_check'}->{$generic_adapter_uid}){
          my $label = $generic_adapter->{'id'} ? $generic_adapter->{'id'} : $generic_adapter_uid;
          my (@physLoc) = split('\.', $generic_adapter->{'physicalLocation'});
          $label    = $physLoc[-1] ? "$vios_label $label" : $label;
          my %generic_arch = (
            'item_id'     => $generic_adapter_uid,
            'label'       => $label,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}->{$subsystem}}, \%generic_arch);
          $self->{'architecture_duplicates_check'}->{$generic_adapter_uid} = 1;
        }
      }

      #-------------------------------------------------------------------------------------------------
      # SR-IOV Logical Ports
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'sriovlogical';
      for my $port (@{ $netw->{'sriovLogicalPorts'} }){

        if ( !defined $port->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [sriovlogical]: physicalLocation");
          next;
        }
        my $port_uid = $port->{'physicalLocation'};

        #my $port_uid = $subsystem.'-'.$port->{'physicalLocation'}.'-'.$port->{'id'};
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $port->{'sentBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $port->{'receivedBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $port->{'sentPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $port->{'receivedPackets'}[0]);

        # parents: SR-IOV Adapter, SR-IOV Physical
        my $sriov_adapter_id = $port_uid;
        if ( $sriov_adapter_id =~ m/((.*)\-T\d+)\-S\d+$/ ) {
          # Location = ADAPTER - PHYSICAL - LOGICAL
          $self->{'conf'}{$subsystem}{$port_uid}{$RELATION_NAME_SRIOV_PHYS} = $1;
          $self->{'conf'}{$subsystem}{$port_uid}{$RELATION_NAME_SRIOV} = $2;
        }

        # connected LPAR
        if (defined $port->{'clientPartitionUUID'}) {
          my $client_partition_uuid = $port->{'clientPartitionUUID'};
          $self->{'conf'}{$subsystem}{$port_uid}{'clientPartitionUUID'} = $client_partition_uuid;

          # clientPartitionUUID is in non-standard form
          if ($client_partition_uuid =~ m/^(.{8})(.{4})(.{4})(.{4})(.{12})$/) {
            my $partition_uuid = "$1-$2-$3-$4-$5";
            $self->{'conf'}{$subsystem}{$port_uid}{$RELATION_NAME_LPAR} = $partition_uuid;
          }
          else {
            $self->{'conf'}{$subsystem}{$port_uid}{$RELATION_NAME_LPAR} = $client_partition_uuid;
          }
        }

        # VIOS could be parent
        $self->{'conf'}{$subsystem}{$port_uid}{$RELATION_NAME_VIOS} = $vios_uid;

        #architecture sriov logical ports
        if (!defined $self->{'architecture_duplicates_check'}->{$port_uid}){
          my $label = $port->{'id'} ? $port->{'id'} : $port_uid;
          my (@physLoc) = split('\.', $port_uid);
          $label    = $physLoc[-1] ? "$vios_label $label" : $label;
          my %arch = (
            'item_id'     => $port_uid,
            'label'       => $label,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}->{$subsystem}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$port_uid} = 1;

        }
      }
      #-------------------------------------------------------------------------------------------------
      # virtual Ethernet Adapters
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'virtualethernet';
      for my $adapter (@{ $netw->{'virtualEthernetAdapters'} }){

        if ( !defined $adapter->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [virtualethernet]: physicalLocation");
          next;
        }
        my $adapter_uid = $adapter->{'physicalLocation'};

        #my $adapter_uid = $subsystem.'-'.$adapter->{'physicalLocation'}.'-'.$adapter->{'id'};
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $adapter->{'sentBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $adapter->{'receivedBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $adapter->{'sentPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $adapter->{'receivedPackets'}[0]);

        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'sentPhysicalBytes'} = sprintf("%d", $adapter->{'sentPhysicalBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'receivedPhysicalBytes'} = sprintf("%d", $adapter->{'receivedPhysicalBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'sentPhysicalPackets'} = sprintf("%d", $adapter->{'sentPhysicalPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'receivedPhysicalPackets'} = sprintf("%d", $adapter->{'receivedPhysicalPackets'}[0]);

        #architecture virtual ethernet adapters
        if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
          my (@physLoc) = split('\.', $adapter->{'physicalLocation'});
          my $label = $physLoc[-1] ? $physLoc[-1] : $adapter_uid;

          my $phys_loc = $physLoc[-1] ? $physLoc[-1] : $adapter_uid;
          $phys_loc =~ s/.*\-V/V/;
          $label = "$phys_loc";

          my %arch = (
            'item_id'     => $adapter_uid,
            'label'       => $label,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}->{$subsystem}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;
        }
      }

      #-------------------------------------------------------------------------------------------------
      # Fiber Channel Adapters
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'fiber';
      for my $adapter (@{ $stor->{'fiberChannelAdapters'} }){

        if ( !defined $adapter->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [fiber]: physicalLocation");
          next;
        }
        my $adapter_uid = $adapter->{'physicalLocation'};

        #my $adapter_uid = $subsystem.'-'.$adapter->{'physicalLocation'}.'-'.$adapter->{'id'};
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'readBytes'} = sprintf("%d", $adapter->{'readBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'writeBytes'} = sprintf("%d", $adapter->{'writeBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfReads'} = sprintf("%d", $adapter->{'numOfReads'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfWrites'} = sprintf("%d", $adapter->{'numOfWrites'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'id'} = $adapter->{'id'};

        #architecture fiber adapters
        if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
          my (@physLoc) = split ('\.', $adapter->{'physicalLocation'});
          my $label = $adapter->{'id'} ? $adapter->{'id'} : $adapter_uid;
          $label    = $physLoc[-1] ? "$vios_label $label" : $label;

          #print "FIBER CHANNEL ADAPTER - UID: $adapter_uid, LABEL: $label";
          my %adapter_arch = (
              'item_id'     => $adapter_uid,
              'label'       => $label,
              'hw_type'     => $hw_type,
              'subsystem'   => $subsystem,
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'}
          );

          if (defined $adapter->{'wwpn'} && $adapter->{'wwpn'}) {
            $adapter_arch{'wwn'} = $adapter->{'wwpn'};
          }
          else {
            $self->{'logger'}->info("WARNING: no WWN - $subsystem $label [$adapter_uid]");
          }

          push(@{$self->{'architecture'}->{$subsystem}}, \%adapter_arch);
          $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;

        }
      }

      #-------------------------------------------------------------------------------------------------
      # generic Physical Adapters
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'genericphysical';
      for my $adapter (@{ $stor->{'genericPhysicalAdapters'} }){

        if ( !defined $adapter->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [genericphysical]: physicalLocation");
          next;
        }
        my $adapter_uid = $adapter->{'physicalLocation'};

        #my $adapter_uid = $subsystem.'-'.$adapter->{'physicalLocation'}.'-'.$adapter->{'id'};
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'readBytes'} = sprintf("%d", $adapter->{'readBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'writeBytes'} = sprintf("%d", $adapter->{'writeBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfReads'} = sprintf("%d", $adapter->{'numOfReads'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfWrites'} = sprintf("%d", $adapter->{'numOfWrites'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'id'} = $adapter->{'id'};
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'type'} = $adapter->{'type'};
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'transmittedBytes'} = $adapter->{'transmittedBytes'}[0];
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'runningSpeed'} = $adapter->{'runningSpeed'}[0];
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'wwpn'} = $adapter->{'wwpn'};
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfPorts'} = $adapter->{'numOfPorts'};

        #architecture fiber adapters
        if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
          my $label = $adapter->{'id'} ? $adapter->{'id'} : $adapter_uid;
          my (@physLoc) = split('\.', $adapter->{'physicalLocation'});
          $label    = $physLoc[-1] ? "$vios_label $label" : $label;
          my %adapter_arch = (
            'item_id'     => $adapter_uid,
            'label'       => $label,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}{$subsystem}}, \%adapter_arch);
          $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;
        }
      }

      #-------------------------------------------------------------------------------------------------
      # generic Virtual Adapters
      #-------------------------------------------------------------------------------------------------
      $subsystem = 'genericvirtual';
      for my $adapter (@{ $stor->{'genericVirtualAdapters'} }){
        #my $adapter_uid = $subsystem.'-'.$adapter->{'physicalLocation'}.'-'.$adapter->{'id'};

        if ( !defined $adapter->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [genericvirtual]: physicalLocation");
          next;
        }
        my $adapter_uid = $adapter->{'physicalLocation'};

        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'readBytes'} = sprintf("%d", $adapter->{'readBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'writeBytes'} = sprintf("%d", $adapter->{'writeBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfReads'} = sprintf("%d", $adapter->{'numOfReads'}[0]);
        $data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfWrites'} = sprintf("%d", $adapter->{'numOfWrites'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'id'} = $adapter->{'id'};
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'type'} = $adapter->{'type'};
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'transmittedBytes'} = $adapter->{'transmittedBytes'}[0];
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'runningSpeed'} = $adapter->{'runningSpeed'}[0];
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'wwpn'} = $adapter->{'wwpn'};
        #$data_out->{$hw_type}{$subsystem}{$adapter_uid}{$timeStamp}{'numOfPorts'} = $adapter->{'numOfPorts'};


        #architecture fiber adapters
        if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
          my $label = $adapter->{'id'} ? $adapter->{'id'} : $adapter_uid;
          my (@physLocParts) = split('\.', $adapter->{'physicalLocation'});
          $label    = $physLocParts[-1] ? "$vios_label $label" : $label;
          my %adapter_arch = (
              'item_id'     => $adapter_uid,
              'label'       => $label,
              'hw_type'     => $hw_type,
              'subsystem'   => $subsystem,
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}{$subsystem}}, \%adapter_arch);
          $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;

        }
      }

      #-------------------------------------------------------------------------------------------------
      # Shared Storage pools
      #-------------------------------------------------------------------------------------------------
      # NOTE: not used
      $subsystem = 'sharedstoragepool';
      for my $pool (@{ $stor->{'sharedStoragePools'} }){
        #my $pool_uid = $subsystem.'-'.$pool->{'id'};

        if ( !defined $pool->{'id'} ) {
          $self->{'logger'}->info("Undefined ID [sharedstoragepool]: id");
          next;
        }
        my $pool_uid = $pool->{'id'};

        $data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'numOfReads'} = sprintf("%d", $pool->{'numOfReads'}[0]);
        $data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'numOfWrites'} = sprintf("%d", $pool->{'numOfWrites'}[0]);
        $data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'readBytes'} = sprintf("%d", $pool->{'readBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'writeBytes'} = sprintf("%d", $pool->{'writeBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'usedSpace'} = sprintf("%d", $pool->{'usedSpace'}[0]);
        $data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'totalSpace'} = sprintf("%d", $pool->{'totalSpace'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$pool_uid}{$timeStamp}{'id'} = $pool->{'id'};

        #architecture shared storage pools
        if (!defined $self->{'architecture_duplicates_check'}->{$pool_uid}){
          my %pool_arch = (
              'item_id'     => $pool_uid,
              'label'       => $pool_uid,
              'hw_type'     => $hw_type,
              'subsystem'   => $subsystem,
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}{$subsystem}}, \%pool_arch);
          $self->{'architecture_duplicates_check'}->{$pool_uid} = 1;
        }
      }
      $subsystem=undef;
    }

    #-------------------------------------------------------------------------------------------------
    # SERVER: CPU, Memory
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'server';
    # Physical Processor, these are metrics from API that we do not use now. It might be enabled in future.
    # NOTE: why is utilizedProcUnitsPhysicalProcessor duplicated as cpu_physical_cores?
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedProcUnitsPhysicalProcessor'} = defined $serverPhysicalProcessorPool->{'assignedProcUnits'}[0] ? $serverPhysicalProcessorPool->{'assignedProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'utilizedProcUnitsPhysicalProcessor'} = defined $serverPhysicalProcessorPool->{'utilizedProcUnits'}[0] ? $serverPhysicalProcessorPool->{'utilizedProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'availableProcUnitsPhysicalProcessor'} = defined $serverPhysicalProcessorPool->{'availableProcUnits'}[0] ? $serverPhysicalProcessorPool->{'availableProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configuredProcUnitsPhysicalProcessor'} = defined $serverPhysicalProcessorPool->{'configuredProcUnits'}[0] ? $serverPhysicalProcessorPool->{'configuredProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'borrowedProcUnitsPhysicalProcessor'} = defined $serverPhysicalProcessorPool->{'borrowedProcUnits'}[0] ? $serverPhysicalProcessorPool->{'borrowedProcUnits'}[0] : undef;

    # new configured
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedMinusBorrowed'} = (defined $serverPhysicalProcessorPool->{'assignedProcUnits'}[0] && defined $serverPhysicalProcessorPool->{'borrowedProcUnits'}[0])? $serverPhysicalProcessorPool->{'assignedProcUnits'}[0]-$serverPhysicalProcessorPool->{'borrowedProcUnits'}[0] : undef;

    # Server Processor
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'systemFirmwareUtilUtilizedProcUnits'} = defined $systemFirmwareUtil->{'utilizedProcUnits'}[0] ? $systemFirmwareUtil->{'utilizedProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} = defined $serverProcessor->{'utilizedProcUnits'}[0] ? $serverProcessor->{'utilizedProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} = defined $serverProcessor->{'utilizedProcUnitsDeductIdle'}[0] ? $serverProcessor->{'utilizedProcUnitsDeductIdle'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'} = defined $serverProcessor->{'configurableProcUnits'}[0] ? $serverProcessor->{'configurableProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'availableProcUnits'} = defined $serverProcessor->{'availableProcUnits'}[0] ? $serverProcessor->{'availableProcUnits'}[0] : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'totalProcUnits'} = defined $serverProcessor->{'totalProcUnits'}[0] ? $serverProcessor->{'totalProcUnits'}[0] : undef;
    # NOTE
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedProcUnits'} = defined $serverProcessor->{'configurableProcUnits'}[0] ? $serverProcessor->{'configurableProcUnits'}[0] - $serverProcessor->{'availableProcUnits'}[0] : undef;

    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} = $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_utilization_cores'};
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'}    = $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_physical_cores'};

    # Prioritize API response
    if ( defined $serverProcessor->{'utilizedProcUnitsDeductIdle'}[0] ) {
      $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} = $serverProcessor->{'utilizedProcUnitsDeductIdle'}[0];
    }

    # Never negative (make more global?)
    if (
      defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'}
      && $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} < 0
    ) {
      $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} = undef;
    }

    if (
      defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'}
      && $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} < 0
    ) {
      $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} = undef;
    }

    # Never above limit (chosen limiting metric: configurableProcUnits)
    if ( defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} &&
         defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'} &&
         $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} > $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'}
        ) {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} = undef;
    }

    if ( defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} &&
         defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'} &&
         $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} > $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'}
        ) {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} = undef;
    }

    if ( defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'utilizedProcUnitsPhysicalProcessor'} &&
         defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'} &&
         $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'utilizedProcUnitsPhysicalProcessor'} > $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableProcUnits'}
        ) {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'utilizedProcUnitsPhysicalProcessor'} = undef;
    }

    # create these metrics manually and store to DB. They are not present in the HMC API.
    #$data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedProcUnitsPercent'} = defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedProcUnits'} ? sprintf("%d", 100 * ( $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedProcUnits'} ) ) : undef;
    # NOTE: division to % is CPU_metric/configurable, not CPU_metric/configurable
    if ( defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} ) {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_percent'} = defined $serverProcessor->{'configurableProcUnits'}[0] ? sprintf("%d", 100 * ( $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_cores'} / $serverProcessor->{'configurableProcUnits'}[0] ) ) : undef;
    }
    else {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_physical_percent'} = undef;
    }

    if ( defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} ) {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_percent'} = (
          defined $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'}
          && defined $serverProcessor->{'configurableProcUnits'}[0]
          && $serverProcessor->{'configurableProcUnits'}[0]
        ) ? sprintf("%d", 100 * ( $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_cores'} / $serverProcessor->{'configurableProcUnits'}[0] ) ) : undef;
    }
    else {
        $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'cpu_utilization_percent'} = undef;
    }

    # Server Memory
    # convert MiB to bytes to be stored in DB.
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'systemFirmwareUtilAssignedMem'} = defined $systemFirmwareUtil->{'assignedMem'}[0] ? sprintf("%d", $systemFirmwareUtil->{'assignedMem'}[0] * $convertValues->{'assignedMem'}) : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'configurableMem'} = defined $serverMemory->{'configurableMem'}[0] ? sprintf("%d", $serverMemory->{'configurableMem'}[0] * $convertValues->{'configurableMem'}) : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'assignedMemToLpars'} = defined $serverMemory->{'assignedMemToLpars'}[0] ? sprintf("%d", $serverMemory->{'assignedMemToLpars'}[0] * $convertValues->{'assignedMemToLpars'}) : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'availableMem'} = defined $serverMemory->{'availableMem'}[0] ? sprintf("%d", $serverMemory->{'availableMem'}[0] * $convertValues->{'availableMem'}) : undef;
    $data_out->{$hw_type}{$subsystem}{$server_uid}{$timeStamp}{'totalMem'} = defined $serverMemory->{'totalMem'}[0] ? sprintf("%d", $serverMemory->{'totalMem'}[0] * $convertValues->{'totalMem'}) : undef;

    #-------------------------------------------------------------------------------------------------
    # HEA
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'hea';
    for my $adapter (@{$serverNetwork->{'headapters'}}){
      for my $port (@{$adapter->{'physicalPorts'}}){

        if (  !defined $port->{'physicalLocation'} ) {
          $self->{'logger'}->info("Undefined ID [$subsystem]: physicalLocation");
          next;
        }

        my $port_uid = $port->{'physicalLocation'};
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $port->{'sentBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $port->{'receivedBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $port->{'sentPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $port->{'receivedPackets'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'id'} = $port->{'id'};
        #$data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'type'} = $port->{'type'};

        # architecture hea
        if (!defined $self->{'architecture_duplicates_check'}->{$port_uid}){
          my $label = $port_uid;
          my (@physLoc) = split('\.', $port->{'physicalLocation'});
          $label    = $physLoc[-1] ? "$label" : $label;
          my %port_arch = (
              'item_id'     => $port_uid,
              'label'       => $label,
              'hw_type'     => $hw_type,
              'subsystem'   => $subsystem,
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}->{$subsystem}}, \%port_arch);
          $self->{'architecture_duplicates_check'}->{$port_uid} = 1;
        }
      }
    }

    #-------------------------------------------------------------------------------------------------
    # SR-IOV Physical
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'sriovphysical';
    for my $adapter (@{$serverNetwork->{'sriovAdapters'}}){
      for my $port (@{$adapter->{'physicalPorts'}}){

        if (  !defined $port->{'physicalLocation'} ) {
            $self->{'logger'}->info("Undefined ID [$subsystem]: physicalLocation");
            next;
        }
        my $port_uid = $port->{'physicalLocation'};

        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $port->{'sentBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $port->{'receivedBytes'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $port->{'sentPackets'}[0]);
        $data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $port->{'receivedPackets'}[0]);
        #$data_out->{$hw_type}{$subsystem}{$port_uid}{$timeStamp}{'id'} = $port->{'id'};



        if (!defined $self->{'architecture_duplicates_check'}->{$port_uid}){
          my %port_arch = (
              'item_id'     => $port_uid,
              'label'       => $port_uid,
              'hw_type'     => $hw_type,
              'subsystem'   => $subsystem,
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'}
          );
          push(@{$self->{'architecture'}->{$subsystem}}, \%port_arch);
          $self->{'architecture_duplicates_check'}->{$port_uid} = 1;
        }
      }
    }

    #-------------------------------------------------------------------------------------------------
    # Server Shared Processor Pool
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'pool';
    for my $spp (@{$serverSharedProcessorPool}){
      my $PoolID  = $spp->{'id'};
      my $pool = $shared_processor_pools->{$server_uid}{'SharedProcessorPool'}{$PoolID};
      my $PoolUID = defined $pool->{'uid'} ? $pool->{'uid'} : undef;
      my $PoolName = defined $pool->{'label'} ? $pool->{'label'} : undef;

      if (!defined $PoolUID){
        $self->{'logger'}->error("PoolUID not defined for Shared Processor Pool $PoolID on $server_uid. Skipping Shared Processor Pool $PoolID.");
        next;
      }

      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'maximumProcessingUnits'} = defined $pool->{'MaximumProcessingUnits'} ? $pool->{'MaximumProcessingUnits'} : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'reservedProcessingUnits'} = defined $pool->{'CurrentReservedProcessingUnits'} ? $pool->{'CurrentReservedProcessingUnits'} : undef;

      # shared processor pool conf_out
      #$data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'id'} = defined $spp->{'id'} ? $spp->{'id'} : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'configuredProcUnits'} = defined $spp->{'configuredProcUnits'}[0] ? $spp->{'configuredProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'borrowedProcUnits'} = defined $spp->{'borrowedProcUnits'}[0] ? $spp->{'borrowedProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'assignedProcUnits'} = defined $spp->{'assignedProcUnits'}[0] ? $spp->{'assignedProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'utilizedProcUnits'} = defined $spp->{'utilizedProcUnits'}[0] ? $spp->{'utilizedProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'availableProcUnits'} = defined $spp->{'availableProcUnits'}[0] ? $spp->{'availableProcUnits'}[0] : undef;
      $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'totalUtilizedProcUnitsPercent'} = (defined $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'utilizedProcUnits'} && $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'assignedProcUnits'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'utilizedProcUnits'} / $data_out->{$hw_type}{$subsystem}{$PoolUID}{$timeStamp}{'assignedProcUnits'})): undef;

      if (!defined $self->{'architecture_duplicates_check'}->{$PoolUID}){

        $self->{'conf'}{$subsystem}{$PoolUID}{'AssignedProcUnits'} = defined $spp->{'assignedProcUnits'}[0] ? $spp->{'assignedProcUnits'}[0] : undef;
        $self->{'conf'}{$subsystem}{$PoolUID}{'ConfiguredProcUnits'} = defined $spp->{'configuredProcUnits'}[0] ? $spp->{'configuredProcUnits'}[0] : undef;

        #architecture shared processor pool
        my $label = $PoolName || $PoolUID;
        my %spp_arch = (
          'item_id'     => $PoolUID,
          'label'       => $label,
          'hw_type'     => $hw_type,
          'subsystem'   => $subsystem,
          'parents'     => [$server_uid],
          'hostcfg_id'  => $self->{'hostcfg_id'}
        );
        $self->{'architecture_duplicates_check'}->{$PoolUID} = 1;
        push(@{$self->{'architecture'}->{$subsystem}}, \%spp_arch);
      }
    }
    $subsystem = undef;
  }

  # Send microservice_data_into_db to backend
  if (defined $processedJsonContent->{'systemUtil'}{'utilSamples'}->[-1]){
    $self->{'microservice_data_into_db'}{'LastFetchTimeServer'} = str2time($processedJsonContent->{'systemUtil'}{'utilSamples'}->[-1]->{'sampleInfo'}{'timeStamp'});
    $self->{'microservice_data_into_db'}{'LastFetchTimeServerHuman'} = $processedJsonContent->{'systemUtil'}{'utilSamples'}->[-1]->{'sampleInfo'}{'timeStamp'};
  }
  else {
    $self->{'logger'}->error("No samples for processed metrics JSONs found for $server_uid");
    $self->{'microservice_data_into_db'}{'LastFetchTimeServer'} = undef;
  }

  #$self->{'logger'}->error("SAMPLE: -- " . $processedJsonContent->{'systemUtil'}{'utilSamples'}->[-1]->{'sampleInfo'}{'timeStamp'} ." -> " . str2time($processedJsonContent->{'systemUtil'}{'utilSamples'}->[-1]->{'sampleInfo'}{'timeStamp'}));

  return 0;
}

sub collect_lpar_performance {
  my ($self, $data_out, $sample, $server_uid, $server_cpu_data) = @_;
  my $subsystem = 'vm';

  $self->{'logger'}->info("collect_lpar_performance - server $server_uid");

  if (checkInputParams($self, $sample, $server_uid)){
    $self->{'logger'}->error("collect_lpar_performance Params error, $self, $sample, $server_uid");
    return {};
  }
  else {
    $self->{'logger'}->debug("collect_lpar_performance Params seem ok, $self, $sample, $server_uid");
  }

  my $link  = $sample->{'link'};
  my $sample2 = $self->getServerProcessedSample($link);
  my $processedJsonLink = $sample2->{'link'};
  my $processedJsonContent = $self->getJsonContent($processedJsonLink);
  my $utilSamples = $processedJsonContent->{'systemUtil'}{'utilSamples'};

  if (!%{$processedJsonContent}){
    $self->{'logger'}->error("No LPARs processed metrics JSONs found for $server_uid");
  }

  for (my $i=0; $i<$self->lpar_multiplicator(); $i++){
    my $sim_counter = 0;
    for my $sample (@{$utilSamples}){

      my $timeStamp = str2time ( $sample->{'sampleInfo'}{'timeStamp'} );

      if ($self->api_simulation_mode()  && hostname_activates_simulation_mode($self->{'host_primary'})) {
        $timeStamp = $self->{'INIT_TIME'} - $sim_counter * 30;
        $sim_counter = $sim_counter + 1;
      }

      #lpar performance data
      # convert MiB to bytes to be stored in DB.
      my $lparsUtil = $sample->{'lparsUtil'};


      for my $lpar (@{$lparsUtil}){
        my $lpar_uid = $lpar->{'uuid'};
        my $lpar_label = $lpar->{'name'};

        if (defined $self->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'}
            && $self->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'} eq $lpar_label) {

          $self->{'SYSTEMUTIL_DAY_LPAR_READY'} = 1;
          push(@{$self->{'SYSTEMUTIL_DAY_LPAR_SAMPLES'}}, $lpar->{'processor'});
        }

        my $proc = $lpar->{'processor'};
        my $mem = $lpar->{'memory'};

        if (!defined $lpar_uid){
          $self->{'logger'}->error("lpar_uid not defined for $lpar_label on $server_uid.");
          next;
        }
        if ($i>0){
          $lpar_uid = "$lpar_uid$i";
          $lpar_label = "$lpar_label-copy-$i";
        }

        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'maxVirtualProcessors'}      = $proc->{'maxVirtualProcessors'}[0] ? sprintf("%d", $proc->{'maxVirtualProcessors'}[0]) : undef;
        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'}  = $proc->{'currentVirtualProcessors'}[0] > 0 ? sprintf("%d", $proc->{'currentVirtualProcessors'}[0]) : sprintf("%d", $proc->{'entitledProcUnits'}[0]);
        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'}         = defined $proc->{'entitledProcUnits'}[0] ? $proc->{'entitledProcUnits'}[0] : undef;
        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'maxProcUnits'}              = defined $proc->{'maxProcUnits'}[0] ? $proc->{'maxProcUnits'}[0] : undef;
        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'logicalMem'}                = defined $mem->{'logicalMem'}[0] ? sprintf("%d", $mem->{'logicalMem'}[0] * $convertValues->{'logicalMem'}) : undef;
        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'backedPhysicalMem'}         = defined $mem->{'backedPhysicalMem'}[0] ? sprintf("%d", $mem->{'backedPhysicalMem'}[0]* $convertValues->{'backedPhysicalMem'}) : undef;
        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'virtualPersistentMem'}      = defined $mem->{'virtualPersistentMem'}[0] ? sprintf("%d", $mem->{'virtualPersistentMem'}[0]* $convertValues->{'virtualPersistentMem'}) : undef;

        #
        # 1. use utilizedProcUnitsDeductIdle and idleProcUnits
        #  usage = utilizedProcUnitsDeductIdle
        #  phys  = utilizedProcUnitsDeductIdle + idleProcUnits
        #
        # 2. usage = capped + uncapped - idle
        #   - if usage < 0 (<=> unrealistic (?) idle)  => set usage = undef - That indicated some problem with returned idle
        #       - condition: dedicated LPAR + kvm + VM x86 win XP
        #       - condition: VIOS in mode shared_idle_procs_always -> idle could be > cap + uncapped
        # 3. If response includes utilizedProcUnitsDeductIdle, use it as usage regardless of the previous steps!
        #
        # 4. sum usage to server sum, if undefined usage, add 0
        #   - TODO: if all lpar usages are undef, then sum = undef
        if (  defined $proc->{'utilizedProcUnitsDeductIdle'}[0] &&
              defined $proc->{'idleProcUnits'}[0]) {
          # use this computation first, shared_idle_procs_always mode returns idle > cap + uncap
          my $cpu_physical = $proc->{'utilizedProcUnitsDeductIdle'}[0] + $proc->{'idleProcUnits'}[0];
          my $cpu_usage    = $proc->{'utilizedProcUnitsDeductIdle'}[0];

          if ( defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'} ) {
            if ( ($cpu_physical+0.0) > ($data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'}+0.01))  { # NOTE: 0.01 used in order for perls > to work
              # prevention: extreme idle value
              $cpu_physical = undef;
              #$self->{'logger'}->error("lpar_uid not defined for $lpar_label on $server_uid -  phys: $cpu_physical virt: $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'} ENT: $proc->{'entitledProcUnits'}[0] BEFORE: $proc->{'currentVirtualProcessors'}[0] MAX:$data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'maxVirtualProcessors'} IDLE: $proc->{'idleProcUnits'}[0] ");
            }
          }

          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'}    = $cpu_physical;
          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} = $cpu_usage;
        }
        elsif ( defined $proc->{'utilizedCappedProcUnits'}[0] &&
                defined $proc->{'utilizedUncappedProcUnits'}[0] &&
                defined $proc->{'idleProcUnits'}[0]) {

          # just for clarity
          my $cpu_util_capped   = $proc->{'utilizedCappedProcUnits'}[0];
          my $cpu_util_uncapped = $proc->{'utilizedUncappedProcUnits'}[0];
          my $cpu_idle          = $proc->{'idleProcUnits'}[0];

          my $cpu_physical = $cpu_util_capped + $cpu_util_uncapped;
          my $cpu_usage    = $cpu_util_capped + $cpu_util_uncapped - $cpu_idle;

          if ( $cpu_usage < 0 ) {
            $cpu_usage = undef;
          }

          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'}    = $cpu_physical;
          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} = $cpu_usage;
        }
        else {
          #rest_api_log("PROBLEM: unexpected metrics");

          if ( defined $proc->{'utilizedProcUnits'}[0] && defined $proc->{'utilizedProcUnitsDeductIdle'}[0] ) {
            $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'}    = $proc->{'utilizedProcUnits'}[0];
            $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} = $proc->{'utilizedProcUnitsDeductIdle'}[0];
          }
          elsif ( defined $proc->{'utilizedProcUnits'}[0] ) {
            $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'}    = $proc->{'utilizedProcUnits'}[0];
            $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} = undef;
          }
          else {
            # NOT DONE!
            # TODO: all API possibilities
            #rest_api_log("PROBLEM: expected metrics NOT FOUND!");

            $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'}    = undef;
            $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} = undef;
          }

        }

        # if API returns usage, use it
        if ( defined $proc->{'utilizedProcUnitsDeductIdle'}[0] ) {
          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} = $proc->{'utilizedProcUnitsDeductIdle'}[0];
        }

        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'idleProcUnits'} = $proc->{'idleProcUnits'}[0];

        if ( defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} ) {
          $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_utilization_cores'} += $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'};
        }
        else {
          $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_utilization_cores'} += 0;
        }

        if ( defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'} ) {
          $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_physical_cores'}    += $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'};
        }
        else {
          $server_cpu_data->{$server_uid}{$timeStamp}{'cpu_physical_cores'} += 0;
        }

        if (defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'idleProcUnits'} ){
          $server_cpu_data->{$server_uid}{$timeStamp}{'idle'} += $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'idleProcUnits'};
        }
        else {
          $server_cpu_data->{$server_uid}{$timeStamp}{'idle'} += 0;
        }

        $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnitsPercent'} = (defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'} && $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'})) : undef;

        if (defined $proc->{'mode'} && $proc->{'mode'} eq "cap") {
          # capped LPAR == use entitlement as CPU limit for %
          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_percent'} = (
            defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'}
            && $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'} != 0)
            ?
            sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'}))
            :
            undef;

          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_percent'} = (
            defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'}
            && defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'}
            && $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'} != 0)
            ?
            sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} / $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'entitledProcUnits'}))
            :
            undef;
        }
        else {
          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_percent'} = (defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'} && $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_physical_cores'} / $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'})) : undef;
          $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_percent'} = (defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} && defined $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'} && $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'} != 0) ? sprintf("%d", (100 * $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'cpu_utilization_cores'} / $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{'currentVirtualProcessors'})) : undef;
        }

        if (defined $lpar->{'network'}) {
          #-------------------------------------------------------------------------------------------------
          # virtual Ethernet Adapters - Power10+
          #-------------------------------------------------------------------------------------------------
          my $netw = $lpar->{'network'};
          my $veth_subsystem = 'virtualethernet';

          for my $adapter (@{ $netw->{'virtualEthernetAdapters'} }){

            if ( !defined $adapter->{'physicalLocation'} ) {
              $self->{'logger'}->info("Undefined ID [virtualethernet]: physicalLocation");
              next;
            }
            my $adapter_uid = $adapter->{'physicalLocation'};

            #my $adapter_uid = $subsystem.'-'.$adapter->{'physicalLocation'}.'-'.$adapter->{'id'};
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'sentBytes'} = sprintf("%d", $adapter->{'sentBytes'}[0]);
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'receivedBytes'} = sprintf("%d", $adapter->{'receivedBytes'}[0]);
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'sentPackets'} = sprintf("%d", $adapter->{'sentPackets'}[0]);
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'receivedPackets'} = sprintf("%d", $adapter->{'receivedPackets'}[0]);

            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'sentPhysicalBytes'} = sprintf("%d", $adapter->{'sentPhysicalBytes'}[0]);
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'receivedPhysicalBytes'} = sprintf("%d", $adapter->{'receivedPhysicalBytes'}[0]);
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'sentPhysicalPackets'} = sprintf("%d", $adapter->{'sentPhysicalPackets'}[0]);
            $data_out->{$hw_type}{$veth_subsystem}{$adapter_uid}{$timeStamp}{'receivedPhysicalPackets'} = sprintf("%d", $adapter->{'receivedPhysicalPackets'}[0]);

            #architecture virtual ethernet adapters
            if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
              my (@physLoc) = split('\.', $adapter->{'physicalLocation'});
              my $label =  $adapter->{'sharedEthernetAdapterId'};
              my $phys_loc = $physLoc[-1] ? $physLoc[-1] : $adapter_uid;
              $phys_loc =~ s/.*\-V/V/;
              $label = "$phys_loc";
              #$physLoc[-1] ? $physLoc[-1] : $adapter_uid;
              my %arch = (
                'item_id'     => $adapter_uid,
                'label'       => $label,
                'hw_type'     => $hw_type,
                'subsystem'   => $veth_subsystem,
                'parents'     => [ $server_uid, $lpar_uid ],
                'hostcfg_id'  => $self->{'hostcfg_id'}
              );
              push(@{$self->{'architecture'}->{$veth_subsystem}}, \%arch);
              $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;
            }
          }
        }


        #
        # LPM
        #
        my @lpm_metrics = (
          'cpu_physical_cores',
          'cpu_utilization_cores',
          'cpu_physical_percent',
          'cpu_utilization_percent',
        );
        for my $lpm_metric (@lpm_metrics) {
          $data_out->{$hw_type}{"server_vm"}{"$server_uid-$lpar_uid"}{$timeStamp}{$lpm_metric} = $data_out->{$hw_type}{$subsystem}{$lpar_uid}{$timeStamp}{$lpm_metric};
        }

      }
    }
  }

  if (defined $utilSamples->[-1]){
    $self->{'microservice_data_into_db'}->{'LastFetchTimeLpar'} = str2time($utilSamples->[-1]->{'sampleInfo'}{'timeStamp'});
    $self->{'microservice_data_into_db'}->{'LastFetchTimeLparHuman'} = $utilSamples->[-1]->{'sampleInfo'}{'timeStamp'};
  }
  else {
    $self->{'logger'}->error("No JSON samples found found for $server_uid");
    $self->{'microservice_data_into_db'}->{'LastFetchTimeLpar'} = undef;
  }

  #$self->{'logger'}->error("SAMPLE: -- " . $utilSamples->[-1]->{'sampleInfo'}{'timeStamp'} ." -> " . str2time($utilSamples->[-1]->{'sampleInfo'}{'timeStamp'}));

  return 0;
}


sub collect_detail_server_configuration {
  my ($self, $conf_out, $configurationMetricsServer) = @_;

  if (checkInputParams($self, $conf_out, $configurationMetricsServer)){
    $self->{'logger'}->error("collect_detail_server_configuration Params error $self, $conf_out, $configurationMetricsServer");
    return {};
  }
  else {
    $self->{'logger'}->debug("collect_detail_server_configuration Params seem ok $self, $conf_out, $configurationMetricsServer");
  }

  my $server_uid = defined $configurationMetricsServer->{'Metadata'}{'Atom'}{'AtomID'} ? $configurationMetricsServer->{'Metadata'}{'Atom'}{'AtomID'} : undef;
  my $server_name = defined $configurationMetricsServer->{'SystemName'}{'content'} ? $configurationMetricsServer->{'SystemName'}{'content'} : undef;

  if (!defined $server_uid){
    $self->{'logger'}->error("error in collect_detail_server_configuration, not defined server uid");
    return 1;
  }

  #
  # RESOURCE GROUP (P11+)
  #
  my $resource_group_data = $self->apiRequest('GET', 'application/xml', "/rest/api/uom/ManagedSystem/$server_uid/ResourceGroup");

  eval {
    if (hash_check($resource_group_data)
        && defined $resource_group_data->{'entry'}) {

      for my $res_grp_id  (keys %{$resource_group_data->{'entry'}}) {

        if (defined $resource_group_data->{'entry'}{'content'}) {
          # case: single resource group
          $res_grp_id = 'content';
        }

        my %single_grp = ();
        if ($res_grp_id eq "content") {
          # exits loop at the end in this case
          %single_grp = %{$resource_group_data->{'entry'}{'content'}{'ResourceGroup:ResourceGroup'}};
        }
        else {
          %single_grp = %{$resource_group_data->{'entry'}{$res_grp_id}{'content'}{'ResourceGroup:ResourceGroup'}};
        }

        my $resource_group_uuid = $single_grp{"Metadata"}{"Atom"}{"AtomID"};
        my $resource_group_name = $single_grp{"Name"}{"content"};
        my $resource_group_id = $single_grp{"ResourceGroupID"}{"content"};

        if (!defined $self->{'architecture_duplicates_check'}->{$resource_group_uuid}){
          my %arch = (
              'item_id'     => $resource_group_uuid,
              'label'       => $resource_group_name,
              'hw_type'     => $hw_type,
              'subsystem'   => 'resourcegroup',
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'},
          );
          push(@{$self->{'architecture'}{'resourcegroup'}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$resource_group_uuid} = 1;
        }

        #
        # LPAR mapping
        #
        #print Dumper $single_grp{"AssociatedPartitions"}{'link'};
        for my $link_element (@{to_array($single_grp{"AssociatedPartitions"}{'link'})}) {
          my $link = $link_element->{'href'};
          my @uuids = split('/',$link);
          my $lpar_uuid = $uuids[-1];
          $conf_out->{'vm'}{$lpar_uuid}{'AssociatedResourceGroup'} = $resource_group_uuid;
          $conf_out->{'vm'}{$lpar_uuid}{'AssociatedResourceGroupName'} = $resource_group_name;
        }

        #
        # Resource Group configuration
        #
        my @res_grp_confs = (
          "AffinityPriority",
          "CurrentAvailableProcessors",
          "CurrentProcessors",
          "CurrentProcessorsForAllOS",
          "CurrentProcessorsPerLinuxOrVIOS",
          "CurrentStealableProcessors",
          "DeconfiguredProcessors",
          "PendingProcessors",
          "PendingProcessorsForAllOS",
          "PendingProcessorsPerLinuxOrVIOS",
          "ResourceGroupID",
        );

        for my $metric (@res_grp_confs){
          if (defined $single_grp{$metric} && hash_check($single_grp{$metric})
          && defined $single_grp{$metric}{'content'}) {

            $conf_out->{'resourcegroup'}{$resource_group_uuid}{$metric} = $single_grp{$metric}{'content'};
          }
        }

        if ($res_grp_id eq "content") {
          # case: single resource group exception
          last;
        }

      }

    }
  };
  if ($@) {
    print STDERR "ERROR: Resource Group: $@";
  }

  #
  # Server configuration
  #
  my $different_units = { # TODO: REFACTOR THIS - check $convertValues as well
    'CurrentMemory' => 'MiB',
    'MinimumMemory' => 'MiB',
    'MaximumMemory' => 'MiB',
    'CurrentAvailableSystemMemory' => 'MiB',
    'CurrentMinimumMemory' => 'MiB',
    'CurrentMaximumMemory' => 'MiB',
    'DesiredMemory' => 'MiB',
    'RuntimeMemory' => 'MiB',
    'RuntimeMinimumMemory' => 'MiB'
  };

  my $subsystem = 'server';
  for my $metric (keys %{ $configurationMetricsServer }){
    eval {
        if ($metric eq 'SystemTime'){
          $conf_out->{$subsystem}{$server_uid}{$metric} = $configurationMetricsServer->{$metric}{'content'} / 1000  if ( ref($configurationMetricsServer->{$metric}) eq 'HASH' && defined $configurationMetricsServer->{$metric}{'content'});
        } else {
          $conf_out->{$subsystem}{$server_uid}{$metric} = $configurationMetricsServer->{$metric}{'content'}  if ( ref($configurationMetricsServer->{$metric}) eq 'HASH' && defined $configurationMetricsServer->{$metric}{'content'});
        }
    };
  }

  my $details = [
    'AssociatedSystemProcessorConfiguration',
    'AssociatedIPLConfiguration',
    'AssociatedIPLConfiguration' ,
    'AssociatedLogicalPartitions' ,
    'AssociatedReservedStorageDevicePool' ,
    'AssociatedSystemCapabilities' ,
    'AssociatedSystemIOConfiguration' ,
    'AssociatedSystemMemoryConfiguration' ,
    'AssociatedSystemProcessorConfiguration' ,
    'AssociatedSystemSecurity' ,
    'AssociatedVirtualIOServers' ,
    'EnergyManagementConfiguration' ,
    'MachineTypeModelAndSerialNumber' ,
    'MergedReferenceCode' ,
    'Metadata' ,
    'ReferenceCode' ,
    'ServicePartition' ,
    'SystemMigrationInformation',
  ];

  # SERVER details
  #   Configuration details
  #   IOAdapterChoice
  #   IOSlot
  #   IOBus
  #   SR-IOV
  for my $detail ( @{ $details } ){
    if ($detail eq 'AssociatedSystemIOConfiguration'){

      my $IOAdapters = $configurationMetricsServer->{$detail}{'IOAdapters'};
      my $IOBuses = $configurationMetricsServer->{$detail}{'IOBuses'};
      my $IOSlots = $configurationMetricsServer->{$detail}{'IOSlots'};

      for my $adapter (@{to_array($IOAdapters->{'IOAdapterChoice'})}){

        if ( ! defined $adapter->{'AdapterID'}{'content'}) {
            $self->{'logger'}->info("Undefined ID [ioadapter]: AdapterID");
            next;
        }
        my $adapter_uid = "$server_uid-$adapter->{'AdapterID'}{'content'}";

        my $adapter_name = $adapter->{'DeviceName'}{'content'};
        if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
          my %arch = (
              'item_id'     => $adapter_uid,
              'label'       => $adapter_name,
              'hw_type'     => $hw_type,
              'subsystem'   => 'ioadapter',
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'},
          );
          push(@{$self->{'architecture'}{'ioadapter'}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;
        }
        for my $adapter_conf_metric (keys %{$adapter}){
          eval {
            $conf_out->{'ioadapter'}{$adapter_uid}{$adapter_conf_metric} = $adapter->{$adapter_conf_metric}{'content'} if (defined $adapter->{$adapter_conf_metric}{'content'});
          }
        }
      }

      #
      # IO Slot
      #
      for my $slot (@{to_array($IOSlots->{'IOSlot'})}){

        if ( ! defined $slot->{'PCAdapterID'}{'content'} || ! defined $slot->{'RelatedIOAdapter'}{'IOAdapter'}{'AdapterID'}{'content'} ) {
            $self->{'logger'}->info("Undefined ID [ioslot]: PCAdapterID OR RelatedIOAdapter");
            next;
        }
        my $slot_uid = "$server_uid-$slot->{'PCAdapterID'}{'content'}-$slot->{'RelatedIOAdapter'}{'IOAdapter'}{'AdapterID'}{'content'}";

        my $slot_name = $slot->{'IOUnitPhysicalLocation'}{'content'};
        if (!defined $self->{'architecture_duplicates_check'}->{$slot_uid}){
          my %arch = (
              'item_id'     => $slot_uid,
              'label'       => $slot_name,
              'hw_type'     => $hw_type,
              'subsystem'   => 'ioslot',
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'},
          );
          push(@{$self->{'architecture'}{'ioslot'}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$slot_uid} = 1;
        }
        for my $slot_conf_metric (keys %{$slot}){
          eval {
            $conf_out->{'ioslot'}{$slot_uid}{$slot_conf_metric} = $slot->{$slot_conf_metric}{'content'} if (defined $slot->{$slot_conf_metric}{'content'});
          }
        }
      }

      #
      # IO Bus
      #
      for my $bus (@{ to_array($IOBuses->{'IOBus'}) }){

        if (!defined $bus->{'IOBusID'}{'content'} ) {
            $self->{'logger'}->info("Undefined ID [iobus]: IOBusID");
            next;
        }

        my $bus_uid = "$server_uid-$bus->{'IOBusID'}{'content'}";

        my $bus_name = $bus->{'BackplanePhysicalLocation'}{'content'};

        if (!defined $self->{'architecture_duplicates_check'}->{$bus_uid}){
          my %arch = (
              'item_id'     => $bus_uid,
              'label'       => $bus_name,
              'hw_type'     => $hw_type,
              'subsystem'   => 'iobus',
              'parents'     => [ $server_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'},
          );
          push(@{$self->{'architecture'}{'iobus'}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$bus_uid} = 1;
        }

        for my $bus_conf_metric (keys %{$bus}){
          eval {
            $conf_out->{'iobus'}{$bus_uid}{$bus_conf_metric} = $bus->{$bus_conf_metric}{'content'} if (defined $bus->{$bus_conf_metric}{'content'});
          }
        }
      }

      #
      # SR-IOV Adapters
      #
      if (defined $configurationMetricsServer->{'AssociatedSystemIOConfiguration'}{'SRIOVAdapters'}{'IOAdapterChoice'}) {
        my @sriov_adapters =  @{to_array($configurationMetricsServer->{'AssociatedSystemIOConfiguration'}{'SRIOVAdapters'}{'IOAdapterChoice'})};
        #my @sriov_depth = ( # HASHes
        #  'SRIOVRoCEPhysicalPorts',
        #  'EthernetLogicalPorts',
        #  'UnconfiguredLogicalPorts',
        #  'Metadata',
        #);

        my @sriov_conf = (
          'Personality',
          'Description',
          'PhysicalLocation',
          'IsFunctional',
          'AdapterState',
          'MaximumLogicalPortsSupported',
          'MaximumHugeDMALogicalPorts',
          'AdapterID' ,
          'SRIOVAdapterID',
          'AdapterMode',
        );

        for my $sriov_element (@sriov_adapters) {
          my $sriov_adapter = $sriov_element->{"SRIOVAdapter"};

          if (!defined $sriov_adapter->{'PhysicalLocation'}{'content'} || !$sriov_adapter->{'PhysicalLocation'}{'content'}) {
            $self->{'logger'}->info("Undefined ID [sriov]: PhysicalLocation");
            next;
          }

          my $sriov_location = $sriov_adapter->{'PhysicalLocation'}{'content'};

          if (!defined $self->{'architecture_duplicates_check'}->{$sriov_location}){
            my %arch = (
                'item_id'     => $sriov_location,
                'label'       => $sriov_location,
                'hw_type'     => $hw_type,
                'subsystem'   => 'sriov',
                'parents'     => [ $server_uid ],
                'hostcfg_id'  => $self->{'hostcfg_id'},
            );
            push(@{$self->{'architecture'}{'sriov'}}, \%arch);
            $self->{'architecture_duplicates_check'}->{$sriov_location} = 1;
          }

          for my $conf_name (@sriov_conf) {
            if (defined $sriov_adapter->{$conf_name}{'content'}) {
              print "$conf_name : $sriov_adapter->{$conf_name}{'content'} \n";
              $conf_out->{'sriov'}{$sriov_location}{$conf_name} = $sriov_adapter->{$conf_name}{'content'};
            }
          }

          if ( defined $sriov_adapter->{'SRIOVRoCEPhysicalPorts'}{'SRIOVRoCEPhysicalPort'} ) {
            my @sriov_physical = @{to_array($sriov_adapter->{'SRIOVRoCEPhysicalPorts'}{'SRIOVRoCEPhysicalPort'})};
            # EXPECTATION: SR-IOV Phys arch is saved during perf, otherwise this will fail
            # This response part is missing VIOS relation, which is used in label
            my @sriov_phys_conf = (
              'MinimumFCoECapacityGranularity',
              'SupportedPriorityAccessControlList',
              'MaxDiagnosticEthVFs',
              'MaximumDiagnosticsLogicalPorts',
              'LocationCode',
              'MaxPromiscousEthVFs',
              'MaximumVLANID',
              'MinimumVLANID',
              'ConfiguredRoCELogicalPorts',
              'MaxAllowedRoCEVLANs',
              'PortType',
              'ConfiguredFiberChannelOverEthernetLogicalPorts',
              'MaxDiagnosticRoCEVFs',
              'CurrentConnectionSpeed',
              'MaximumPortVLANID',
              'ConfiguredConnectionSpeed',
              'MinimumRoCECapacityGranularity',
              'MaxAllowedRoCEMACs',
              'FiberChannelTargetsRoundingValue',
              'ConfiguredMaxEthernetLogicalPorts',
              'MaxPromiscousRoCEVFs',
              'DefaultFiberChannelTargetsForNonBackingDevice',
              'ConfiguredMaxRoCELogicalPorts',
              'DefaultFiberChannelTargetsForBackingDevice',
              'MaximumAllowedEthVLANs',
              'ConfiguredEthernetLogicalPorts',
              'LinkStatus',
              'ConfiguredMTU',
              'MaximumPromiscuousLogicalPorts',
              'MaximumFiberChannelTargets',
              'MinimumEthernetCapacityGranularity',
              'PortLogicalPortLimit',
              'MinimumPortVLANID',
              'PhysicalPortID',
              'AllocatedCapacity',
              'MaximumAllowedEthMACs',
            );

            for my $sriov_physical_element (@sriov_physical) {
              if (!defined $sriov_physical_element->{'LocationCode'}{'content'} || !$sriov_physical_element->{'LocationCode'}{'content'}) {
                continue;
              }
              my $sriov_phys_id = $sriov_physical_element->{'LocationCode'}{'content'};

              for my $conf_key (@sriov_phys_conf) {
                if (ref($sriov_physical_element->{$conf_key}) eq "HASH" && defined $sriov_physical_element->{$conf_key}{'content'}) {
                  $conf_out->{'sriovphysical'}{$sriov_phys_id}{$conf_key} = $sriov_physical_element->{$conf_key}{'content'};
                }
              }

              # BELOW: workaround for problematic arch save, it should be replaced -> save as parent
              $conf_out->{'sriovphysical'}{$sriov_phys_id}{$RELATION_NAME_SRIOV} = $sriov_location;
            }

          }



        }

      }
    }

    #
    # Configuration details
    #
    for my $metric (keys %{ $configurationMetricsServer->{$detail} }){
        my $value;
        if (ref ($configurationMetricsServer->{$detail}{$metric}) eq 'HASH' && defined $configurationMetricsServer->{$detail}{$metric}{'content'}) {
          $value = $configurationMetricsServer->{$detail}{$metric}{'content'};
        }
        if (defined $convertValues->{$metric}){
          $value *= $convertValues->{$metric};
        }
        if (defined $value) {
          $conf_out->{$subsystem}{$server_uid}{$metric} = $value;
        }
    }
  }

  #============================================================================================
  # LPAR
  #============================================================================================
  # SOURCE: /rest/api/uom/ManagedSystem/$server_uuid/LogicalPartition
  $self->{'logger'}->info("Collecting LPAR Configuration data - server $server_name");

  my $lpar_url = "/rest/api/uom/ManagedSystem/$server_uid/LogicalPartition";
  $self->{'logger'}->info("Collecting LPAR Configuration data - $lpar_url");
  my $lpar_resp = $self->apiRequest('GET', 'application/xml', $lpar_url);
  my $lpars_array = reformat_item_response($lpar_resp, 'LogicalPartition:LogicalPartition');

  # process LPAR conf response
  for my $lpar_uid (keys %{ $lpars_array }){

    print "LPAR: $lpar_uid \n";
    my $lpar = $lpars_array->{$lpar_uid};

    #
    # HEALTH STATUS: LPAR
    #
    my $partitionState = $lpar->{'PartitionState'}{'content'} ? $lpar->{'PartitionState'}{'content'} : 'unknown';
    my $health_status;

    if ($partitionState eq 'running'){
      $conf_out->{'vm'}{$lpar_uid}{'power_state'} = 'on';
    }
    else {
      $conf_out->{'vm'}{$lpar_uid}{'power_state'} = 'off';
    }

    if ($partitionState eq 'running' || $partitionState eq 'not activated'){
        $health_status = 'ok';
    }
    else {
        $health_status = 'warning';
    }

    my %lpar_status = (
        'item_id' => $lpar_uid,
        'status'  => $health_status,
        'updated' => "".localtime()."",
        'data'    => $partitionState
    );
    push @{$self->{'status'}}, \%lpar_status;

    for my $metric (keys %{ $lpar }){
      eval {
        if (defined $different_units->{$metric}){
          $conf_out->{'vm'}{$lpar_uid}{$metric} = Xormon::returnBytes($lpar->{$metric}{'content'}, $different_units->{$metric}) if ( ref($lpar->{$metric}) eq 'HASH' && defined $lpar->{$metric}{'content'});
        }
        else {
          $conf_out->{'vm'}{$lpar_uid}{$metric} = $lpar->{$metric}{'content'}  if ( ref($lpar->{$metric}) eq 'HASH' && defined $lpar->{$metric}{'content'});
        }
      };
    }

    if ( defined $conf_out->{'vm'}{$lpar_uid}{'OperatingSystemVersion'} ) {
      # Reason: shorter label: from
      # IBM i Licensed Internal Code 7.2.0 410 9
      # to
      # IBM i 7.2.0 410 9
      $conf_out->{'vm'}{$lpar_uid}{'OperatingSystemVersion'} =~ s/Licensed Internal Code\s*//;

      # Reason: AIX OS version decomposition #2635
      # e.g. AIX 7.2 7200-05-08-2420
      if ($conf_out->{'vm'}{$lpar_uid}{'OperatingSystemVersion'} =~ m/AIX.*(\d\.\d+)\s+.*(\d{4})\-(\d{2})\-(\d{2})\-(\d{4})/) {
        $conf_out->{'vm'}{$lpar_uid}{'OperatingSystemAIXVersion'} = $1; # OR $2; 7.2 = 7200
        $conf_out->{'vm'}{$lpar_uid}{'OperatingSystemAIXTechnologyLevel'} = $3;
        $conf_out->{'vm'}{$lpar_uid}{'OperatingSystemAIXServicePack'} = $4;
      }
    }

    # TODO: excessive try-outs
    my $details = [
      'AssociatedManagedSystem',
      'AssociatedPartitionProfile',
      'ClientNetworkAdapters',
      'HostEthernetAdapterLogicalPorts',
      'Metadata',
      'PartitionCapabilities',
      'PartitionIOConfiguration',
      'PartitionMemoryConfiguration',
      'PartitionProcessorConfiguration',
      'PartitionProfiles',
      'PrimaryPagingServicePartition',
      'ProcessorPool',
      'ReferenceCode',
      'VirtualSCSIClientAdapters',
    ];
    my $details2 = [
      'CurrentSharedProcessorConfiguration',
      'SharedProcessorConfiguration',
      'DedicatedProcessorConfiguration',
      'CurrentDedicatedProcessorConfiguration',
      'TaggedIO',
      'CurrentPagingServicePartition',
      'PrimaryPagingServicePartition',

    ];
    # TODO: REDO excessive try-outs
    for my $detail (@{ $details }){
      for my $metric (keys %{$lpar->{$detail}}){
        my $value = $lpar->{$detail}{$metric}{'content'} if (ref ($lpar->{$detail}{$metric}) eq 'HASH' && defined $lpar->{$detail}{$metric}{'content'});
        if (defined $different_units->{$metric}){
          $conf_out->{'vm'}{$lpar_uid}{$metric} = Xormon::returnBytes($value, $different_units->{$metric})  if (defined $value );
        } else {
          $conf_out->{'vm'}{$lpar_uid}{$metric} = $value if (defined $value );
        }
        for my $detail2 (@{$details2}){
          for my $metric2 (keys %{ $lpar->{$detail}{$detail2} }){
            my $value2 = $lpar->{$detail}{$detail2}{$metric2}{'content'} if (ref ($lpar->{$detail}{$detail2}{$metric2}) eq 'HASH' && defined $lpar->{$detail}{$detail2}{$metric2}{'content'});
            if (defined $different_units->{$metric2}){
              $conf_out->{'vm'}{$lpar_uid}{$metric2} = Xormon::returnBytes($value2, $different_units->{$metric2})  if (defined $value2 );
            } else {
              $conf_out->{'vm'}{$lpar_uid}{$metric2} = $value2 if (defined $value2 );
            }
          }
        }
      }
    }

    #
    # LPAR NETWORK - Decicated vNIC
    #
    #my $vnic_all_data = $self->apiRequest('GET', 'application/xml', "/rest/api/uom/LogicalPartition/$lpar_uid/VirtualNICDedicated");
    if (  defined $lpar->{'DedicatedVirtualNICs'} &&
          ref($lpar->{'DedicatedVirtualNICs'}) eq "HASH" &&
          defined $lpar->{'DedicatedVirtualNICs'}{'link'}
      ) {
      $self->{'logger'}->info("vNIC collection started.");

      my @vnic_conf_keys = (
        'PortVLANID',
        'PortVLANIDPriority',
        'AllowedVLANIDs',
        'MACAddress',
        'AllowedOperatingSystemMACAddresses',
        'OSDeviceName',
        'DesiredMode',
        'DesiredCapacityPercentage',
        'LparName',
        'AutoPriorityFailover',
        'DesiredMaxCapacityPercentage',
      );

      my @vnic_links = @{to_array($lpar->{'DedicatedVirtualNICs'}{'link'})};
      # separate calls are not optimal
      for my $vnic_piece (@vnic_links) {
        if (
          hash_check($vnic_piece)
          && defined $vnic_piece->{'href'}
        ) {
          my $vnic_href = $vnic_piece->{'href'};
          my $vnic_id = basename($vnic_href);
          my $vnic_data = $self->apiRequest('GET', 'application/xml', $vnic_href);

          if (
            ! defined $vnic_data->{'content'}{'VirtualNICDedicated:VirtualNICDedicated'}
            || ! hash_check($vnic_data->{'content'}{'VirtualNICDedicated:VirtualNICDedicated'})
            || ! defined $vnic_data->{'content'}{'VirtualNICDedicated:VirtualNICDedicated'}{'Details'}
            || ! Power::hash_check($vnic_data->{'content'}{'VirtualNICDedicated:VirtualNICDedicated'}{'Details'})
          ) {
            $self->{'logger'}->info("Missing vNIC Detail - ID: $vnic_id");
            next;
          }

          my %vnic_details = %{$vnic_data->{'content'}{'VirtualNICDedicated:VirtualNICDedicated'}{'Details'}};

          my $vnic_name = "";

          if (
            %vnic_details
            && defined $vnic_details{'OSDeviceName'}
            && Power::hash_check($vnic_details{'OSDeviceName'})
            && defined $vnic_details{'OSDeviceName'}{'content'}
          ) {
            $vnic_name = $vnic_details{'OSDeviceName'}{'content'};
          }
          else {
            $self->{'logger'}->info("Missing vNIC name - ID: $vnic_id");
            next;
          }

          $self->generate_architecture(
            'label'       => $vnic_name,
            'item_id'     => $vnic_id,
            'subsystem'   => 'dedicated_vnic',
            'parents'     => [ $server_uid, $lpar_uid ],
          );

          if (%vnic_details) {
            for my $vnic_key (@vnic_conf_keys) {
              if (
                defined $vnic_details{$vnic_key}
                && Power::hash_check($vnic_details{$vnic_key})
                && defined $vnic_details{$vnic_key}{'content'}
              ) {
                $conf_out->{'dedicated_vnic'}{$vnic_id}{$vnic_key} = $vnic_details{$vnic_key}{'content'};
              }
            }
          }

          if (!defined $conf_out->{'vm'}{$lpar_uid}{"mac_address"}) {
            $conf_out->{'vm'}{$lpar_uid}{"mac_address"} = format_mac($vnic_details{'MACAddress'}{'content'});
          }
          else {
            $conf_out->{'vm'}{$lpar_uid}{"mac_address"} .= ", " . format_mac($vnic_details{'MACAddress'}{'content'});
          }

          #print Dumper $conf_out->{'dedicated_vnic'};
        }
      }

    }
    else {
      $self->{'logger'}->info("vNIC not found.");
    }

    #
    # LPAR NETWORK - Client Network Adapters
    #
    if (defined $lpar->{'ClientNetworkAdapters'}) {
      my @cna_configuration_keys = (
        "AllowedOperatingSystemMACAddresses",
        "AssociatedVirtualSwitch",
        "DynamicReconfigurationConnectorName",
        "HCNID",
        "LocalPartitionID",
        "LocationCode",
        "MACAddress",
        "Metadata",
        "PortVLANID",
        "QualityOfServicePriorityEnabled",
        "RequiredAdapter",
        "TaggedVLANSupported",
        "VariedOn",
        "VirtualNetworks",
        "VirtualSlotNumber",
        "VirtualSwitchID",
        "VirtualSwitchName",
      );
      my @client_network_adapters_data = @{to_array($lpar->{'ClientNetworkAdapters'})};

      for my $cna_piece (@client_network_adapters_data) {

        for my $cna_link_piece (@{to_array($cna_piece->{'link'})}) {
          my $lpar_client_network_adapter_link = $cna_link_piece->{'href'} || "";

          if (! $lpar_client_network_adapter_link) {
            next;
          }

          my $client_network_adapter_data = $self->apiRequest('GET', 'application/xml', $lpar_client_network_adapter_link);

          if ( ! defined $client_network_adapter_data->{'content'}{'ClientNetworkAdapter:ClientNetworkAdapter'}) {
            next;
          }

          my %client_network_adapter = %{$client_network_adapter_data->{'content'}{'ClientNetworkAdapter:ClientNetworkAdapter'}};

          my $adapter_uuid = $client_network_adapter{'Metadata'}{'Atom'}{'AtomID'};

          for my $cna_key (@cna_configuration_keys) {
            if (defined $client_network_adapter{$cna_key} && defined $client_network_adapter{$cna_key}{'content'}) {
              $conf_out->{'client_network_adapter'}{$adapter_uuid}{$cna_key} = $client_network_adapter{$cna_key}{'content'};
            }
          }

          my $cna_name = $client_network_adapter{'DynamicReconfigurationConnectorName'}{'content'} || "";
          $cna_name =~ s/.*\-V/V/;


          $conf_out->{'client_network_adapter'}{$adapter_uuid}{$RELATION_NAME_LPAR} = $lpar_uid;

          if (!defined $conf_out->{'vm'}{$lpar_uid}{"mac_address"}) {
            $conf_out->{'vm'}{$lpar_uid}{"mac_address"} = format_mac($client_network_adapter{'MACAddress'}{'content'});
          }
          else {
            $conf_out->{'vm'}{$lpar_uid}{"mac_address"} .= ", " . format_mac($client_network_adapter{'MACAddress'}{'content'});
          }

          my $cna_parents = [ $server_uid, $lpar_uid ];

          eval {
            my $rel_vnet_link = $client_network_adapter{'VirtualNetworks'}{'link'}{'href'} || "";
            if (basename($rel_vnet_link)) {
              $conf_out->{'client_network_adapter'}{$adapter_uuid}{$RELATION_NAME_VIRTUAL_NETWORK} = basename($rel_vnet_link);
            }
            my $rel_vswitch_link = $client_network_adapter{'AssociatedVirtualSwitch'}{'link'}{'href'} || "";
            if (basename($rel_vswitch_link)) {
              $conf_out->{'client_network_adapter'}{$adapter_uuid}{$RELATION_NAME_VIRTUAL_SWITCH}  = basename($rel_vswitch_link);
              #push(@{$cna_parents}, basename($rel_vswitch_link));
            }
          };
          if ($@) {
            print STDERR "ERROR: $@";
          }

          if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uuid}){
            my %arch = (
              'item_id'     => $adapter_uuid,
              'label'       => $cna_name,
              'hw_type'     => $hw_type,
              'subsystem'   => 'client_network_adapter',
              'parents'     => $cna_parents,
              'hostcfg_id'  => $self->{'hostcfg_id'},
            );
            push(@{$self->{'architecture'}{'client_network_adapter'}}, \%arch);
            $self->{'architecture_duplicates_check'}->{$adapter_uuid} = 1;
          }
        }
      }

    }

    # RMC IP
    # standard ip_address key
    if (defined $conf_out->{'vm'}{$lpar_uid}{'ResourceMonitoringIPAddress'}) {
      $conf_out->{'vm'}{$lpar_uid}{'ip_address'} = $conf_out->{'vm'}{$lpar_uid}{'ResourceMonitoringIPAddress'};
    }

  }

  #============================================================================================
  # VIOS
  #============================================================================================
  # SOURCE: /rest/api/uom/ManagedSystem/$server_uuid/VirtualIOServer
  #
  #   HS
  #
  #   Link Aggregation
  #   Free Link Aggregation
  #   NPIV
  #   vSCSI
  #   SEA
  #     - Adapter
  #     - Physical Adapter
  #     - Trunk
  #   vNIC backing device
  #   SR-IOV Logical Ports
  #   FreeEthenetBackingDevicesForSEA - EthernetBackingDevice
  #   Physical Volume
  #   Profile IO Slot
  #
  #   VIOS Configuration detail
  #
  $self->{'logger'}->info("Collecting VIOS Configuration data - server $server_name");
  my $url = "/rest/api/uom/ManagedSystem/$server_uid/VirtualIOServer";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $vioses_array = reformat_item_response($resp, 'VirtualIOServer:VirtualIOServer');

  # process VIOS conf response
  for my $vios_uid (keys %{ $vioses_array }){
    my $vios = $vioses_array->{$vios_uid};
    my $vios_name = $vios->{'PartitionName'}{'content'} ? $vios->{'PartitionName'}{'content'} : $vios_uid;
    my $vios_id = $vios->{'PartitionID'}{'content'};

    # backup in case of errors during main VIOS fetch (common)
    if (!defined $self->{'architecture_duplicates_check'}->{$vios_uid}){
      my %arch = (
          "item_id"     => $vios_uid,
          "label"       => $vios_name,
          "hw_type"     => $hw_type,
          "subsystem"   => 'vm',
          "parents"     => [ $server_uid ],
          "hostcfg_id"  => $self->{'hostcfg_id'},
          "mapping_value" => "$self->{'map_server_uuid_serial'}{$server_uid}_$vios_id",
      );
      push(@{$self->{'architecture'}{$subsystem}}, \%arch);
      $self->{'architecture_duplicates_check'}->{$vios_uid} = 1;
    }


    #-------------------------------------------------------------------------------------------------
    # VIOS: HEALTH STATUS
    #-------------------------------------------------------------------------------------------------
    my $health_status;
    my $partitionState = $vios->{'PartitionState'}{'content'} ? $vios->{'PartitionState'}{'content'} : 'unknown';

    if ($partitionState eq 'running'){
      $conf_out->{'vm'}{$vios_uid}{'power_state'} = 'on';
    }
    else {
      $conf_out->{'vm'}{$vios_uid}{'power_state'} = 'off';
    }

    if ($partitionState eq 'running' || $partitionState eq 'not activated'){
        $health_status = 'ok';
    } else {
        $health_status = 'warning';
    }

    my %vios_status = (
        'item_id' => $vios_uid,
        'status'  => $health_status,
        'updated' => "".localtime()."",
        'data'    => $partitionState
    );
    push @{$self->{'status'}}, \%vios_status;

    #-------------------------------------------------------------------------------------------------
    # Link Aggregation
    #-------------------------------------------------------------------------------------------------
    my $vios_link_aggregation = $self->apiRequest(
      'GET','application/xml',
      "/rest/api/uom/VirtualIOServer/$vios_uid/LinkAggregation");

    my $link_agg_data = to_array($vios_link_aggregation->{'entry'}{'content'}{'LinkAggregation:LinkAggregation'});

    my @link_agg_confs = (
      'RetryTime',
      'DeviceName',
      'Mode',
      'JumboFrameEnabled',
      'HashMode',
      'UseAlternateAddress',
      'RetryCount',
      'AlternateAddress',
      'AutoRecoveryEnabled',
      'ConfigurationState',
      'Description',
      'NoLossFailoverEnabled',
    );

    for my $link_agg_element (@{$link_agg_data}) {
      if (
        hash_check($link_agg_element->{"Metadata"}) &&
        hash_check($link_agg_element->{"Metadata"}{"Atom"}) &&
        defined $link_agg_element->{"Metadata"}{"Atom"}{"AtomID"}
      ) {

        my $link_agg_id = $link_agg_element->{"Metadata"}{"Atom"}{"AtomID"};
        my $link_agg_name = $link_agg_element->{"DeviceName"}{"content"};

        $self->generate_architecture(
          'label'       => $link_agg_name,
          'item_id'     => $link_agg_id,
          'subsystem'   => 'linkaggregation',
          'parents'     => [ $server_uid, $vios_uid ],
        );

        for my $adapter_conf_metric (@link_agg_confs){
          if (  hash_check($link_agg_element->{$adapter_conf_metric}) &&
                defined $link_agg_element->{$adapter_conf_metric}{'content'}){
            $conf_out->{'linkaggregation'}{$link_agg_id}{$adapter_conf_metric} = $link_agg_element->{$adapter_conf_metric}{'content'};
          }
        }

        if ( hash_check($link_agg_element->{'IPInterface'}) ) {
          if (  hash_check($link_agg_element->{'IPInterface'}{'InterfaceName'}) &&
                $link_agg_element->{'IPInterface'}{'InterfaceName'}{'content'}) {
            $conf_out->{'linkaggregation'}{$link_agg_id}{"IPInterfaceName"} = $link_agg_element->{'IPInterface'}{'InterfaceName'}{'content'};
          }

          if (  hash_check($link_agg_element->{'IPInterface'}{'State'}) &&
                $link_agg_element->{'IPInterface'}{'State'}{'content'}) {
            $conf_out->{'linkaggregation'}{$link_agg_id}{"IPInterfaceState"} = $link_agg_element->{'IPInterface'}{'State'}{'content'};
          }
        }
      }
      else {
        $self->{'logger'}->info("Undefined ID [Link Aggregation]");
        print Dumper $link_agg_element;
      }
    }

    #-------------------------------------------------------------------------------------------------
    # Free Link Aggregation
    #-------------------------------------------------------------------------------------------------
    my $subsystem = 'freelinkaggregation';

    my $ioadapterchoice = to_array($vios->{'FreeIOAdaptersForLinkAggregation'}{'IOAdapterChoice'});

    for my $adapters (@{$ioadapterchoice}){
      my $adapter = $adapters->{'IOAdapter'};

      if (!defined $adapter->{'UniqueDeviceID'}{'content'}){
        $self->{'logger'}->info("Undefined ID [freelinkaggregation]: UniqueDeviceID");
        print Dumper $ioadapterchoice;
        next;
      }
      my $adapter_uid = $adapter->{'UniqueDeviceID'}{'content'};

      my $adapter_name = $adapter->{'DeviceName'}{'content'};
      if (!defined $self->{'architecture_duplicates_check'}->{$adapter_uid}){
        my %arch = (
            'item_id'     => $adapter_uid,
            'label'       => $adapter_name,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'},
        );
        push(@{$self->{'architecture'}{$subsystem}}, \%arch);
        $self->{'architecture_duplicates_check'}->{$adapter_uid} = 1;
      }

      for my $adapter_conf_metric (keys %{$adapter}){
        if (
          hash_check($adapter->{$adapter_conf_metric}) &&
          defined $adapter->{$adapter_conf_metric}{'content'}
        ) {
          $conf_out->{$subsystem}{$adapter_uid}{$adapter_conf_metric} = $adapter->{$adapter_conf_metric}{'content'};
        }
      }
    }

    #-------------------------------------------------------------------------------------------------
    # Virtual NPIV
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'virtualfibrenpiv';
    my $fc_mappings = to_array($vios->{'VirtualFibreChannelMappings'}{'VirtualFibreChannelMapping'});

    for my $mapping (@{ $fc_mappings }){

      my $server = $mapping->{'ServerAdapter'};
      my $client = $mapping->{'ClientAdapter'};
      my $associated_lpar = $mapping->{'AssociatedLogicalPartition'};
      my $port = $mapping->{'Port'};

      if (!defined $server->{'MapPort'}{'content'}){
        $self->{'logger'}->info("Undefined ID [virtualfibrenpiv]: MapPort");
        next;
      }

      my $fcs_alias_server = $server->{'MapPort'}{'content'};
      my $server_adapter_uid = $server->{'LocationCode'}{'content'};

      my $npiv_uid = "$server_adapter_uid-$fcs_alias_server";

      my $npiv_label = $vios->{PartitionName}{content} || "";
      $npiv_label .= " $fcs_alias_server";

      if (!defined $self->{'architecture_duplicates_check'}->{$npiv_uid}){
        my %arch = (
          'item_id'     => $npiv_uid,
          'label'       => $npiv_label,
          'hw_type'     => $hw_type,
          'subsystem'   => $subsystem,
          'parents'     => [ $server_uid, $vios_uid ],
          'hostcfg_id'  => $self->{'hostcfg_id'},

          'wwn' => $port->{'WWPN'}{'content'},

        );
        push(@{$self->{'architecture'}{$subsystem}}, \%arch);
        $self->{'architecture_duplicates_check'}->{$npiv_uid} = 1;
      }

      $conf_out->{$subsystem}{$npiv_uid}{'viosName'} = $vios->{PartitionName}{content} || "";
      $conf_out->{$subsystem}{$npiv_uid}{$RELATION_NAME_VIOS} = $vios_uid;

      if (defined $port->{'WWPN'}{'content'}) {
        $conf_out->{$subsystem}{$npiv_uid}{'wwn'} = $port->{'WWPN'}{'content'};
      }

      #
      # NPIV - server adapter
      #
      for my $metric (keys %{$server}){
        eval{
          $conf_out->{$subsystem}{$npiv_uid}{$metric} = $server->{$metric}{'content'} if (defined $server->{$metric}{'content'});
        }
      }

      #
      # NPIV - client adapter
      #
      # my $client_adapter_uid = $client->{'LocationCode'}{'content'};
      for my $metric (keys %{$client}){
        eval{
          if (defined $conf_out->{$subsystem}{$npiv_uid}{$metric}){
            # NOTE TODO: what is this part?
          }
          else {
            $conf_out->{$subsystem}{$npiv_uid}{$metric} = $client->{$metric}{'content'} if (defined $client->{$metric}{'content'});
          }
        }
      }

      #
      # NPIV - port
      #
      my $port_uid = $port->{'UniqueDeviceID'}{'content'};
      for my $metric (keys %{$port}){
        eval{
          if (defined $conf_out->{$subsystem}{$npiv_uid}{$metric}){
            # known metric value
          }
          else {
            $conf_out->{$subsystem}{$npiv_uid}{$metric} = $port->{$metric}{'content'} if (defined $port->{$metric}{'content'});
          }
        }
      }

      if (defined $associated_lpar->{'href'}){
        my $associated_lpar_uid = $associated_lpar->{'href'};
        $associated_lpar_uid =~ s/^.*\///g;
        $conf_out->{$subsystem}{$npiv_uid}{'PartitionName'} = $conf_out->{'vm'}{$associated_lpar_uid}{'PartitionName'};
        $conf_out->{$subsystem}{$npiv_uid}{'AssociatedLogicalPartition'} = $associated_lpar_uid;
        $conf_out->{$subsystem}{$npiv_uid}{$RELATION_NAME_LPAR} = $associated_lpar_uid;
      }
    }

    #-------------------------------------------------------------------------------------------------
    # Virtual SCSI
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'genericvirtual';
    my $mappings = to_array($vios->{'VirtualSCSIMappings'}{'VirtualSCSIMapping'});

    for my $mapping (@{ $mappings }){
      my $server = $mapping->{'ServerAdapter'};
      my $client = $mapping->{'ClientAdapter'};
      my $target = $mapping->{'TargetDevice'};
      my $storage = $mapping->{'Storage'};
      my $associated_lpar = $mapping->{'AssociatedLogicalPartition'};

      if ( !defined $server->{'LocationCode'}{'content'} ) {
        $self->{'logger'}->info("Undefined ID [genericvirtual]: VirtualSCSIMappings->ServerAdapter->LocationCode");
        next;
      }

      my $server_adapter_uid = $server->{'LocationCode'}{'content'};

      # This can sometimes happen. VSCSi is not known from the previous arch save.
      # Probably missing in API (TODO: check) or LocationCode differs from PhysicalLocation
      if (!defined $self->{'architecture_duplicates_check'}->{$server_adapter_uid}){
        my (@physLocParts) = split('\.', $server_adapter_uid);
        my $vios_label = $vios->{PartitionName}{content} || "";
        my $label    = $physLocParts[-1] ? "$vios_label $physLocParts[-1]" : $server_adapter_uid;
        #$self->{'logger'}->info("NEW vSCSI ID found: $server_adapter_uid");
        my %adapter_arch = (
            'item_id'     => $server_adapter_uid,
            'label'       => $label,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'}
        );
        push(@{$self->{'architecture'}{$subsystem}}, \%adapter_arch);
        $self->{'architecture_duplicates_check'}->{$server_adapter_uid} = 1;

      }

      $conf_out->{$subsystem}{$server_adapter_uid}{$RELATION_NAME_VIOS} = $vios_uid;

      if (defined $associated_lpar->{'href'}){
        my $associated_lpar_uid = $associated_lpar->{'href'};
        $associated_lpar_uid =~ s/^.*\///g;
        $conf_out->{$subsystem}{$server_adapter_uid}{'PartitionName'} = $conf_out->{'vm'}{$associated_lpar_uid}{'PartitionName'};
        $conf_out->{$subsystem}{$server_adapter_uid}{$RELATION_NAME_LPAR} = $associated_lpar_uid;
        $conf_out->{$subsystem}{$server_adapter_uid}{'AssociatedLogicalPartition'} = $associated_lpar_uid;
      }
      for my $metric (keys %{$server}){
        eval{
          $conf_out->{$subsystem}{$server_adapter_uid}{$metric} = $server->{$metric}{'content'} if (defined $server->{$metric}{'content'});
        }
      }

      # client adapter
      my $client_adapter_uid = $client->{'LocationCode'}{'content'};
      for my $metric (keys %{$client}){
        eval{
          $conf_out->{$subsystem}{$server_adapter_uid}{$metric} = $client->{$metric}{'content'} if (defined $client->{$metric}{'content'});
        }
      }

      #
      # STORAGE
      #
      for my $type (keys %{$storage}){
        if ( hash_check($storage->{$type}) ) {
          if (
            defined $storage->{$type}{'UniqueDeviceID'}
            && hash_check($storage->{$type}{'UniqueDeviceID'})
            && defined $storage->{$type}{'UniqueDeviceID'}{'content'}
          ) {
            my $storage_uid = $storage->{$type}{'UniqueDeviceID'}{'content'};
            eval {
              for my $metric (keys %{$storage->{$type}}){
                # NOTE: look into this
                #my $metric = defined $_ ? $_ : 'undefined';
                if ( $metric eq 'DiskCapacity'){
                  $conf_out->{$subsystem}{$server_adapter_uid}{$metric} = Xormon::returnBytes($storage->{$type}{$metric}{'content'}, 'GiB') if (defined $storage->{$type}{$metric}{'content'});
                }
                else {
                  $conf_out->{$subsystem}{$server_adapter_uid}{$metric} = $storage->{$type}{$metric}{'content'} if (defined $storage->{$type}{$metric}{'content'});
                }
              }
            }
          }
          else {
            $self->{'logger'}->info("Undefined ID [${subsystem}]");
          }
        }
      }

      # Target
      for my $type (keys %{$target}){
        if (hash_check($target->{$type})) {
          if (
            defined $target->{$type}{'UniqueDeviceID'}
            && hash_check($target->{$type}{'UniqueDeviceID'})
            && defined $target->{$type}{'UniqueDeviceID'}{'content'}
          ) {

            my $target_uid = $target->{$type}{'UniqueDeviceID'}{'content'};
            eval {
              for my $metric (keys %{$target->{$type}}){
                $conf_out->{$subsystem}{$server_adapter_uid}{$metric} = $target->{$type}{$metric}{'content'} if (defined $target->{$type}{$metric}{'content'});
              }
            }
          }
          else {
            $self->{'logger'}->info("Undefined ID [${subsystem}]");
          }
        }
      }

      if (defined $associated_lpar->{'href'}){
        my $associated_lpar_uid = $associated_lpar->{'href'};
        $associated_lpar_uid =~ s/^.*\///g;
        $conf_out->{$subsystem}{$server_adapter_uid}{'PartitionName'} = $conf_out->{'vm'}{$associated_lpar_uid}{'PartitionName'};
        $conf_out->{$subsystem}{$server_adapter_uid}{$RELATION_NAME_LPAR} = $associated_lpar_uid;
        $conf_out->{$subsystem}{$server_adapter_uid}{'AssociatedLogicalPartition'} = $associated_lpar_uid;
      }

    }

    #-------------------------------------------------------------------------------------------------
    # vNIC Backing Device - SR-IOV
    #-------------------------------------------------------------------------------------------------
    my $vnics = to_array($vios->{'VirtualNICBackingDevices'}{'VirtualNICBackingDeviceChoice'});
    #$subsystem = 'vnic';
    for my $vnic_element (@{ $vnics }){
      if ( ref($vnic_element) eq "HASH" && defined $vnic_element->{'VirtualNICSRIOVBackingDevice'} ) {
        my $vnic_sriov_element = $vnic_element->{'VirtualNICSRIOVBackingDevice'};

      }
    }

    #-------------------------------------------------------------------------------------------------
    # SR-IOV Logical Ports
    #-------------------------------------------------------------------------------------------------
    my $sriov_logical_ports = to_array($vios->{'SRIOVEthernetLogicalPorts'}{'link'});
    # this response includes individual links -> try to call some summary

    #print Dumper $sriov_logical_ports;
    my $vios_sriov_ethernet_logical_data = $self->apiRequest(
      'GET', 'application/xml',
      "/rest/api/uom/VirtualIOServer/$vios_uid/SRIOVEthernetLogicalPort",
    );

    #-------------------------------------------------------------------------------------------------
    # SEA
    #-------------------------------------------------------------------------------------------------
    # TODO: FIX SEA ID COLLISION - perf vs conf
    # NOTE: try to use "is primary" for distinction: Physical Location = Location Code + T1/T2
    my $seas = to_array($vios->{'SharedEthernetAdapters'}{'SharedEthernetAdapter'});
    $subsystem = 'sea_cfg'; # NOTE: duplicate - SEA perf is saved under physical

    for my $sea_adapter (@{ $seas }){
      $subsystem = 'sea_cfg';
      if ( !defined $sea_adapter->{'UniqueDeviceID'}{'content'} ) {
        $self->{'logger'}->info("Undefined ID [SEA]: UniqueDeviceID");
        print Dumper $sea_adapter;
        next;
      }
      #my $sea_adapter_uid = $sea_adapter->{'physicalLocation'}{'content'};
      my $sea_adapter_uid = $sea_adapter->{'UniqueDeviceID'}{'content'};

      my $sea_name        = $sea_adapter->{'DeviceName'}{'content'};

      my @sea_confs = (
        'LargeSend',
        'PortVLANID',
        'ThreadModeEnabled',
        'QualityOfServiceMode',
        'JumboFramesEnabled',
        'HighAvailabilityMode',
        'ConfigurationState',
        'DeviceName',
        'UniqueDeviceID',
        'QueueSize',
        'PhysicalLocation',
      );

      for my $conf_key (@sea_confs) {
        if (hash_check($sea_adapter->{$conf_key}) && defined $sea_adapter->{$conf_key}{'content'}) {
          $conf_out->{'sea_cfg'}{$sea_adapter_uid}{$conf_key} = $sea_adapter->{$conf_key}{'content'};
        }
      }

      $conf_out->{$subsystem}{$sea_adapter_uid}{$RELATION_NAME_VIOS} = $vios_uid;

      if (!defined $self->{'architecture_duplicates_check'}->{$sea_adapter_uid}){
        my %arch = (
            'item_id'     => $sea_adapter_uid,
            'label'       => $sea_name,
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'},
        );
        push(@{$self->{'architecture'}{$subsystem}}, \%arch);
        $self->{'architecture_duplicates_check'}->{$sea_adapter_uid} = 1;
      }

      #-------------------------------------------------------------------------------------------------
      # SEA - Physical Adapter
      #-------------------------------------------------------------------------------------------------
      my $ethernet_adapter = $sea_adapter->{'BackingDeviceChoice'}{'EthernetBackingDevice'} || {};
      $subsystem = 'sea_physical';

      if (
        (hash_check($ethernet_adapter->{'PhysicalLocation'}) &&
        defined $ethernet_adapter->{'PhysicalLocation'}{'content'})
        ||
        (hash_check($ethernet_adapter->{'UniqueDeviceID'}) &&
        defined $ethernet_adapter->{'UniqueDeviceID'}{'content'})
      ) {
        my $ethernet_adapter_uid = $ethernet_adapter->{'PhysicalLocation'}{'content'} || $ethernet_adapter->{'UniqueDeviceID'}{'content'};
        # NOTE: Conf vs perf - different subsystem, keep perf intact, distinct conf id (for now)
        $ethernet_adapter_uid = "$ethernet_adapter_uid-sea_physical";

        for my $conf_key (keys %$ethernet_adapter) {
          if (hash_check($ethernet_adapter->{$conf_key}) &&
              defined $ethernet_adapter->{$conf_key}{'content'}) {
            $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{$conf_key} = $ethernet_adapter->{$conf_key}{'content'};
          }
        }

        if (hash_check($ethernet_adapter->{'IPInterface'})) {

          for my $conf_key (keys %{$ethernet_adapter->{'IPInterface'}}){
            if (hash_check($ethernet_adapter->{'IPInterface'}{$conf_key}) &&
                defined $ethernet_adapter->{'IPInterface'}{$conf_key}{'content'}) {
                $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{"IPInterface$conf_key"} = $ethernet_adapter->{'IPInterface'}{$conf_key}{'content'};
            }
          }
        }

        my $backing_sea_phys_loc = $ethernet_adapter->{'PhysicalLocation'}{'content'} || "";
        $backing_sea_phys_loc =~ s/.*\-P/P/;

        my $ethernet_adapter_name = $ethernet_adapter->{'DeviceName'}{'content'};
        if ($backing_sea_phys_loc) {
          $ethernet_adapter_name .= " ($backing_sea_phys_loc)";
        }

        $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{$RELATION_NAME_VIOS} = $vios_uid;
        #$conf_out->{'vios'}{$vios_uid}{$RELATION_NAME_ETHERNET_ADAPTER} = $ethernet_adapter_uid;

        # State was available for interface, while missing for adapter and vice versa
        $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{"State"} = $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{"State"} || $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{"IPInterfaceState"};

        $conf_out->{'sea_cfg'}{$sea_adapter_uid}{$RELATION_NAME_ETHERNET_ADAPTER} = $ethernet_adapter_uid;
        $conf_out->{'sea_physical'}{$ethernet_adapter_uid}{$RELATION_NAME_SEA} = $sea_adapter_uid;

        #$self->{'logger'}->info("HAS RELATION $sea_adapter_uid $ethernet_adapter_uid");

        if (!defined $self->{'architecture_duplicates_check'}->{$ethernet_adapter_uid}){
          my %arch = (
            'item_id'     => $ethernet_adapter_uid,
            'label'       => $ethernet_adapter_name,
            'hw_type'     => $hw_type,
            'subsystem'   => 'sea_physical',
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'},
          );
          push(@{$self->{'architecture'}{'sea_physical'}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$ethernet_adapter_uid} = 1;
        }
        else {
          $self->{'logger'}->info("DUPLICATE ID [sea_physical]: $ethernet_adapter_uid");
        }
      }
      else {
        $self->{'logger'}->info("Undefined ID [sea_physical]: PhysicalLocation");
      }

      #-------------------------------------------------------------------------------------------------
      # SEA - Trunk Adapters
      #-------------------------------------------------------------------------------------------------
      # trunk is VEA with turned on trunking (TODO: complete VEA check)
      my $trunks = to_array($sea_adapter->{'TrunkAdapters'}{'TrunkAdapter'});
      $subsystem = 'sea_trunk';

      for my $trunk (@{ $trunks }){

        if ( !defined $trunk->{'LocationCode'}{'content'} ) {
          $self->{'logger'}->info("Undefined ID [$subsystem]: LocationCode");
          next;
        }
        my $location_code = $trunk->{'LocationCode'}{'content'};

        my $trunk_uid = "$location_code-trunk";
        # temporary fix, TODO: resolve: remove trunk subsystem...? OR equivalence groups?

        # Relation: trunk - virtual switch
        my $rel_vswitch_link = $trunk->{'AssociatedVirtualSwitch'}{'link'}{'href'} || "";
        $conf_out->{'sea_trunk'}{$trunk_uid}{$RELATION_NAME_VIOS} = $vios_uid;

        $conf_out->{'sea_trunk'}{$trunk_uid}{$RELATION_NAME_SEA} = $sea_adapter_uid;
        $conf_out->{'sea_cfg'}{$sea_adapter_uid}{$RELATION_NAME_TRUNK} = $trunk_uid;

        if (defined $conf_out->{'sea_cfg'}{$sea_adapter_uid}{$RELATION_NAME_ETHERNET_ADAPTER}) {
            $conf_out->{'sea_trunk'}{$trunk_uid}{$RELATION_NAME_ETHERNET_ADAPTER} = $conf_out->{'sea_cfg'}{$sea_adapter_uid}{$RELATION_NAME_ETHERNET_ADAPTER};
        }

        if (basename($rel_vswitch_link)) {
          $conf_out->{'sea_trunk'}{$trunk_uid}{$RELATION_NAME_VIRTUAL_SWITCH}  = basename($rel_vswitch_link);
        }

        my $trunk_name = $trunk->{'DeviceName'}{'content'} || $trunk_uid;
        #architecture trunk adapter
        if (!defined $self->{'architecture_duplicates_check'}->{$trunk_uid}){
          my %arch = (
              'item_id'     => $trunk_uid,
              'label'       => $trunk_name,
              'hw_type'     => $hw_type,
              'subsystem'   => $subsystem,
              'parents'     => [ $server_uid, $vios_uid ],
              'hostcfg_id'  => $self->{'hostcfg_id'},
          );
          push(@{$self->{'architecture'}{$subsystem}}, \%arch);
          $self->{'architecture_duplicates_check'}->{$trunk_uid} = 1;
        }

        for my $metric (keys %{ $trunk }){
          eval {
            if ( hash_check($trunk->{$metric}) && defined $trunk->{$metric}{'content'} ) {
              $conf_out->{$subsystem}{$trunk_uid}{$metric} = $trunk->{$metric}{'content'};
            }
          };
        }

        # 'RequiredAdapter'
        # 'TrunkPriority'
        # 'related_sea'
        # 'related_vios'
        # 'VirtualSwitchID'
        # 'LocationCode'
        # 'TaggedVLANSupported'
        # 'PortVLANID'
        # 'DeviceName'
        # 'VariedOn'
        # 'QualityOfServicePriorityEnabled'
        # 'AllowedOperatingSystemMACAddresses'
        # 'VirtualSlotNumber'
        # 'related_virtual_switch'
        # 'MACAddress'
        # 'DynamicReconfigurationConnectorName'

      }
    }

    #-------------------------------------------------------------------------------------------------
    # SEA - Ethernet Backing Device (Physical Adapter)
    #-------------------------------------------------------------------------------------------------
    $subsystem = 'sea_physical';
    my $FreeEthenetBackingDevicesForSEA = to_array($vios->{'FreeEthenetBackingDevicesForSEA'}{'IOAdapterChoice'});

    for my $IOAdapter (@{ $FreeEthenetBackingDevicesForSEA }){
      my $EthernetBackingDevice = $IOAdapter->{'EthernetBackingDevice'};

      if ( !defined $EthernetBackingDevice->{'PhysicalLocation'}{'content'} ){
        $self->{'logger'}->info("Undefined ID [$subsystem]: PhysicalLocation");
        next;
      }
      my $device_uid = $EthernetBackingDevice->{'PhysicalLocation'}{'content'};
      $device_uid = "$device_uid-sea_physical";

      my $backing_sea_phys_loc = $EthernetBackingDevice->{'PhysicalLocation'}{'content'};
      $backing_sea_phys_loc =~ s/.*\-P/P/;

      my $ethernet_adapter_name = "$EthernetBackingDevice->{'DeviceName'}{'content'} ($backing_sea_phys_loc)";

      $conf_out->{'sea_physical'}{$device_uid}{$RELATION_NAME_VIOS}     = $vios_uid;
      #$conf_out->{'vios'}{$vios_uid}{$RELATION_NAME_ETHERNET_ADAPTER} = $device_uid;

      #architecture backing for sea
      if (!defined $self->{'architecture_duplicates_check'}->{$device_uid}){
        my %arch = (
          'item_id'     => $device_uid,
          'label'       => $ethernet_adapter_name,
          'hw_type'     => $hw_type,
          'subsystem'   => $subsystem,
          'parents'     => [ $server_uid, $vios_uid ],
          'hostcfg_id'  => $self->{'hostcfg_id'},
        );
        push(@{$self->{'architecture'}{$subsystem}}, \%arch);
        $self->{'architecture_duplicates_check'}->{$device_uid} = 1;
      }
      for my $metric (keys %{ $EthernetBackingDevice }){
        eval {
          $conf_out->{$subsystem}{$device_uid}{$metric} = $EthernetBackingDevice->{$metric}{'content'} if ( ref($EthernetBackingDevice->{$metric}) eq 'HASH' && defined $EthernetBackingDevice->{$metric}{'content'});
        };
        for my $metric2 (keys %{ $EthernetBackingDevice->{'IPInterface'} }){
          eval {
            $conf_out->{$subsystem}{$device_uid}{$metric2} = $EthernetBackingDevice->{'IPInterface'}{$metric2}{'content'} if ( ref($EthernetBackingDevice->{'IPInterface'}{$metric2}) eq 'HASH' && defined $EthernetBackingDevice->{'IPInterface'}{$metric2}{'content'});
          };
        }
      }
    }

    #-------------------------------------------------------------------------------------------------
    # Physical Volume
    #-------------------------------------------------------------------------------------------------
    my $PhysicalVolumes = to_array($vios->{'PhysicalVolumes'}{'PhysicalVolume'});

    $subsystem = 'physicalvolume';
    for my $PhysicalVolume (@{ $PhysicalVolumes }){

      if ( !defined $PhysicalVolume->{'VolumeUniqueID'}{'content'} ) {
        $self->{'logger'}->info("Undefined ID [$subsystem]: VolumeUniqueID");
        next;
      }
      my $device_uid = $PhysicalVolume->{'VolumeUniqueID'}{'content'};

      #architecture physical volumes
      if (!defined $self->{'architecture_duplicates_check'}->{$device_uid}){
        my %arch = (
          'item_id'     => $device_uid,
          'label'       => $PhysicalVolume->{'VolumeName'}{'content'},
          'hw_type'     => $hw_type,
          'subsystem'   => $subsystem,
          'parents'     => [ $server_uid, $vios_uid ],
          'hostcfg_id'  => $self->{'hostcfg_id'},
        );
        push(@{$self->{'architecture'}{$subsystem}}, \%arch);
        $self->{'architecture_duplicates_check'}->{$device_uid} = 1;
      }


      $conf_out->{$subsystem}{$device_uid}{$RELATION_NAME_VIOS} = $vios_uid;
      for my $metric (keys %{ $PhysicalVolume }){
        if ( ref($PhysicalVolume->{$metric}) eq 'HASH' && defined $PhysicalVolume->{$metric}{'content'}) {

          if ( $metric eq 'VolumeCapacity'){
            $conf_out->{$subsystem}{$device_uid}{$metric} = Xormon::returnBytes($PhysicalVolume->{$metric}{'content'}, 'MiB') if (defined $PhysicalVolume->{$metric}{'content'});
          }
          else {
            $conf_out->{$subsystem}{$device_uid}{$metric} = $PhysicalVolume->{$metric}{'content'};
          }
        }

      }
    }

    #-------------------------------------------------------------------------------------------------
    # Profile IO Slot
    #-------------------------------------------------------------------------------------------------
    my $ProfileIOSlots = to_array($vios->{'PartitionIOConfiguration'}{'ProfileIOSlots'}{'ProfileIOSlot'});
    $subsystem = 'profileioslot';
    for my $profile_slot (@{ $ProfileIOSlots }){
      my $slot = $profile_slot->{'AssociatedIOSlot'};

      $subsystem = 'profileioslot';

      if ( !defined $slot->{'SlotDynamicReconfigurationConnectorName'}{'content'} ) {
        $self->{'logger'}->info("Undefined ID [$subsystem]: SlotDynamicReconfigurationConnectorName");
        next;
      }
      if ( !defined $slot->{'PCAdapterID'}{'content'} ) {
        $self->{'logger'}->info("Undefined ID [$subsystem]: PCAdapterID");
        next;
      }
      if ( !defined $slot->{'SlotDynamicReconfigurationConnectorIndex'}{'content'} ) {
        $self->{'logger'}->info("Undefined ID [$subsystem]: SlotDynamicReconfigurationConnectorIndex");
        next;
      }

      my $slot_uid = "$slot->{'SlotDynamicReconfigurationConnectorName'}{'content'}-$slot->{'PCAdapterID'}{'content'}-$slot->{'SlotDynamicReconfigurationConnectorIndex'}{'content'}";


      # architecture profileioslot
      if (!defined $self->{'architecture_duplicates_check'}->{$slot_uid}){
        my %arch = (
            'item_id'     => $slot_uid,
            'label'       => $slot->{'IOUnitPhysicalLocation'}{'content'},
            'hw_type'     => $hw_type,
            'subsystem'   => $subsystem,
            'parents'     => [ $server_uid, $vios_uid ],
            'hostcfg_id'  => $self->{'hostcfg_id'},
        );
        push(@{$self->{'architecture'}{$subsystem}}, \%arch);
        $self->{'architecture_duplicates_check'}->{$slot_uid} = 1;
      }

      for my $metric (keys %{ $slot }){
        eval {
          $conf_out->{$subsystem}{$slot_uid}{$metric} = $slot->{$metric}{'content'} if ( ref($slot->{$metric}) eq 'HASH' && defined $slot->{$metric}{'content'});
        };
      }

    }


    #-------------------------------------------------------------------------------------------------


    for my $metric (keys %{ $vios }){
      eval {
        $conf_out->{'vm'}{$vios_uid}{$metric} = $vios->{$metric}{'content'} if ( ref($vios->{$metric}) eq 'HASH' && defined $vios->{$metric}{'content'});
      };
    }

    if ( defined $conf_out->{'vm'}{$vios_uid}{'OperatingSystemVersion'} ) {
      # (VIOS might not have this)
      # Reason: shorten
      # IBM i Licensed Internal Code 7.2.0 410 9
      # to
      # IBM i 7.2.0 410 9
      $conf_out->{'vm'}{$vios_uid}{'OperatingSystemVersion'} =~ s/Licensed Internal Code\s*//;


    }

    #-------------------------------------------------------------------------------------------------
    # VIOS Configuration detail
    #-------------------------------------------------------------------------------------------------
    # TODO: remove excessive tries !!
    my $details = [
      'AssociatedManagedSystem',
      'AssociatedPartitionProfile',
      'ClientNetworkAdapters',
      'HostEthernetAdapterLogicalPorts',
      'Metadata',
      'PartitionCapabilities',
      'PartitionIOConfiguration',
      'PartitionMemoryConfiguration',
      'PartitionProcessorConfiguration',
      'PartitionProfiles',
      'PrimaryPagingServicePartition',
      'ProcessorPool',
      'ReferenceCode',
      'VirtualSCSIClientAdapters',
    ];

    my $details2 = [
      'CurrentSharedProcessorConfiguration',
      'SharedProcessorConfiguration',
      'DedicatedProcessorConfiguration',
      'CurrentDedicatedProcessorConfiguration',
      'TaggedIO',
      'CurrentPagingServicePartition',
      'PrimaryPagingServicePartition',
    ];

    for my $detail ( @{ $details } ){
      for my $metric (keys %{ $vios->{$detail} }){
        my $value = $vios->{$detail}{$metric}{'content'} if (ref ($vios->{$detail}{$metric}) eq 'HASH' && defined $vios->{$detail}{$metric}{'content'});
        if (defined $different_units->{$metric}){
          $conf_out->{'vm'}{$vios_uid}{$metric} = Xormon::returnBytes($value, $different_units->{$metric})  if (defined $value );
        } else {
          $conf_out->{'vm'}{$vios_uid}{$metric} = $value if (defined $value );
        }
        for my $detail2 ( @{ $details2 } ){
          for my $metric2 (keys %{ $vios->{$detail}{$detail2} }){
            my $value2 = $vios->{$detail}{$detail2}{$metric2}{'content'} if (ref ($vios->{$detail}{$detail2}{$metric2}) eq 'HASH' && defined $vios->{$detail}{$detail2}{$metric2}{'content'});
            if (defined $different_units->{$metric2}){
              $conf_out->{'vm'}{$vios_uid}{$metric2} = Xormon::returnBytes($value2, $different_units->{$metric2}) if (defined $value2 );
            } else {
              $conf_out->{'vm'}{$vios_uid}{$metric2} = $value2 if (defined $value2 );
            }

          }
        }
      }
    }

    # RMC
    # standard ip_address key
    if (defined $conf_out->{'vm'}{$vios_uid}{'ResourceMonitoringIPAddress'}) {
      $conf_out->{'vm'}{$vios_uid}{'ip_address'} = $conf_out->{'vm'}{$vios_uid}{'ResourceMonitoringIPAddress'};
    }

  }

  #-------------------------------------------------------------------------------------------------
  # NETWORK - extra endpoints
  #-------------------------------------------------------------------------------------------------
  # Virtual Network
  # Virtual Switch
  # Network Bridge
  #
  #-------------------------------------------------------------------------------------------------
  # Virtual Network
  #-------------------------------------------------------------------------------------------------
  $subsystem = 'virtual_network';
  my $url_network = "/rest/api/uom/ManagedSystem/$server_uid/VirtualNetwork";
  my $resp_network = $self->apiRequest('GET', 'application/xml', $url_network);
  my $virtual_network_data = reformat_item_response($resp_network, 'VirtualNetwork:VirtualNetwork');

  for my $vnet_id (keys %{$virtual_network_data}) {
    my $vnet_data = $virtual_network_data->{$vnet_id};

    my @virtual_network_configuration_keys = (
      "AssociatedSwitch",
      "NetworkName",
      "NetworkVLANID",
      "TaggedNetwork",
      "VirtualSwitchName",
      "VswitchID",
    );

    $conf_out->{'virtual_network'}{$vnet_id}{'NetworkName'} = $vnet_data->{'NetworkName'}{'content'};
    $conf_out->{'virtual_network'}{$vnet_id}{'NetworkVLANID'} = $vnet_data->{'NetworkVLANID'}{'content'};

    for my $vnet_key (@virtual_network_configuration_keys) {
      if (defined $vnet_data->{$vnet_key} && defined $vnet_data->{$vnet_key}{'content'}) {
        $conf_out->{'virtual_network'}{$vnet_id}{$vnet_key} = $vnet_data->{$vnet_key}{'content'};
      }
    }

    if ( hash_check($vnet_data->{'AssociatedSwitch'}) && defined $vnet_data->{'AssociatedSwitch'}{'href'} ) {
      my $connected_vswitch = $vnet_data->{'AssociatedSwitch'}{'href'} || "";
      $connected_vswitch = basename($connected_vswitch);
      if ($connected_vswitch) {
        $conf_out->{'virtual_network'}{$vnet_id}{$RELATION_NAME_VIRTUAL_SWITCH}  = $connected_vswitch;
      }

      # Older HMC does not always include Virtual Switch name
      if ( ! defined $conf_out->{'virtual_network'}{$vnet_id}{'VirtualSwitchName'} ) {
        if ( defined $conf_out->{'virtual_switch'}{$connected_vswitch}{'SwitchName'} ) {
            $conf_out->{'virtual_network'}{$vnet_id}{'VirtualSwitchName'} = $conf_out->{'virtual_switch'}{$connected_vswitch}{'SwitchName'};
        }
        else {
            $self->{'logger'}->info("WARNING: Virtual Network: $conf_out->{'virtual_network'}{$vnet_id}{'NetworkName'}: vSwitch name not found!");
        }
      }
    }

    #my $associated_vnetwork = $vnet_data->{'VirtualNetworks'}{'link'}{'href'};
    #$conf_out->{'virtual_network'}{$vswitch_id}{'associated_virtual_network'} = $vnet_data->{'SwitchMode'};

    if (!defined $self->{'architecture_duplicates_check'}->{$vnet_id}){
      my %arch = (
          'item_id'     => $vnet_id,
          'label'       => $conf_out->{'virtual_network'}{$vnet_id}{'NetworkName'},
          'hw_type'     => $hw_type,
          'subsystem'   => 'virtual_network',
          'parents'     => [ $server_uid ],
          'hostcfg_id'  => $self->{'hostcfg_id'},
      );
      push(@{$self->{'architecture'}{'virtual_network'}}, \%arch);
      $self->{'architecture_duplicates_check'}->{$vnet_id} = 1;
    }

  }

  #-------------------------------------------------------------------------------------------------
  # Virtual Switch
  #-------------------------------------------------------------------------------------------------
  $subsystem = 'virtual_switch';

  my $url_switch = "/rest/api/uom/ManagedSystem/$server_uid/VirtualSwitch";
  my $resp_switch = $self->apiRequest('GET', 'application/xml', $url_switch);
  my $virtual_switch_data = reformat_item_response($resp_switch, 'VirtualSwitch:VirtualSwitch');

  for my $vswitch_id (keys %{$virtual_switch_data}) {
    my $virtual_switch = $virtual_switch_data->{$vswitch_id};
    my $vswitch_name = $virtual_switch->{'SwitchName'}{'content'};

    if ($vswitch_name =~ m/(.+)\(Default\)$/) {
      $vswitch_name = $1;
    }

    $conf_out->{'virtual_switch'}{$vswitch_id}{'SwitchID'}    = $virtual_switch->{'SwitchID'}{'content'};
    $conf_out->{'virtual_switch'}{$vswitch_id}{'SwitchName'}  = $vswitch_name;
    $conf_out->{'virtual_switch'}{$vswitch_id}{'SwitchMode'}  = $virtual_switch->{'SwitchMode'}{'content'} || "";
    $conf_out->{'virtual_switch'}{$vswitch_id}{'SwitchMode'} = uc($conf_out->{'virtual_switch'}{$vswitch_id}{'SwitchMode'});

    my $associated_vnetwork_link = "";

    # - VLAN Backup collection: collect network directly from link
    # - VLAN link for uuid
    if (
      hash_check($virtual_switch)
      && hash_check($virtual_switch)
      && defined $virtual_switch->{'VirtualNetworks'}
      && hash_check($virtual_switch->{'VirtualNetworks'})
      && defined $virtual_switch->{'VirtualNetworks'}{'link'}
      && hash_check($virtual_switch->{'VirtualNetworks'}{'link'})
      && defined $virtual_switch->{'VirtualNetworks'}{'link'}{'href'}
    ) {

      $associated_vnetwork_link = $virtual_switch->{'VirtualNetworks'}{'link'}{'href'} || "";
      my $associated_vlan = $self->apiRequest('GET', 'application/xml', $associated_vnetwork_link);
      my $vlan_data = reformat_item_response($associated_vlan, 'VirtualNetwork:VirtualNetwork');

      eval {
        # VLAN code duplication
        for my $vnet_id (keys %{$vlan_data}) {
          $self->{'logger'}->info("Collecting VLAN");

          my $vnet_data = $vlan_data->{$vnet_id};
          my @virtual_network_configuration_keys = (
            "AssociatedSwitch",
            "NetworkName",
            "NetworkVLANID",
            "TaggedNetwork",
            "VirtualSwitchName",
            "VswitchID",
          );
          $conf_out->{'virtual_network'}{$vnet_id}{'NetworkName'} = $vnet_data->{'NetworkName'}{'content'};
          $conf_out->{'virtual_network'}{$vnet_id}{'NetworkVLANID'} = $vnet_data->{'NetworkVLANID'}{'content'};

          for my $vnet_key (@virtual_network_configuration_keys) {
            if (defined $vnet_data->{$vnet_key} && defined $vnet_data->{$vnet_key}{'content'}) {
              $conf_out->{'virtual_network'}{$vnet_id}{$vnet_key} = $vnet_data->{$vnet_key}{'content'};
            }
          }

          if ( hash_check($vnet_data->{'AssociatedSwitch'}) && defined $vnet_data->{'AssociatedSwitch'}{'href'} ) {
            my $connected_vswitch = $vnet_data->{'AssociatedSwitch'}{'href'} || "";
            $connected_vswitch = basename($connected_vswitch);
            if ($connected_vswitch) {
              $conf_out->{'virtual_network'}{$vnet_id}{$RELATION_NAME_VIRTUAL_SWITCH}  = $connected_vswitch;
            }

            # Older HMC does not always include Virtual Switch name
            if ( ! defined $conf_out->{'virtual_network'}{$vnet_id}{'VirtualSwitchName'} ) {
              if ( defined $conf_out->{'virtual_switch'}{$connected_vswitch}{'SwitchName'} ) {
                $conf_out->{'virtual_network'}{$vnet_id}{'VirtualSwitchName'} = $conf_out->{'virtual_switch'}{$connected_vswitch}{'SwitchName'};
              }
              else {
                $self->{'logger'}->info("WARNING: Virtual Network: $conf_out->{'virtual_network'}{$vnet_id}{'NetworkName'}: vSwitch name not found!");
              }
            }
          }

          #my $associated_vnetwork = $vnet_data->{'VirtualNetworks'}{'link'}{'href'};
          #$conf_out->{'virtual_network'}{$vswitch_id}{'associated_virtual_network'} = $vnet_data->{'SwitchMode'};

          if (!defined $self->{'architecture_duplicates_check'}->{$vnet_id}){
            my %arch = (
                'item_id'     => $vnet_id,
                'label'       => $conf_out->{'virtual_network'}{$vnet_id}{'NetworkName'},
                'hw_type'     => $hw_type,
                'subsystem'   => 'virtual_network',
                'parents'     => [ $server_uid ],
                'hostcfg_id'  => $self->{'hostcfg_id'},
            );
            push(@{$self->{'architecture'}{'virtual_network'}}, \%arch);
            $self->{'architecture_duplicates_check'}->{$vnet_id} = 1;
          }

        }
      };
      if ($@) {
        $self->{'logger'}->info("Error: VLAN (backup) collection: $@");
      }

    }

    # NOTE: SEA mode: trunk is not in vswitch response
    if (basename($associated_vnetwork_link)) {
      $conf_out->{'virtual_switch'}{$vswitch_id}{$RELATION_NAME_VIRTUAL_NETWORK}  = basename($associated_vnetwork_link);
      $conf_out->{'virtual_network'}{basename($associated_vnetwork_link)}{$RELATION_NAME_VIRTUAL_SWITCH}  = $vswitch_id;
    }

    if (!defined $self->{'architecture_duplicates_check'}->{$vswitch_id}){
      my %arch = (
          'item_id'     => $vswitch_id,
          'label'       => $vswitch_name,
          'hw_type'     => $hw_type,
          'subsystem'   => $subsystem,
          'parents'     => [ $server_uid ],
          'hostcfg_id'  => $self->{'hostcfg_id'},
      );
      push(@{$self->{'architecture'}{$subsystem}}, \%arch);
      $self->{'architecture_duplicates_check'}->{$vswitch_id} = 1;
    }

  }

  #-------------------------------------------------------------------------------------------------
  # Network Bridge
  #-------------------------------------------------------------------------------------------------
  # SEA again
  #$subsystem = 'network_bridge';
  my $url_network_bridge = "/rest/api/uom/ManagedSystem/$server_uid/NetworkBridge";
  my $resp_network_bridge = $self->apiRequest('GET', 'application/xml', $url_network_bridge);
  my $network_bridge_data = reformat_item_response($resp_network_bridge, 'NetworkBridge:NetworkBridge');
  ## SharedEthernetAdapters
  ## SharedEthernetAdapter
  ## BackingDeviceChoice
  #
  #for my $network_bridge_id (keys %{$network_bridge_data}) {
  #  my $network_bridge = $network_bridge_data->{$network_bridge_id};
  #
  #  $conf_out->{'virtual_network'}{$network_bridge_id}{'NetworkName'} = $network_bridge->{'NetworkName'}{'content'};
  #
  #  if (!defined $self->{'architecture_duplicates_check'}->{$network_bridge_id}){
  #    my %arch = (
  #        'item_id'     => $network_bridge_id,
  #        'label'       => $conf_out->{'virtual_network'}{$network_bridge_id}{'NetworkName'},
  #        'hw_type'     => $hw_type,
  #        'subsystem'   => $subsystem,
  #        'parents'     => [ $server_uid, $vios_uid ],
  #        'hostcfg_id'  => $self->{'hostcfg_id'},
  #    );
  #    push(@{$self->{'architecture'}{$subsystem}}, \%arch);
  #    $self->{'architecture_duplicates_check'}->{$network_bridge_id} = 1;
  #  }
  #
  #}
  #
  #-------------------------------------------------------------------------------------------------


  return 0;
}

sub getServerSharedMemoryPool {
  my ($self, $uid) = @_;
  if (checkInputParams($self, $uid)){
    $self->{'logger'}->error("getServerSharedMemoryPool Params error  $self, $uid");
    return {};
  } else {
    $self->{'logger'}->debug("getServerSharedMemoryPool Params seem ok $self, $uid");
  }
  my $url = "/rest/api/uom/ManagedSystem/$uid/SharedMemoryPool";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  if (!defined $resp->{'entry'}{'content'}{'SharedMemoryPool:SharedMemoryPool'}){
    #$self->{'logger'}->error("Shared Memory Pool not found for $uid");
    #$self->{'logger'}->error($url);
    return [];
  }

  my $smp = $resp->{'entry'}{'content'}{'SharedMemoryPool:SharedMemoryPool'};
  my $arr_out = [];
  if (ref ($smp) eq 'HASH' ){
    push @{ $arr_out }, $smp;
  }
  elsif (ref ($smp) eq 'HASH' ){
    $arr_out = $smp;
  }
  return $arr_out ? $arr_out : [];
}

sub getServerSharedProcessorPool {
  my ($self, $uid) = @_;

  if (checkInputParams($self, $uid)){
    $self->{'logger'}->error("getServerSharedProcessorPool Params error $self, $uid");
    return [];
  }
  else {
    $self->{'logger'}->debug("getServerSharedProcessorPool Params seem ok $self, $uid");
  }

  my $url = "/rest/api/uom/ManagedSystem/$uid/SharedProcessorPool";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  my $out = [];
  for my $PoolUID (keys %{ $resp->{'entry'} }){
    my $pool = $resp->{'entry'}{$PoolUID};
    my $pool_det = $pool->{'content'}{'SharedProcessorPool:SharedProcessorPool'};
    push @{$out}, $pool_det;
  }

  return $out ? $out : [];
}

sub getServerSharedProcessorPoolDetail {
  my ($self, $uid, $pool_uid) = @_;

  if (checkInputParams($self, $uid, $pool_uid)){
    $self->{'logger'}->error("getServerSharedProcessorPoolDetail Params error $self, $uid, $pool_uid");
    return {};
  }
  else {
    $self->{'logger'}->debug("getServerSharedProcessorPoolDetail Params seem ok $self, $uid, $pool_uid");
  }

  my $url = "/rest/api/uom/ManagedSystem/$uid/SharedProcessorPool/$pool_uid";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $detail = $resp->{'content'}{'SharedProcessorPool:SharedProcessorPool'};

  return $detail ? $detail : {};
}


sub getServers {
  my ($self) = @_;

  if (checkInputParams($self)){
    $self->{'logger'}->error("getServers Params error $self");
    return [];
  }
  else {
    $self->{'logger'}->debug("getServers Params seem ok $self");
  }

  my $url = "/rest/api/pcm/preferences";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  my $servers_information = [];
  my $servers = $resp->{'entry'}{'content'}{'ManagementConsolePcmPreference:ManagementConsolePcmPreference'}{'ManagedSystemPcmPreference'} ? $resp->{'entry'}{'content'}{'ManagementConsolePcmPreference:ManagementConsolePcmPreference'}{'ManagedSystemPcmPreference'} : [];

  if (ref($servers) eq 'HASH'){
    $servers = [ $servers ];
  }
  if (scalar @{$servers} <= 0){
    $self->{'logger'}->error("Couldn't get any ManagedSystems from rest/api/pcm/preferences at ".__FILE__.":".__LINE__);
    $self->{'logger'}->error("Received /rest/api/pcm/preferences:");
    $self->{'logger'}->error(Dumper $resp);
    return [];
  }

  # To eliminate getting any information from powered off managed systems, check its status and if it is not operating, skip it and do not include in the response
  for my $server_element (@{$servers}){
    my $managed_system_link = $server_element->{'AssociatedManagedSystem'}{'href'};
    my $resp = $self->apiRequest('GET', 'application/xml', $managed_system_link);

    my $server_state = $resp->{'content'}{'ManagedSystem:ManagedSystem'}{'State'}{'content'} ? $resp->{'content'}{'ManagedSystem:ManagedSystem'}{'State'}{'content'} : 'unknown';
    $self->{'logger'}->info("$server_element->{'SystemName'}{'content'} is in $server_state state");

    # server deleted from HMC is still in response with no connection status
    # keep it in servers for API test, skip in perf/conf load
    if ($server_state eq 'no connection') {
      $self->exclude_server($server_element->{'Metadata'}{'Atom'}{'AtomID'});
    }

    push @{$servers_information}, $server_element;
  }

  return $servers_information ? $servers_information : [];
}


sub getLpars {
  my ($self) = @_;

  if (checkInputParams($self)){
    $self->{'logger'}->error("getLpars Params error $self");
    return [];
  }
  else {
    $self->{'logger'}->debug("getLpars Params seem ok $self");
  }

  my $out = [];
  my $url = "/rest/api/uom/LogicalPartition";

  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  # If there is only one lpar
  if (defined $resp->{'entry'}{'id'}){
    my $lpar = $resp->{'entry'}{'content'}{'LogicalPartition:LogicalPartition'};
    $out = [ $lpar ];
  }
  else { # If there are at least two lpars
    for my $lpar_uid (keys %{$resp->{'entry'}}){
      my $lpar = $resp->{'entry'}{$lpar_uid}{'content'}{'LogicalPartition:LogicalPartition'};
      push @{$out}, $lpar;
    }
  }
  return $out ? $out : [];
}

sub getVioses {
  my ($self) = @_;

  if (checkInputParams($self)){
    $self->{'logger'}->error("getVioses Params error $self");
    return [];
  }
  else {
    $self->{'logger'}->debug("getVioses Params seem ok $self");
  }

  my $out = [];
  my $url = "/rest/api/uom/VirtualIOServer";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  # If there is only one vios
  if (defined $resp->{'entry'}{'id'}){
    my $vios = $resp->{'entry'}{'content'}{'VirtualIOServer:VirtualIOServer'};
    $out = [ $vios ];
  }
  else { # If there are at least two vioses
    for my $vios_uid (keys %{$resp->{'entry'}}){
      my $vios = $resp->{'entry'}{$vios_uid}{'content'}{'VirtualIOServer:VirtualIOServer'};
      push @{$out}, $vios;
    }
  }

  return $out ? $out : [];
}

sub collect_server_configuration {
  my ($self, $uid) = @_;

  if (checkInputParams($self, $uid)){
    $self->{'logger'}->error("collect_server_configuration Params error $self, $uid");
    return {};
  }
  else {
    $self->{'logger'}->debug("collect_server_configuration Params seem ok $self, $uid");
  }

  my $url = "/rest/api/uom/ManagedSystem/$uid";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  return $resp->{'content'}{'ManagedSystem:ManagedSystem'} ? $resp->{'content'}{'ManagedSystem:ManagedSystem'} : {};
}


# uid - managed system uid
# start/end unix timestamp of where to start/end getting perf data
sub getServerProcessed {
  my ($self, $uid, $start, $end, $type) = @_;

  if (checkInputParams($self, $uid, $start)){
    $self->{'logger'}->error("getServerProcessed Params error, $self, $uid, $start");
    return {};
  }
  else {
    $self->{'logger'}->debug("getServerProcessed Params seem ok $self, $uid, $start");
  }

  my $url = $self->add_start_end("/rest/api/pcm/ManagedSystem/$uid/ProcessedMetrics", $start, $end);
  $url = $type ? "$url&Type=$type" : $url;

  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $out = {};

  if (defined $resp->{'entry'}{'id'}){
    $out->{'only_one_uuid'} = $resp->{'entry'};
  }
  else {
    $out = $resp->{'entry'};
  }

  return $out ? $out : {};
}

sub getServerProcessedSample {
  my ($self, $link) = @_;

  if (checkInputParams($self, $link)){
    $self->{'logger'}->error("getServerProcessedSample Params error  $self, $link");
    return {};
  }
  else {
    $self->{'logger'}->debug("getServerProcessedSample Params seem ok $self, $link");
  }

  my $url = $link->{'href'};
  my $resp = $self->apiRequest('GET', $link->{'type'}, $url);

  return $resp->{'entry'} ? $resp->{'entry'} : {};
}

sub getServerAggregated {
  my ($self, $uid, $start, $end) = @_;

  if (checkInputParams($self, $uid, $start, $end)){
    $self->{'logger'}->error("getServerAggregated Params error $self, $uid, $start, $end");
    return {};
  }
  else {
    $self->{'logger'}->debug("getServerAggregated Params seem ok $self, $uid, $start, $end");
  }

  my $url = $self->add_start_end("/rest/api/pcm/ManagedSystem/$uid/AggregatedMetrics", $start, $end);
  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  my $out = {};
  if (defined $resp->{'entry'}{'id'}){
    $out->{'only_one_uuid'} = $resp->{'entry'};
  }
  else {
    $out = $resp->{'entry'};
  }

  return $out ? $out : {};
}

sub getServerLTM {
  my ($self, $uid, $start, $end) = @_;

  if (checkInputParams($self, $uid, $start, $end)){
    $self->{'logger'}->error("getServerLTM Params error $self, $uid, $start, $end");
    return {};
  }
  else {
    $self->{'logger'}->debug("getServerLTM Params seem ok $self, $uid, $start, $end");
  }

  my $url = $self->add_start_end("/rest/api/pcm/ManagedSystem/$uid/RawMetrics/LongTermMonitor", $start, $end);
  my $resp = $self->apiRequest('GET', 'application/xml', $url);

  return $resp->{'entry'} ? $resp->{'entry'} : {};
}

sub getEvents {
  my ($self) = @_;

  if (checkInputParams($self)){
    $self->{'logger'}->error("getEvents Params error $self");
    return {};
  }
  else {
    $self->{'logger'}->debug("getEvents Params seem ok $self");
  }

  my $url = "/rest/api/uom/Event";
  my $resp = [];
  $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $events = $resp->{'entry'}{'content'}{'Event:Event'} ? $resp->{'entry'}{'content'}{'Event:Event'} : [];

  if (ref($events) eq 'HASH'){
    $events = [ $events ];
  }

  return $events ? $events : [];
}

sub getOperations {
  my ($self, $uid) = @_;

  if (checkInputParams($self, $uid)){
    $self->{'logger'}->error("getOperations Params error, $self, $uid");
    return {};
  }
  else {
    $self->{'logger'}->debug("getOperations Params seem ok $self, $uid");
  }

  my $url = "/rest/api/uom/$uid/operations";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $operations = $resp->{'entry'}{'content'}{'OperationSet:OperationSet'}{'DefinedOperations'}{'Operation'};
  if (ref($operations) eq 'HASH'){
    $operations = [ $operations ];
  }
  return $operations ? $operations : [];
}

# Expects : [hash]  - HASH with URL to a JSON file
# Returns : [hash]  - Decoded JSON as a hash or array
sub getJsonContent {
  my ($self, $link) = @_;

  if (checkInputParams($self, $link)){
    $self->{'logger'}->error("getJsonContent Params error $self, $link");
    return {};
  }
  else {
    $self->{'logger'}->debug("getJsonContent Params seem ok $self, $link");
  }

  if (!defined $link->{'href'} || $link->{'href'} eq "" ) {
    $self->{'logger'}->error("Cannot get the JSON content. The JSON file link is an empty string.");
    return {};
  }

  my $url = $link->{'href'};
  my $resp = $self->apiRequest('GET', $link->{'type'}, $url);

  return $resp ? $resp : {};
}

sub add_start_end {
  # start,end: unixtime
  my ($self, $url, $start, $end) = @_;
  my $offset_minutes = 1;

  if ($self->api_simulation_mode()) {
    $start = time-5000;
  }

  $start = $start ? strftime('%Y-%m-%dT%H:%M:%S%z', localtime($start - $offset_minutes  * 60 )) : undef;
  $end = $end ? strftime('%Y-%m-%dT%H:%M:%S%z', localtime($end)) : undef;

  $url = "$url?";
  $url = $start ? $url . 'StartTS=' . $start . "&" : $url;
  $url = $end   ? $url . 'EndTS='   . $end   . '&' : $url;
  $url =~ s/.$//g;

  return $url;
}


#
# HMC REST API requests as Login, API Request, Logout
# accepts params : (method, type, url) and returns output in hash
#
#
# Additional options:
#
#   - set DEFAULT_TIMEOUT
#   - numOfRequests: request counter
#   - keep_as_last_response: keep last response in Power instance, use during connection tests
#   - save_http_response: save request to logs/power/hcfg_id, name based on url
#   - DEBUG_HMC_RESPONSE: print anonymized response to logs
#
sub apiRequest {
  my ($self, $method, $type, $url) = @_;

  if (checkInputParams($self, $method, $type, $url)){
    $self->{'logger'}->error("API Request : Params error $self, $method, $type, $url");
    return {};
  }
  else {
    $self->{'logger'}->debug("API Request : Params seem ok $self, $method, $type, $url");
  }

  $self->{'logger'}->info("REQUEST: $method, $type, $url");

  if (!defined $self->{numOfRequests}) {
    $self->{numOfRequests} = 0;
  }
  else {
    $self->{numOfRequests}++;
  }

  my $request_timeout = $self->{'OPTIONS'}{'DEFAULT_TIMEOUT'} || $DEFAULT_TIMEOUT;
  my $ua = LWP::UserAgent->new(
    timeout => $request_timeout,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  $url = chop_link($url);

  my $req_url = $self->{'protocol'}."://".$self->{'host'}.":".$self->{'port'}. $url;

  my $response;
  my $response_success = '';

  if ($self->api_simulation_mode() && hostname_activates_simulation_mode($self->{'host_primary'})) {
    $response = $self->load_mock_response($method, $type, $req_url);
    $response_success = $response->{is_success} || 0;
  }
  else {
    my $req = HTTP::Request->new( $method, $req_url );

    $req->content_type( $type );
    $req->header( 'Accept'=>'*/*' );
    $req->header( 'X-API-Session' => $self->{'APISession'} );


    my $request_start_time = time;
    $response = $ua->request($req);
    my $request_duration = time - $request_start_time;
    if ($request_duration > $self->{'OPTIONS'}{'REQUEST_DURATION_WARNING_LIMIT'}) {
      $self->{'logger'}->error("API Request : Request $req_url took $request_duration seconds.\n");
    }
    else {
      $self->{'logger'}->debug("API Request : Request $req_url took $request_duration seconds.\n");
    }

    if (!defined $response->{is_success}) {
      $response->{is_success} = $response->is_success;
    }
    $response_success = $response->{is_success};
  }


  # Additional request options
  eval {
    if ($self->is_active_keep_last_response()) {
      $self->keep_as_last_response($req_url, $response);
    }
    if ( defined $self->{'OPTIONS'}{'HMC_RESPONSE_SNAPSHOT'} && $self->{'OPTIONS'}{'HMC_RESPONSE_SNAPSHOT'} ) {
      $self->save_http_response($url, $response);
    }
    if ( defined $self->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'} && $self->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'} ) {
      $self->print_anonymized_response($req_url, $response);
    }
  };
  if ($@) {
    # do not fill error log (for now), none of the above affects functionality
    $self->{'logger'}->info("response: additional options error: $@");
  }


  # ERROR message: RC 500 - print received data
  if ( defined $response->{_rc} && "$response->{_rc}" eq "500" ) {
    $self->{'logger'}->error("ERROR: rc 500 from $req_url, response can be found in standard logs");

    if ( defined $response->{_msg}) {
      $self->{'logger'}->error("ERROR: rc 500 from $req_url: MSG: $response->{_msg}");
    }

    $self->{'logger'}->info("ERROR: rc 500 from $req_url");
    $self->print_anonymized_response($req_url, $response);
    $self->{'logger'}->info("ABOVE: rc 500 from $req_url");
  }

  if ( ! $response_success ){
    $self->{'logger'}->error("Response is not success at $req_url \n");
    $self->print_anonymized_response($req_url, $response);
    return {};
  }


  my $content = {};

  if ($type eq 'application/xml' || $type eq 'application/atom+xml'){
    eval {
      if ($response->{"_content"} eq ''){
        $self->{'logger'}->info("WARNING: Empty XML response content at $req_url" );
        return {};
      }
      my $xmlin_start_time = time;

      $content = XMLin( $response->{"_content"} );

      my $xmlin_duration = time - $xmlin_start_time;
      $self->{'logger'}->debug("API Request : XMLin $req_url took $xmlin_duration seconds.\n");
    };
    if ($@){
      $self->{'logger'}->error("Eval Error: $@ : Cannot get XML content of file at " . $req_url );
      $self->{'logger'}->error("$content");
    }
  }
  elsif ($type eq 'application/vnd.ibm.powervm.pcm.json' || $type eq 'application/json') {
    my $decodejson_start_time = time;
    my $decodejson_duration;
    eval {
      $content = (decode_json ($response->{"_content"}));
      $decodejson_duration = time - $decodejson_start_time;
    };
    if ($@){
      $self->{'logger'}->error("Eval Error: $@ : Cannot decode JSON file at " . $req_url);
      $self->{'logger'}->error("$content");
    }
    $self->{'logger'}->debug("API Request : DecodeJSON $req_url took $decodejson_duration seconds.\n");
  }
  else {
    $self->{'logger'}->error("Unsupported content type: $type");
  }
  #
  # Save pretty JSON for development: easier response check
  #
  #my $save_filename = match_url_to_file_path($url);
  #$save_filename = "json-$save_filename";
  #$self->{'logger'}->info("HMC_RESPONSE_SNAPSHOT: SAVING RESPONSE: FILE: $save_filename");
  #Xormon::keepLastResponse($content, "power", $self->{hostcfg_id}, $save_filename);

  if (defined $content->{'HTTPStatus'}{'content'}){
    $self->{'logger'}->error("" . $req_url );
    $self->{'logger'}->error("$content->{'HTTPStatus'}{'content'} | $content->{'ReasonCode'}{'content'} : $content->{'Message'}{'content'}");
  }

  return $content ? $content : {};
}


sub apiRequestPut {
  my ($self, %props) = @_;

  my $method    = $props{'method'}    || "";
  my $type      = $props{'type'}      || "";
  my $url       = $props{'endpoint'}  || "";
  my $payload   = $props{'payload'}   || "";

  $self->{'logger'}->info("REQUEST: $method, $type, $url");

  my $request_timeout = $self->{'OPTIONS'}{'DEFAULT_TIMEOUT'} || $DEFAULT_TIMEOUT;
  my $ua = LWP::UserAgent->new(
    timeout => $request_timeout,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  $url = chop_link($url);

  my $req_url = $self->{'protocol'}."://".$self->{'host'}.":".$self->{'port'}. $url;

  my $response;
  my $response_success = '';

  my $req = HTTP::Request->new( $method, $req_url );

  $req->content_type( $type );
  $req->header( 'Accept'=>'*/*' );
  $req->header( 'X-API-Session' => $self->{'APISession'} );
  $req->content_length( length($payload) );
  $req->content($payload);

  $response = $ua->request($req);

  if (!defined $response->{is_success}) {
    $response->{is_success} = $response->is_success;
  }

  $response_success = $response->{is_success};

  if ( ! $response_success ){
    $self->{'logger'}->error("Response is not success at $req_url \n");
    $self->print_anonymized_response($req_url, $response);
    return {};
  }


  my $content = {};

  if ($type eq 'application/xml' || $type eq 'application/atom+xml' || $type eq 'application/vnd.ibm.powervm.web+xml; Type=JobRequest'){
    eval {
      if ($response->{"_content"} eq ''){
        $self->{'logger'}->info("WARNING: Empty XML response content at $req_url" );
        return {};
      }
      my $xmlin_start_time = time;

      $content = XMLin( $response->{"_content"} );

      my $xmlin_duration = time - $xmlin_start_time;
      $self->{'logger'}->debug("API Request : XMLin $req_url took $xmlin_duration seconds.\n");
    };
    if ($@){
      $self->{'logger'}->error("Eval Error: $@ : Cannot get XML content of file at " . $req_url );
      $self->{'logger'}->error("$content");
    }
  }

  return $content ? $content : {};
}

#
# HMC Log collection via CLI Runner
#
# 1. get console id
# 2. console id -> fetch CLI Runner with command -> parse job ID
# 3. wait for job completion, fetch result
# 4. parse hardware logs
#
sub collect_hw_logs {
  my ($self) = @_;

  my $JOB_WAIT_INTERVAL = 10; # interval between time(HMC job created) - time(HMC job result fetched)
  my $LAST_LOG_FETCH = 0;
  my $DAYS_TO_FETCH = 365;
  my $latest_logged_time = 0;

  $self->{'logger'}->info("hwlogs: start");

  if ( defined $self->{'microservice_data_into_db'}{'lastFetchHWLog'}
    && $self->{'microservice_data_into_db'}{'lastFetchHWLog'}
    && Xormon::isdigit($self->{'microservice_data_into_db'}{'lastFetchHWLog'})
  ){
    $LAST_LOG_FETCH = $self->{'microservice_data_into_db'}{'lastFetchHWLog'};
    if ($LAST_LOG_FETCH) {
      $DAYS_TO_FETCH = int( ( time - $LAST_LOG_FETCH ) / 86400 ) + 1;
    }
  }

  $self->{'logger'}->info("hwlogs: LAST_LOG_FETCH:    ".$LAST_LOG_FETCH);
  $self->{'logger'}->info("hwlogs: TIME:              ".time);

  $self->{'logger'}->info("hwlogs: DAYS_TO_FETCH:     $DAYS_TO_FETCH");
  $self->{'logger'}->info("hwlogs: JOB_WAIT_INTERVAL: $JOB_WAIT_INTERVAL");

  #
  # Fetch
  #
  my $console_id = $self->collect_hmc_id();
  my $timestamp_log_fetch = time;
  my $cli_job_id = $self->cli_runner(
    'console_id' => $console_id,
    'cmd' => "lssvcevents -t hardware -d $DAYS_TO_FETCH",
  );

  my $architecture_server_rc = $self->{'xormon'}->saveArchitecture(
    [{
      "item_id"       => "$console_id",
      "label"         => $self->{'host'},
      "hw_type"       => 'power',
      "subsystem"     => 'hmc',
      "parents"       => [],
      "hostcfg_id"    => $self->{'hostcfg_id'}
    }]
  );
  $self->{'logger'}->info("hwlogs: HMC ARCH RC: $architecture_server_rc ");

  sleep($JOB_WAIT_INTERVAL);

  my $logs_data = $self->apiRequest(
    'GET', 'application/xml',
    "/rest/api/uom/jobs/$cli_job_id"
  );

  #
  # Server map
  # - logs include only name / MTMS
  my %server_map_name_uuid = ();
  my %server_map_mtms_uuid = ();
  my $servers = $self->getServers();
  for my $server (@{$servers}){
    my $server_uuid = $server->{'Metadata'}{'Atom'}{'AtomID'} ? $server->{'Metadata'}{'Atom'}{'AtomID'} : undef;
    my $server_name = $server->{'SystemName'}{'content'} ? $server->{'SystemName'}{'content'} : undef;

    my $machine_type = $server->{'MachineTypeModelSerialNumber'}{'MachineType'}{'content'} ? $server->{'MachineTypeModelSerialNumber'}{'MachineType'}{'content'} : undef;
    my $model = $server->{'MachineTypeModelSerialNumber'}{'Model'}{'content'} ? $server->{'MachineTypeModelSerialNumber'}{'Model'}{'content'} : undef;
    my $serial_number = $server->{'MachineTypeModelSerialNumber'}{'SerialNumber'}{'content'} ? $server->{'MachineTypeModelSerialNumber'}{'SerialNumber'}{'content'} : undef;

    $server_map_name_uuid{$server_name} = $server_uuid;
    $server_map_mtms_uuid{"${machine_type}-${model}\/$serial_number"} = $server_uuid;
  }

  #
  # Parse
  #
  my @hmc_log_data = ();
  my $stat_total_log_lines = 0;

  for my $job_parameter_block (@{$logs_data->{'content'}{'JobResponse:JobResponse'}{'Results'}{'JobParameter'}}) {
    if ($job_parameter_block->{'ParameterName'}{'content'} eq 'result') {
      #Xormon::keepLastResponse($job_parameter_block, "power", $self->{hostcfg_id}, "hw_logs");
      my $complete_logs = $job_parameter_block->{'ParameterValue'}{'content'};
      my @log_lines = split("problem_num=", $complete_logs);

      for my $log_line (@log_lines) {

        my $log_id = "";
        my $created_time = "";
        my $analyzing_hmc = "";
        my $server_uuid = "";
        my $server_name = "";
        my $log_text = "";
        my $event_severity = "";

        #
        # Time
        #
        if ( $log_line =~ /,created_time=(.*),reporting_name/) {
          $created_time = int( str2time($1));
          $self->{'logger'}->info("hwlogs: time: $created_time \n");
          $stat_total_log_lines += 1;

          if ( !Xormon::isdigit($created_time) ) {
            $self->{'logger'}->error("hwlogs: parsing error: time=$created_time");
            last;
          }
          if( Xormon::isdigit($created_time) && $created_time <= $LAST_LOG_FETCH ) {
            # only unsaved logs
            $self->{'logger'}->info("hwlogs: skip: $created_time <= $LAST_LOG_FETCH ");
            next;
          }
          if( Xormon::isdigit($created_time) && $created_time > $latest_logged_time ) {
            $latest_logged_time = $created_time;
          }
        }
        else {
          # not log line element
          next;
        }
        #
        # Log UUID
        #
        if ( $log_line =~ /,problem_uuid=(.*),comments/) {
          $log_id = $1;
        }
        #
        # HMC name
        #
        if ( $log_line =~ /,analyzing_hmc=(.*),event_time/) {
          $analyzing_hmc = $1;
        }
        if ( $log_line =~ /,event_severity=(.*),analyzing_mtms/) {
          $event_severity = $1;
        }
        #
        # System UUID + Name
        #
        if ( $log_line =~ /,sys_mtms=(.*),enclosure_mtms/) {
          if ( defined $server_map_mtms_uuid{$1} ) {
            $server_uuid = $server_map_mtms_uuid{$1};
          }
        }
        if ( $log_line =~ /,sys_name=(.*),sys_mtms/) {
          $server_name = $1;
          if ($server_name eq $analyzing_hmc) {
            $server_name = "";
          }
        }
        #
        # Text
        #
        if ( $log_line =~ /,text=(.*)\,created_time/) {
          $log_text = $1;
        }
        elsif ( $log_line =~ /\"text=(.*)\"\,created_time/) {
          $log_text = $1;
        }
        #
        # LPAR (if relevant)
        #
        my $partition_name = "";
        if ( $log_line =~ /,partition_name=(.*)\,partition_hostname/) {
          $partition_name = $1;
        }
        #
        # Type (eg service)
        #
        my $notification_type = "";
        if ( $log_line =~ /,notification_type=(.*)\,problem_uuid/) {
          $notification_type = $1;
        }

        if ($analyzing_hmc) {
          push (@hmc_log_data, {
            #"log_id"    => $log_id, # not used
            "item_id"   => $console_id,
            "time"      => $created_time,
            "message"   => $log_text,
            "severity"  => "",
            "metadata"  => {
              "hmc"             => "$analyzing_hmc",
              "server"          => "$server_name",
              "lpar"            => "$partition_name",
              "type"            => "$notification_type",
              "event_severity"  => "$event_severity",
            }
          });
        }

      }
    }
  }

  #
  # Save
  #
  my $rc_logs = 201;
  $self->{'logger'}->info("hwlogs: to save / fetched : ".scalar(@hmc_log_data)." / $stat_total_log_lines");

  if (scalar(@hmc_log_data)) {
    $rc_logs = $self->{'xormon'}->saveLog(\@hmc_log_data);

    $self->{'logger'}->info("hwlogs: save [$rc_logs] \n");
    $self->{'logger'}->info("hwlogs: latest logline time: $latest_logged_time");

    if ($rc_logs == 201) {
      if ($timestamp_log_fetch > $latest_logged_time) {
        # command returns logs to call time (which takes some time)
        $self->{'microservice_data_into_db'}{'lastFetchHWLog'} = $timestamp_log_fetch;
      }
      else {
        $self->{'microservice_data_into_db'}{'lastFetchHWLog'} = $latest_logged_time;
      }
    }

  }
  else {
    $self->{'logger'}->info("hwlogs: no new loglines");
  }

  $self->{'logger'}->info("hwlogs: MS data: lastFetchHWLog: $self->{'microservice_data_into_db'}{'lastFetchHWLog'}");
  $self->{'logger'}->info("hwlogs: done");

  return $rc_logs;
}


# used only once, look into endpoint fetches for reuse
sub collect_hmc_id {
  my ($self) = @_;
  my $console_data = $self->apiRequest('GET', 'application/xml', '/rest/api/uom/ManagementConsole');

  my $console_id = $console_data->{'entry'}{'content'}{'ManagementConsole:ManagementConsole'}{'Metadata'}{'Atom'}{'AtomID'};

  return $console_id;
}


sub cli_runner {
  my ($self, %props) = @_;

  my $console_id  = $props{'console_id'}  || "";
  my $cmd         = $props{'cmd'}         || "";

  my $cli_payload = $self->clirunner_cmd_payload($cmd);

  my $console_data = $self->apiRequestPut(
    'method' => 'PUT',
    'type' => 'application/vnd.ibm.powervm.web+xml; Type=JobRequest',
    'endpoint' => "/rest/api/uom/ManagementConsole/${console_id}/do/CLIRunner",
    'payload' => $cli_payload,
  );

  # parse out job id for fetch
  my $job_id = $console_data->{'content'}{'JobResponse:JobResponse'}{'JobID'}{'content'};
  return $job_id;
}


sub clirunner_cmd_payload {
  my ($self, $cli_command) = @_;

  return ' <JobRequest:JobRequest xmlns:JobRequest="http://www.ibm.com/xmlns/systems/power/firmware/web/mc/2012_10/" xmlns="http://www.ibm.com/xmlns/systems/power/firmware/web/mc/2012_10/" xmlns:ns2="http://www.w3.org/XML/1998/namespace/k2" schemaVersion="V1_2_0">
       <Metadata>
          <Atom />
       </Metadata>
       <RequestedOperation kxe="false" kb="CUR" schemaVersion="V1_2_0">
          <Metadata>
             <Atom />
          </Metadata>
          <OperationName kxe="false" kb="ROR">CLIRunner</OperationName>
          <GroupName kxe="false" kb="ROR">ManagementConsole</GroupName>
       </RequestedOperation>
       <JobParameters kxe="false" kb="CUR" schemaVersion="V1_2_0">
          <Metadata>
             <Atom />
          </Metadata>
          <JobParameter schemaVersion="V1_0">
             <Metadata>
                <Atom />
             </Metadata>
             <ParameterName kxe="false" kb="ROR">cmd</ParameterName>
             <ParameterValue kxe="false" kb="CUR">'."$cli_command".'</ParameterValue>
          </JobParameter>
          <JobParameter schemaVersion="V1_0">
             <Metadata>
                <Atom />
             </Metadata>
             <ParameterName kxe="false" kb="ROR">acknowledgeThisAPIMayGoAwayInTheFuture</ParameterName>
             <ParameterValue kxe="false" kb="CUR">true</ParameterValue>
          </JobParameter>
       </JobParameters>
    </JobRequest:JobRequest>
    '
}


#------------------------------------------------------------------------------------------------
# Utilities
#------------------------------------------------------------------------------------------------
# TODO: separate module

# Use regex to get rid of e.g. https://127.0.0.1:12443 in the URL.
# Subroutine apiRequest expects e.g. "/rest/api/pcm/prefernces" and adds e.g. "https://hmc_ip:12443" at the begginning.
# This is needed as some versions of HMC put localhost or 127.0.0.1 to the URL for some reason. Switch to the valid HMC IP.
sub chop_link {
  my $link = shift;
  $link =~ s/^.*rest\/api/\/rest\/api/g;
  return $link;
}

# NOTE: check XMLin - option to enforce array exists
sub to_array {
  my $in = shift;
  my $array = ref($in) eq "ARRAY" ? $in : [ $in ]; #if it is not an array, make it an array
  return $array;
}

sub basename {
  my $full = shift;
  my @base = split( /\//, $full );
  my $result = $base[-1] || "";
  return $result;
}

sub hash_check {
  my $expected_hash_ref = shift || "";

  if (! $expected_hash_ref ) {
    #print"0\n";
    return 0;
  }

  if (defined $expected_hash_ref && ref($expected_hash_ref) eq "HASH") {
    #print"1\n";
    return 1;
  }
  else {
    #print"0\n";
    return 0;
  }
}

# Helper for Virtualization.ts
sub generate_conf_prescription {
  my $metric = shift;

  print "$metric: {\n";
  print "  label: \"$metric\",\n";
  print "},\n";
}

sub reformat_item_response {
  # Commonly used formattings of HMC elements:
  # 1 single item => plain data with id in the first level
  # 2 more items  => id array with plain data for each item
  # reformat_item_response creates common id-centric hash
  my $raw_response      = shift;
  my $desired_resource  = shift; # e.g. 'VirtualIOServer:VirtualIOServer'

  my $response_item_data = {};

  if (!hash_check($raw_response)) {
    return $response_item_data;
  }

  # more items => id array with plain data for each item
  if (defined $raw_response->{'entry'}{'id'}){
    my $item_uid = $raw_response->{'entry'}{'id'};
    my $item_data = $raw_response->{'entry'}{'content'}{$desired_resource};
    $response_item_data->{$item_uid} = $item_data;
  }
  elsif ((! %{$raw_response->{'entry'}}) && defined $raw_response->{'id'}){
    my $item_uid = $raw_response->{'id'};
    my $item_data = $raw_response->{'content'}{$desired_resource};
    $response_item_data->{$item_uid} = $item_data;
  }
  else {
    for my $item_uid (keys %{ $raw_response->{'entry'} }){
      my $item_data = $raw_response->{'entry'}{$item_uid}{'content'}{$desired_resource};
      $response_item_data->{$item_uid} = $item_data;
    }
  }

  return $response_item_data;
}

#------------------------------------------------------------------------------------------------
# API Simulation and response-based debug
#------------------------------------------------------------------------------------------------
sub hostname_activates_simulation_mode {
  # hostname -> enable mock data load
  my $host_to_check = shift;

  if ($PURE_PRODUCTION) {
    # no mocks allowed in this mode
    return 0;
  }

  if ($host_to_check eq "cssz-mock") {
    print STDERR "DEVELOPMENT MOCK DATA LOAD !!!\n";
    return 1;
  }
  if ($host_to_check eq "lw-udp-mock") {
    print STDERR "DEVELOPMENT MOCK DATA LOAD !!!\n";
    return 1;
  }
  if ($host_to_check eq "fv-hmc01-mock") {
    print STDERR "DEVELOPMENT MOCK DATA LOAD !!!\n";
    return 1;
  }
  if ($host_to_check eq "fv-hmc02-mock") {
    print STDERR "DEVELOPMENT MOCK DATA LOAD !!!\n";
    return 1;
  }
  if ($host_to_check eq "fv-hmc03-mock") {
    print STDERR "DEVELOPMENT MOCK DATA LOAD !!!\n";
    return 1;
  }
  if ($host_to_check eq "fv-hmc04-mock") {
    print STDERR "DEVELOPMENT MOCK DATA LOAD !!!\n";
    return 1;
  }

  return 0;
}

sub api_simulation_mode {
  my ($self) = @_;
  if ($PURE_PRODUCTION) {
    # NEVER USE WITH THIS FLAG
    return 0;
  }
  $self->{'logger'}->error("RUNNING MODE IS NOT PURE PRODUCTION!!");

  if (defined $self->{"SIMULATION_MODE"} && $self->{"SIMULATION_MODE"}) {
    return 1;
  }
  else {
    return 0;
  }
}

sub load_mock_response {
  my ($self, $method, $type, $_url) = @_;

  my $resp = {};
  sub file_to_string {
    my $filename = shift;
    my $json;
    open(FH, '<', $filename) || print( " Can't open: $filename : $!" . __FILE__ . ":" . __LINE__ ) && return 0;
    while(<FH>){
       $json .= $_;
    }
    close(FH);
    return $json;
  }
  # DEVELOPMENT: LOAD JSON DATA
  my $file_name = match_url_to_file_path($_url); # returns basic filename (e.g. usage_tags.json)
  my $path_to_read = "/home/lpar2rrd/nextgen/power_response/$self->{'host_primary'}/${file_name}.json";
  eval{
    $resp  = decode_json(file_to_string($path_to_read));
  };
  if($@){
    print STDERR ( "Unknown file: $path_to_read \n");
    print "$@";
    $resp = {};
  }

  return $resp;
}

# Method for response snapshot debug.
sub save_http_response {
  my ($self, $url_to_save, $data_to_save) = @_;

  if ( defined $self->{'OPTIONS'}{'HMC_RESPONSE_SNAPSHOT'} && $self->{'OPTIONS'}{'HMC_RESPONSE_SNAPSHOT'} ) {
    $self->{'logger'}->info("HMC_RESPONSE_SNAPSHOT: SAVING RESPONSE: URL: $url_to_save");

    my $save_filename = match_url_to_file_path($url_to_save);

    eval {
      my %mock_data = (
        '_content'    => $data_to_save->{'_content'},
        '_msg'        => $data_to_save->{'_msg'},
        '_rc'         => $data_to_save->{'_rc'},
        'is_success'  => $data_to_save->{is_success},
      );
      $self->{'logger'}->info("HMC_RESPONSE_SNAPSHOT: SAVING RESPONSE: FILE: $save_filename");
      Xormon::keepLastResponse(\%mock_data, "power", $self->{hostcfg_id}, $save_filename);
    };
    if ($@) {
    }

  }

}

# Name used to save response snapshot
sub match_url_to_file_path {
  my $url_received  = shift;
  my $response_type = shift || ""; # meant as xml/json

  #$self->{'logger'}->info("HMC_RESPONSE_SNAPSHOT - [${response_type}] match_url_to_file_path\n");

  my $file_name = $url_received;

  $file_name =~ s/.*rest\///;
  $file_name =~ s/\//-/g;

  $file_name =~ s/202\d\d\d\d\dT\d\d\d\d\d\d[+-]\d\d\d\d/time-format-nosep/g;
  $file_name =~ s/202\d-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d\d\d/time-format-sep/g;

  if ($response_type){
    $file_name = "${response_type}-$file_name";
  }
  else {
    $file_name = "$file_name";
  }

  my $filepath = "$file_name";
  #$self->{'logger'}->info("HMC_RESPONSE_SNAPSHOT - file: ${filepath}");

  return $filepath;
}

#------------------------------------------------------------------------------------------------
# Connectivity
#------------------------------------------------------------------------------------------------
# Try connection to HMC (or both if dual HMC mode)
# OK = both HMC approachable
# NOK = at least one HMC cannot be approached
#   OK  -> 1, ""
#   NOK -> 0, "Message describing problem"
sub hosts_connection_check {
  my ($self) = @_;

  if ($self->api_simulation_mode() && hostname_activates_simulation_mode($self->{'host_primary'})) {
    return (1, "");
  }

  my $connected_1 = $self->conntest_primary_hmc();
  my $connected_2 = 1;
  if ($self->{'dual_hmc'}) {
    $connected_2 = $self->conntest_secondary_hmc();
  }
  my $message = "";

  my $hmc_user = $self->{'username'} || "undefined user";

  if ( ! $connected_1 ) {
    $message .= "Cannot connect to HMC at  $self->{'protocol'}://$self->{'host_primary'}:$self->{'port'} as ${hmc_user}. ";
  }
  if ( ! $connected_2 ) {
    $message .= "Cannot connect to second HMC (dual HMC mode) at $self->{'protocol'}://$self->{'host_secondary'}:$self->{'port'} as ${hmc_user}.";
  }

  # NOTE: think of sending warning if 1 host is not ok and error if both are not ok
  my $connection_combined = $connected_1 && $connected_2;

  $self->{'logger'}->info("hosts_connection_check: Connection $connection_combined");
  $self->{'logger'}->info("hosts_connection_check: Message: $message");

  return ($connection_combined, $message);
}

sub conntest_primary_hmc {
  my ($self) = @_;
  if ($self->api_simulation_mode() && hostname_activates_simulation_mode($self->{'host_primary'})) {
    return 1;
  }
  return Test::connTest($self->{'host_primary'}, $self->{'port'});
}

sub conntest_secondary_hmc {
  my ($self) = @_;
  if ($self->{'dual_hmc'}) {
    return Test::connTest($self->{'host_secondary'}, $self->{'port'});
  }
  else {
    return 0;
  }
}

sub save_hmc_servers_connection_status {
  my $self                = shift;
  my $connection_state    = shift; # 0=NOK, 1=OK, 2=WARN
  my $hostcfg_id_send     = shift;
  my $message             = shift || "";

  if ( ! $connection_state ) {
    $self->{'logger'}->info("$message");
    $self->{'logger'}->error("$message");
  }

  $self->{'logger'}->info("HMC - SERVER connection: $connection_state ");

  my %server_data_status = (
    'hwType'        => 'power',
    'connection'    => int($connection_state), # keep int: otherwise it might get passed as string and not evaluated properly
    'hostcfg_id'    => $hostcfg_id_send,
    'message'       => $message,
  );

  if ( ! $self->{'SERVER_CONNECTION_SAVED'} ) {
    my $hs_rc = $self->{'xormon'}->isConnectedForHostcfgId(\%server_data_status);
    $self->{'logger'}->info("HMC status saved ($hs_rc)");
    $self->{'logger'}->info(Dumper \%server_data_status);

    #if (!$self->{'HMC_CONNECTION_SAVED'}) {
    #  $self->{'xormon'}->isConnected($connection_state, "");
    #  $self->{'logger'}->info("HMC_CONNECTION_SAVED: $self->{'HMC_CONNECTION_SAVED'}");
    #}

  }
  else {
    $self->{'logger'}->info("WARN: connection status was already saved!");
  }

  $self->{'SERVER_CONNECTION_SAVED'} = 1;
  # NOTE: saved during propagation = disable rewrite
  $self->{'HMC_CONNECTION_SAVED'} = 1;

};

sub save_hmc_is_connected {
  my $self              = shift;
  my $status            = shift; # 0 | 1
  my $connection_msg    = shift || "";


  if (!$self->{'HMC_CONNECTION_SAVED'}) {
    $self->{'logger'}->info("Saving HMC connection - Status: ${status} MSG: $connection_msg");
    if ($status eq 1) {
      $self->{'xormon'}->isConnected(1);
    }
    else {
      $self->{'xormon'}->isConnected($status, $connection_msg);
    }
    $self->{'HMC_CONNECTION_STATE'} = $status;
    $self->{'HMC_CONNECTION_SAVED'} = 1;
  }
  else {
    $self->{'logger'}->info("Service tries to save already saved HMC connection status!");
    $self->{'logger'}->info("Status: ${status} MSG: $connection_msg");
  }

}

sub save_hmc_servers_data_status {
  # serves as propagated hasData
  # now: used only for unknown
  #   - no connection => propagate unknown state to servers
  # TODO: refactor - merge with connection
  my $self                = shift;
  my $data_status         = shift; # -1|0|1
  my $hostcfg_id_send     = shift;
  my $message             = shift || "";

  $self->{'logger'}->info("HMC data state: $data_status ");

  my %server_data_status = (
    'hwType'        => 'power',
    'data'          => int($data_status),
    'hostcfg_id'    => $hostcfg_id_send,
    'message'       => $message,
  );

  if (!$self->{'SERVER_DATA_STATUS_SAVED'}) {
    my $hs_rc = $self->{'xormon'}->hasDataForHostcfgId(\%server_data_status);
    $self->{'logger'}->info("HMC data status saved ($hs_rc)");
    $self->{'SERVER_DATA_STATUS_SAVED'} = 1;
  }

};

# SERVER HEALTH, DATA, CONNECTION
#
# TODO: use $power to save specific info about performance data
# - perf run vs conf run - they could overwrite each other, keep single function for both
sub server_hs {
  my ($self, $servers_info) = @_;

  $self->{'logger'}->info("HEALTH: servers");

  my @status_servers = ();
  my $server_shared_message = "";
  my $server_default_status = 'ok';

  # HMC: SHARED ENDPOINTS
  # call once and propagate to each server
  $self->set_on_keep_last_response();

  my $last_response = {};

  my $console_info = $self->apiRequest('GET', 'application/xml', "/rest/api/uom/ManagementConsole");

  for my $server_info (@{$servers_info}){
    # NOTE: This is not ideal - health status is based on servers in response
    my $server_uid =  $server_info->{'Metadata'}{'Atom'}{'AtomID'};
    my $server_name =  $server_info->{'SystemName'}{'content'};

    if ($self->is_server_excluded($server_uid)) {
      $self->{'logger'}->error("Server Excluded ($server_uid): Skipping HS");
      next;
    }

    if ( !defined $server_uid || !defined $server_name ) {
      $self->{'logger'}->error("Not defined server_uid for configuration, skip");
      next;
    }

    #
    # DATA HEALTH
    #
    # Check server state: operating, powered off, unknown
    my $data_status = $server_default_status;
    my $data_message = "$server_shared_message\n";

    #
    # HMC TIME CHECK
    #
    # below path might be missing
    #print Dumper $console_info->{entry}{content}{'ManagementConsole:ManagementConsole'}{'ManagementConsoleTime'};
    #print Dumper $console_info->{entry}{content}{'ManagementConsole:ManagementConsole'}{'CurrentTimezone'};
    if ( defined $console_info->{entry}{'published'} ) {
      my $hmc_time = int(str2time($console_info->{entry}{'published'}));
      my $now_ts = time;

      my $time_diff_xormon_hmc= $hmc_time - $now_ts;

      $self->{'logger'}->info("TIME HMC: $hmc_time ");
      $self->{'logger'}->info("NOW     : $now_ts ");
      $self->{'logger'}->info("DIFF    : $time_diff_xormon_hmc ");

      if ( abs($time_diff_xormon_hmc) > 3600 ) {
        $data_status = 'warning';
        $data_message .= "The time is different on Xormon server [$now_ts] and HMC [$hmc_time] \n";
        $data_message .= "Difference of $time_diff_xormon_hmc seconds can result in data collection problems \n";
        $data_message .= "Make sure time zone and actual time is correct on the HMC.\n";
        $data_message .= "Note: each time zone change requires HMC reboot. \n";

        $self->{'logger'}->error($data_message);
      }
    }

    #
    # SERVER PRECONDITION FOR PERF DATA - data collection enabled
    #
    if ( $server_info->{'LongTermMonitorEnabled'}{'content'} eq 'false' ) {
      $data_status = 'warning';
      # IMPORTANT: this message is used in HS table regex: if there is this message, then there will be documentation link
      $data_message .= "Long term monitor is not enabled. \n";
      #$data_message .= qq(Follow <a href="https://xormon.com/IBM-Power-monitoring-installation.php" target="_blank">this</a> to enable it.);

    }
    elsif ( $server_info->{'AggregationEnabled'}{'content'} eq 'false' ) {
      $data_status = 'warning';
      $data_message .= "Aggregation is not enabled. \n";
    }
    #$server_info->{'AggregationEnabled'}{'content'};
    #$server_info->{'LongTermMonitorEnabled'}{'content'};
    #$server_info->{'ShortTermMonitorEnabled'}{'content'};
    #$server_info->{'EnergyMonitorEnabled'}{'content'};
    #$server_info->{'EnergyMonitoringCapable'}{'content'};
    #$server_info->{'ComputeLTMEnabled'}{'content'};

    #
    # VIOS endpoint
    # - very common error, message about issue is included in body
    my $vioses_server = $self->apiRequest('GET', 'application/xml', "/rest/api/uom/ManagedSystem/${server_uid}/VirtualIOServer");

    $last_response = $self->get_last_response();
    if ((!$last_response->{'is_success'}) || "$last_response->{'_rc'}" eq '500') {
      my $content_cut = "";

      $last_response->{'_content'} =~ s/\R//g;

      if (defined $vioses_server->{'Message'}{'content'}) {
        $content_cut = $vioses_server->{'Message'}{'content'};
        $content_cut = "Content Message: \'${content_cut}\'";
      }
      elsif ($last_response->{'_content'} =~ m/\<Message.*\>(.*)\<\/Message.*/ ){
        $content_cut = "Content Message: \'$1\'";
      }
      else {
        $content_cut = "Complete error response can be found in XorMon logs -> IBM Power section";
        $self->{'logger'}->error(Dumper $vioses_server);
      }

      print Dumper $last_response->{'_content'};

      # several times encountered: rc 500, no message, content includes message
      my $vios_message = "REST API ERROR:\n";
      $vios_message .= "GET /rest/api/uom/ManagedSystem/${server_uid}/VirtualIOServer\n";
      my $help_message .= qq(Check this for resolution: https://xormon.com/IBM-Power-Systems-VIO-issue.php\n\n);
      $vios_message .= qq(RC: $last_response->{'_rc'}\nMessage: \'$last_response->{'_msg'} \'\n$content_cut\n$help_message\n);


      $data_status = 'warning';
      $data_message .= $vios_message;
      print Dumper $vios_message;
    }


    #
    # SERVER CONFIGURATION CHECK
    #
    my $server_configuration = $self->collect_server_configuration($server_uid);

    $last_response = $self->get_last_response();
    if ((!$last_response->{'is_success'}) || "$last_response->{'_rc'}" eq '500') {
      my $content_cut = "";
      my $reason_code_msg = "";

      if ($last_response->{'_content'} =~ m/\<ReasonCode.*\>(.*)\<\/ReasonCode.*/ ){
        $reason_code_msg = "ReasonCode: \'$1\'";
      }

      if ($last_response->{'_content'} =~ m/\<Message.*\>(.*)\<\/Message.*/ ){
        $content_cut = "Content Message: \'$1\'";
      }
      else {
        $content_cut = "Complete error response can be found in XorMon logs -> IBM Power section";
        $self->{'logger'}->error(Dumper  $last_response);
      }
      print Dumper $last_response->{'_content'};

      my $message = "HMC REST API ERROR detail:\n";
      $message .= "GET /rest/api/uom/ManagedSystem/$server_uid \n";
      # several times encountered: rc 500, no message, content includes message
      $message .= qq(RC: $last_response->{'_rc'}\nMessage: \'$last_response->{'_msg'} \'\n$reason_code_msg\n$content_cut \n);
      $self->{'logger'}->error($message);

      $data_status = 'error';
      $data_message .= "Configuration data error: $message \n";
    }

    #
    # SERVER TIME CHECK - log only
    #
    my $xormon_time = time;
    my $server_time = int($server_configuration->{'SystemTime'}{'content'} / 1000);

    my $time_diff_xormon_server = $server_time - $xormon_time;

    if ( abs($time_diff_xormon_server) > 3600 ) {
      # SystemTime does not cause data collection problems, keep only in log.
      # Check connection test server time section.
      #$data_status = 'warning';
      my $data_extra_message .= "The time is different on Xormon server [$xormon_time] and Managed System [$server_time] \n";
      $data_extra_message .= "Difference of $time_diff_xormon_server seconds can result in data collection problems \n";
      $self->{'logger'}->info($data_extra_message);
    }


    # TODO: add time dependence - how many wrong perf collections is backward-collectable?
    #       => either warning (does not collect, but still could if you fix it) OR error (missing data)
    if ( $self->{'task'} eq 'perf' ) {

      if ( defined $self->{'STATUS'}{'SERVER'}{$server_uid}{'perf-status'} ) {

        if ( $self->{'STATUS'}{'SERVER'}{$server_uid}{'perf-status'} eq 'ok' ) {
          # Do nothing... pass status
          #$data_status = 'ok';
        }
        else {
          $data_status = 'error';
          $data_message .= "No performance data. \n";
        }

      }
      else {
        # server was not in performance part of code (does it mean no data?)
        if ( $data_status eq 'ok' ) {
          $data_status = 'unknown';
        }
        $data_message .= "No performance data. \n";
      }
    }


    #
    # HEALTH STATUS
    #
    # Check server state: operating, power off, unknown
    # data = server state
    # TODO: severity for no data = unknown?
    my $server_state = defined $server_configuration->{'State'}{'content'} ? $server_configuration->{'State'}{'content'} : 'unknown';
    my $health_status;

    if ($server_state eq 'operating'){
      $health_status = 'ok';
    }
    else {
      $health_status = 'warning';
      # DATA - pass status
      if ($server_state eq 'power off'){
        $data_status = 'error';
        $data_message = ''; # health message with server state is sufficient for server powered off
      }
    }

    #
    # CONNECTION
    #
    # Connection state is ok, as this code happens in HMC response.
    my $server_connection_status = 'ok';

    my %server_status = (
      'item_id'   => $server_uid,
      'status'    => $health_status,
      'updated'   => "".localtime()."",
      'data'      => $server_state
    );

    my %server_conn_status = (
      'item_id'   => $server_uid,
      'status'    => $server_connection_status,
      'type'      => 'connection',
      'data'      => ''
    );

    my %server_data_status = (
      'item_id'   => $server_uid,
      'status'    => $data_status,
      'type'      => 'data',
      'data'      => $data_message
    );

    push(@status_servers, \%server_status);

    # HMC connection state: 0 == at least one HMC nok => do not rewrite server status
    if ( $self->{'HMC_CONNECTION_STATE'} && defined  $self->{'SERVER_CONNECTION_SAVED'} && ! $self->{'SERVER_CONNECTION_SAVED'} ) {
      push(@status_servers, \%server_conn_status);
    }

    if ( $self->{'task'} eq 'perf' && ! $self->{'SERVER_DATA_STATUS_SAVED'}) {
      push(@status_servers, \%server_data_status);
    }

  }

  $self->set_off_keep_last_response();

  my $hs_rc = $self->{'xormon'}->saveStatus(\@status_servers);
  $self->{'SERVER_CONNECTION_SAVED'}  = 1;
  $self->{'HMC_CONNECTION_SAVED'}     = 1;
  $self->{'SERVER_DATA_STATUS_SAVED'} = 1;
  $self->{'logger'}->info("Save Health Status ($hs_rc)");
}

sub choose_preferred_host_from_dual_hmc {
  my ($self) = @_;

  my $connected = Test::connTest($self->{'host'}, $self->{'port'});
  if ($connected != 1 && $self->{'dual_hmc'}) {
    $self->{'logger'}->info("Primary HMC at $self->{'host'}:$self->{'port'} has no connection!");

    $connected = Test::connTest($self->{'second_host'}, $self->{'port'});
    if ($connected == 1) {
      $self->{'host'} = $self->{'second_host'};
    }
  }

}

#------------------------------------------------------------------------------------------------
# Session
#------------------------------------------------------------------------------------------------
# login_to_hmc
# logout
# check_db_token_and_logout_if_necessary
#
# Attr: $self->{'APISession'}
#
# TODO: primary/secondary host checks - note, that now the host is overwritten during session generation
#   - 'host': can alter between original 'host' and secondary 'second_host'
#   => read dual HMCs from 'host_primary' and 'host_secondary'
#   - now: host is rewritten during session load, scripts then use it
#
sub login_to_hmc {
  my ($self) = @_;

  $self->{'logger'}->info("Getting session");

  if ($self->api_simulation_mode() && hostname_activates_simulation_mode($self->{'host_primary'})) {
    $self->{'APISession'} = "mock_session";
    return 1;
  }

  $self->choose_preferred_host_from_dual_hmc();
  my $request_timeout = $self->{'OPTIONS'}{'DEFAULT_TIMEOUT'} || $DEFAULT_TIMEOUT;

  my $url = "$self->{'protocol'}://$self->{'host'}:$self->{'port'}/rest/api/web/Logon";
  my $session = 'invalid_session_token';

  if (!defined $self->{'username'} || !defined $self->{'password'} ){
    $self->{'logger'}->error("Not defined username or password");
    $self->{'APISession'} = $session;
    return 0; #nok
  }

  my $ua = LWP::UserAgent->new(
    timeout => $request_timeout,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $request_body = <<_REQUEST_;
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<LogonRequest xmlns="http://www.ibm.com/xmlns/systems/power/firmware/web/mc/2012_10/" schemaVersion="V1_0">
  <UserID kb="CUR" kxe="false">$self->{'username'}</UserID>
  <Password kb="CUR" kxe="false">$self->{'password'}</Password>
</LogonRequest>
_REQUEST_

  my $req = HTTP::Request->new( 'PUT' => $url );
  $req->content_type('application/vnd.ibm.powervm.web+xml');
  $req->content_length( length($request_body) );
  $req->header( 'Accept' => '*/*' );
  $req->content($request_body);

  my $response = $ua->request($req);

  if ( defined $self->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'} && $self->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'} ) {
    $self->print_anonymized_response($url, $response);
  }
  if ($self->is_active_keep_last_response()) {
    $self->keep_as_last_response($url, $response);
  }

  my $message = "Login $self->{'username'} $response->{'_msg'} ($response->{'_rc'}) at $url";

  my $ref = {};

  eval {
    $ref = XMLin( $response->content );
  };
  if ($@) {
    $self->{'logger'}->error("XMLin error:");
    $self->{'logger'}->error( $@ );
  }
  if (!defined $response->{is_success}) {
    $response->{is_success} = $response->is_success;
  }

  if ($response->{is_success}){
    $session = defined $ref->{'X-API-Session'}{'content'} ? $ref->{'X-API-Session'}{'content'} : 'invalid_session_token';
    $self->{'logger'}->info("". $message);
  }
  else {
    my $err = defined $ref->{'content'}{'HttpErrorResponse:HttpErrorResponse'} ? $ref->{'content'}{'HttpErrorResponse:HttpErrorResponse'} : undef;
    if (defined $err){
      $self->{'logger'}->error("$err->{'HTTPStatus'}{'content'}:$err->{'Message'}{'content'}, $err->{'ReasonCode'}{'content'}");
    }
    else {
      $self->{'logger'}->error("Unknown error in login");
    }
  }

  $self->{'APISession'} = $session ? $session : 'invalid_session_token';

  if (defined $session && $session eq 'invalid_session_token'){
    return 0; #nok
  }
  else {
    return 1; #ok
  }
}

# logout one hmc api session
sub logout {
  my ($self, $session) = @_;

  my $request_timeout = $self->{'OPTIONS'}{'DEFAULT_TIMEOUT'} || $DEFAULT_TIMEOUT;

  my $ua = LWP::UserAgent->new(
    timeout => $request_timeout,
    ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
  );

  my $url = "$self->{'protocol'}://$self->{'host'}:$self->{'port'}/rest/api/web/Logon";

  my $req_del = HTTP::Request->new( "DELETE" => $url );
  $req_del->header( 'X-API-Session' => $session );
  my $response = $ua->request($req_del);

  if (!defined $response->{is_success}) {
    $response->{is_success} = $response->is_success;
  }

  if ($self->is_active_keep_last_response()) {
    $self->keep_as_last_response($url, $response);
  }
  if ( defined $self->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'} && $self->{'OPTIONS'}{'DEBUG_HMC_RESPONSE'} ) {
    $self->print_anonymized_response($url, $response);
  }

  return $response->{'_rc'};
}

sub check_db_token_and_logout_if_necessary {
  my ($self) = @_;

  # If there is a SessionToken in the database
  if (defined $self->{'microservice_data'}){

    # It has been logged out already, ignore
    if ($self->{'microservice_data'}{'SessionToken'} eq "session_logged_out" || $self->{'microservice_data'}{'SessionToken'} eq 'invalid_session_token'){
      $self->{'logger'}->info("SessionToken in DB is \"$self->{'microservice_data'}{'SessionToken'}\", continue and get a new one");
    }
    # It is actually a valid SessionToken (probably remained there when microservice forcibly shutdown), do not use it but logout the session
    elsif ($self->{'microservice_data'}{'SessionToken_created'} && (time - $self->{'microservice_data'}{'SessionToken_created'} > 1800)) {
      my $rc_logout = 0;
      $rc_logout = $self->logout($self->{'microservice_data'}{'SessionToken'});
      #Just check if the previous session stored in DB was logged out properly
      if ($rc_logout == 401){
        $self->{'logger'}->info("Session in DB not valid anymore, continue and get a new one");
      }
      else {
        $self->{'logger'}->info("Found old valid SessionToken in Xormon database. Logged out to prevent stacking sessions");
      }
    }
  }

  return 0;
}

# Response could include request with pwd or session
sub print_anonymized_response {
  my($self, $url_loc, $local_response) = @_;

  $self->{'logger'}->info("DEBUG_HMC_RESPONSE $url_loc\n");
  $self->{'logger'}->info("DEBUG_HMC_RESPONSE active - printing received message\n");

  # Anonymize
  if ( defined $local_response->{_request} ) {
    $local_response->{_request} = {};
  }

  $self->{'logger'}->info(Dumper $local_response);
}

#------------------------------------------------------------------------------------------------
# KEEP LAST RESPONSE
#------------------------------------------------------------------------------------------------
# If Power->KEEP_LAST_RESPONSE == true, then use keep_as_last_response method to save
# detailed HTTP response info for further processing.
# Use method last_response_warning_message to get problem describing message for contest/HS.
#
# Keeping last response allows
# - cleaner error investigation
# - communication of API error messages via connection test and Health Status
#
# State:
# set_on_keep_last_response
# set_off_keep_last_response
# is_active_keep_last_response
# Save, process:
# keep_as_last_response
# get_last_response
# last_response_warning_message
#
# TODO: custom module
#
sub set_on_keep_last_response {
  my($self) = @_;
  $self->{'KEEP_LAST_RESPONSE'} = 1;
}

sub set_off_keep_last_response {
  my($self) = @_;
  $self->{'KEEP_LAST_RESPONSE'} = 0;
}

sub is_active_keep_last_response {
  my($self) = @_;
  if (defined $self->{'KEEP_LAST_RESPONSE'} && $self->{'KEEP_LAST_RESPONSE'}) {
    return 1;
  }
  else {
    return 0;
  }
}

#
# Load HTTP response to LAST_RESPONSE field
#
sub keep_as_last_response {
  my($self, $_url, $data_to_save) = @_;
  $self->flush_last_response();

  #if (!hash_check($data_to_save)) {
  #}

  if ($self->is_active_keep_last_response()) {
    $self->{'LAST_RESPONSE'}->{'URL'}         = $_url;
    $self->{'LAST_RESPONSE'}->{'_content'}    = $data_to_save->{'_content'};
    $self->{'LAST_RESPONSE'}->{'_msg'}        = $data_to_save->{'_msg'};
    $self->{'LAST_RESPONSE'}->{'_rc'}         = $data_to_save->{'_rc'};
    $self->{'LAST_RESPONSE'}->{'is_success'}  = $data_to_save->{'is_success'};
  }
  else {
    $self->{'logger'}->info("Last response not saved, option is not enabled.");
  }

}

sub last_response_warning_message {
  my($self) = @_;

  if (!$self->is_active_keep_last_response()) {
    return '';
  }

  if (!$self->{'LAST_RESPONSE'}->{'URL'}) {
    return '';
  }

  if ((!$self->{'LAST_RESPONSE'}->{'is_success'}) || "$self->{'LAST_RESPONSE'}->{'_rc'}" eq '500' ) {
    # Message includes:
    # - URL
    # - _msg
    # - parse _content
    #
    my $content_message_cut = "";

    # XML response
    if ($self->{'LAST_RESPONSE'}->{'_content'} =~ m/\<Message.*\>(.*)\<\/Message.*/ ){
      $content_message_cut = "Response Content message: \'$1\'";
    }
    else {
      $content_message_cut = "Complete error response can be found in XorMon logs -> IBM Power section";
      $self->{'logger'}->error(Dumper $self->{'LAST_RESPONSE'});
    }

    my $message = "";

    $message .= "URL: $self->{'LAST_RESPONSE'}->{'URL'} \n";
    $message .= "RC: \'$self->{'LAST_RESPONSE'}->{'_rc'}\' \n";
    if ($self->{'LAST_RESPONSE'}->{'_msg'}) {
      $message .= "MSG: \'$self->{'LAST_RESPONSE'}->{'_msg'}\' \n\n";
    }

    # msg is often empty, content->message includes error
    if ($content_message_cut) {
      $message .= "$content_message_cut \n";
    }

    return $message;
  }
  else {
    return '';
  }

}

sub flush_last_response {
  my($self) = @_;

  $self->{'LAST_RESPONSE'} = {};

  $self->{'LAST_RESPONSE'}->{'URL'}         = '';
  $self->{'LAST_RESPONSE'}->{'_content'}    = '';
  $self->{'LAST_RESPONSE'}->{'_msg'}        = '';
  $self->{'LAST_RESPONSE'}->{'_rc'}         = '';
  $self->{'LAST_RESPONSE'}->{'is_success'}  = '';
}

sub get_last_response {
  my($self) = @_;
  if ( defined $self->{'LAST_RESPONSE'} ) {
    return $self->{'LAST_RESPONSE'};
  }
  else {
    my $empty_response = {};

    $empty_response->{'URL'}         = '';
    $empty_response->{'_content'}    = '';
    $empty_response->{'_msg'}        = '';
    $empty_response->{'_rc'}         = '';
    $empty_response->{'is_success'}  = '';

    return $empty_response;
  }
}

#------------------------------------------------------------------------------------------------
# COLLECTION EXCLUSION RULES
#------------------------------------------------------------------------------------------------
# API could return deleted servers with IP as name (issue 1975)
sub should_exclude_by_name_ip_condition {
  my ($self, $_server_name) = @_;

  if ($_server_name =~ m/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/) {
    return 1;
  }
  else {
    return 0;
  }

}

sub exclude_server {
  my ($self, $_server_uuid) = @_;

  if (!defined $self->{'EXCLUDED_SERVERS'}) {
    $self->{'EXCLUDED_SERVERS'} = ();
  }

  $self->{'logger'}->info("Setting server exclude: ${_server_uuid}");
  $self->{'EXCLUDED_SERVERS'}{$_server_uuid} = 1;
}


# Purpose: in case of deleted server could HMC still return deleted server with name formed as IP
# -> check exclusion of server uuid
# server will very likely not include any subsystem data, however keep checks to prevent failed saves
sub is_server_excluded {
  my ($self, $_server_uuid) = @_;

  if (!defined $self->{'EXCLUDED_SERVERS'}) {
    # no exclusion
    return 0;
  }

  if (defined $self->{'EXCLUDED_SERVERS'}{$_server_uuid} && $self->{'EXCLUDED_SERVERS'}{$_server_uuid}) {
    return 1;
  }
  else {
    return 0;
  }

}

#------------------------------------------------------------------------------------------------

# NOTE: Unused code
sub getHmcs {
  my ($self) = @_;

  if (checkInputParams($self)){
    $self->{'logger'}->error("getHmcs Params error $self");
    return [];
  }
  else {
    $self->{'logger'}->debug("getHmcs Params seem ok $self");
  }

  my $url = "/rest/api/uom/ManagementConsole";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $hmcs = $resp->{'entry'}{'content'}{'ManagementConsole:ManagementConsole'} ? $resp->{'entry'}{'content'}{'ManagementConsole:ManagementConsole'} : [];

  if (ref($hmcs) eq 'HASH'){
    $hmcs = [ $hmcs ];
  }

  return $hmcs ? $hmcs : [];
}

# NOTE: Unused code
sub getSSPs {
  my ($self) = @_;

  if (checkInputParams($self)){
    $self->{'logger'}->error("getSSPs Params error $self");
    return [];
  }
  else {
    $self->{'logger'}->debug("getSSPs Params seem ok $self");
  }

  my $url = "/rest/api/pcm/preferences/SSP";
  my $resp = $self->apiRequest('GET', 'application/xml', $url);
  my $out = [];

  return $resp;

  my $servers = $resp->{'entry'}{'content'}{'ManagementConsolePcmPreference:ManagementConsolePcmPreference'}{'ManagedSystemPcmPreference'} ? $resp->{'entry'}{'content'}{'ManagementConsolePcmPreference:ManagementConsolePcmPreference'}{'ManagedSystemPcmPreference'} : [];

  if (ref($servers) eq 'HASH'){
    $servers = [ $servers ];
  }
  if (scalar @{$servers} <= 0){
    $self->{'logger'}->error ("Couldn't get any ManagedSystems from rest/api/pcm/preferences at ".__FILE__.":".__LINE__);
    return [];
  }

  # To eliminate getting any information from powered off managed systems,
  # check its status and if it is not operating, skip it and do not include in the response
  for my $server_element (@{$servers}){
    my $managed_system_link = $server_element->{'AssociatedManagedSystem'}{'href'};
    my $resp = $self->apiRequest('GET', 'application/xml', $managed_system_link);
    my $server_state = $resp->{'content'}{'ManagedSystem:ManagedSystem'}{'State'}{'content'} ? $resp->{'content'}{'ManagedSystem:ManagedSystem'}{'State'}{'content'} : 'unknown';
    push @{$out}, $server_element;
    $self->{'logger'}->info("$server_element->{'SystemName'}{'content'} is in $server_state state");

  }
  return $out ? $out : [];
}

1;
