package Mainframe;

use strict;
use warnings;

use JSON;
use Data::Dumper;
use File::Basename;
use HTTP::Request;

use MainframeData;
use Xormon;

#-----------------------------------------------------------------------------------
#
# TODO: z version for switches
# TODO: mode excluder - supress non-existent LPARs on DPM
# TODO: extra inventory scan
# TODO: change perf data collecting method - try different anticipated frequencies, save/reuse perf session
# TODO: more detail perf split by job: some groups are not suited for 15 seconds
# TODO: NIC: perf counters to gauge
#
#-----------
# Backlog:
#-----------
# TODO: HW messages/logs/events
# TODO: possibility of named metrics/context for better orientation?
#
#-----------------------------------------------------------------------------------
#
#   Session
#       - generate new session
#       - logoff
#
#   Metrics
#       - create metrics context (session connection)
#       - collect context
#       - parse context response data = parse context for metric names + parse response csv
#
#   Configuration
#       - inventory
#       - extract configuration
#       - multiply values
#
#   Status - HW Events/Logs?
#
#   Architecture
#       - created from both conf and perf structures
#
#-----------------------------------------------------------------------------------
#
# Fetch calls:
#   - perf
#   - fetch = configuration
#
# CONFIGURATION:
# - API returns standardized conf structure
#   * subsystem is recognizable through class field included in response
# - with complete conf datastructure is prepared system arch
#
#-----------------------------------------------------------------------------------
# SUBSYSTEMS:
#
#  PRISM:
#   cpc
#   lpar
#   channel
#   processor
#
#  DPM
#   cpc
#   lpar
#   adapter
#   storage_group
#   storage_volume
#   nic
#   processor
#
#-----------------------------------------------------------------------------------
my $HW_TYPE = "mainframe";
my $HOSTCFG_ID = "";
my $IML_MODE = "";

my %SAVE_SUBSYS_METRICS = MainframeData::get_performance_metrics_template();
my %SUBSYSTEM_CONF_MULTIPLIER = MainframeData::get_conf_multipliers();
my %METRIC_GROUP_SECTION = MainframeData::get_group_subsystem_map();

my $DEVELOP_LOAD = 0;

my $RESPONSE_SNAPSHOT = 0;
my $ENDPOINT_SCAN = 0;
# distinctions of similar URL calls
# problem is metrics-context endpoint,
# which returns always same URL on initialization,
# this leads to overwriting of saved response snapshots (order is preserved)
my $EXTRA_CONTEXT_DISTINCTION = "";

# important global for collection switching
# LPAR vs partition
my $CPC_IML_MODES = {};

sub collect_configuration {
    my %params = @_;

    my $xormon  = $params{'xormon'};
    my $cfg     = $params{'cfg'};

    my $host        = $cfg->{'host'};
    my $protocol    = $cfg->{'protocol'};
    my $port        = $cfg->{'port'};

    $HOSTCFG_ID         = $cfg->{'hostcfg_id'};

    $CPC_IML_MODES = {};

    # scan selected API endpoints
    $ENDPOINT_SCAN      = $cfg->{'MAINFRAME_ENDPOINT_SCAN'}     || $RESPONSE_SNAPSHOT   || $ENDPOINT_SCAN || 0;
    # save all API responses
    $RESPONSE_SNAPSHOT  = $cfg->{'MAINFRAME_DEBUG_SNAPSHOT'}    || $ENDPOINT_SCAN       || 0;

    my $hmc_url = "${protocol}://$host:$port";

    my $username    = $cfg->{'username'};
    my $password    = $cfg->{'password'};

    #
    # Version: basic access to HMC
    #
    my %resp_version = general_hash_request(
        "method" => "GET",
        "url" => "$hmc_url/api/version"
    );
    print Dumper \%resp_version;

    my $session = generate_session($protocol, $host, $port, $username, $password);

    #
    # CONFIGURATION
    #
    my $configuration_uuid_kwarg = collect_inventory_configuration($hmc_url, $session);
    my ($perf_data, $cpc_subsys_r) = collect_performance_for_architecture($hmc_url, $session);

    # TODO: add list of saved ids for parent check
    my %architecture = %{create_architecture_from_configuration(
        'hostcfg_id'        => $cfg->{'hostcfg_id'},
        'configuration_ref' => $configuration_uuid_kwarg,
        'additional_subsys' => $cpc_subsys_r,
    )};

    # TODO: add dmp switch
    my @architecture_save_order = (
        "cpc",
        "lpar",
        "channel",
        "adapter",
        "storage_group",
        "storage_volume",
        "nic",
        "processor"
    );

    # SAVE ARCHITECTURE
    for my $section (@architecture_save_order) {
        my @section_arch = @{$architecture{$section}};
        #print Dumper @section_arch;
        my $arch_count = scalar @section_arch;

        print "Save architecture: $section [${arch_count}]\n";
        $xormon->saveArchitecture(\@section_arch);
    }

    #
    # LPAR: additional configuration detail
    #
    my @raw_lpar_conf = ();
    my @raw_partition_conf = ();
    # PRISM
    for my $arch_element (@{$architecture{'lpar'}}) {
        my $lpar_id = $arch_element->{item_id};

        my %resp = general_hash_request(
            "method"    => "GET",
            "url"       => "$hmc_url/api/logical-partitions/$lpar_id",
            "session"   => $session,
        );
        push (@raw_lpar_conf, \%resp);
    }
    # DPM
    for my $arch_element (@{$architecture{'lpar'}}) {
        my $lpar_id = $arch_element->{item_id};

        my %resp = general_hash_request(
            "method"    => "GET",
            "url"       => "$hmc_url/api/partitions/$lpar_id",
            "session"   => $session,
        );
        push (@raw_partition_conf, \%resp);
    }

    my %processed_lpar_configuration = %{process_configuration(\@raw_lpar_conf)};
    my %processed_partition_configuration = %{process_configuration(\@raw_partition_conf)};

    #
    # Save Configuration
    #
    my $conf_count = scalar keys %{$configuration_uuid_kwarg};
    print "Save configuration [$conf_count]\n";

    $xormon->saveConfJSON($configuration_uuid_kwarg);
    $xormon->saveConfJSON(\%processed_lpar_configuration);
    $xormon->saveConfJSON(\%processed_partition_configuration);

    if ($ENDPOINT_SCAN) {
        endpoint_scan($hmc_url, $session);
    }

    logout_session($hmc_url, $session);
    logout_session($hmc_url, $session);

    return 201;
}

sub collect_inventory_configuration {
    my $hmc_url  = shift || "none";
    my $_session = shift || "";

    print "Collecting configuration \n";

    # Inventory has data for all subsystems, it lacks higher detail
    my @resp = general_hash_request(
        "method"    => "POST",
        "url"       => "$hmc_url/api/services/inventory",
        "session"   => $_session,
        "type"      => "ARRAY",
    );

    #print Dumper @resp;

    my %configuration_uuid_kwarg = %{process_configuration(\@resp)};

    return \%configuration_uuid_kwarg;
}


#
# Universal method for Mainframe configuration data
#
# Helpful template:
#
#print "$key: {\n";
#print "  label: \"$key\"\n";
#print "},\n";
#
sub process_configuration {
    my $raw_conf_ref = shift;
    print "Processing configuration \n";

    my %configuration_uuid_kwarg = ();

    # CPC - collected first, data used to switch modes
    for my $conf_element (@{$raw_conf_ref}) {
        my $class = $conf_element->{'class'} || "";

        #my $subsystem = $METRIC_GROUP_SECTION{$class} || next;

        #print "CLASS ----- $class \n\n";
        if ($class eq "cpc") {
            my $object_uri = $conf_element->{'object-uri'} || "";
            my $uuid = basename($object_uri);

            for my $key ( keys %{$conf_element} ) {
                #print("$key ref($conf_element->{$key}) \n", ref($conf_element->{$key}), "\n");
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;

                    #print "$key: {\n";
                    #print "  label: \"$key\"\n";
                    #print "},\n";

                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};

                    # NOTE TODO
                    if (defined $SUBSYSTEM_CONF_MULTIPLIER{"cpc"}{$key}) {
                        $configuration_uuid_kwarg{$uuid}{$key} *= $SUBSYSTEM_CONF_MULTIPLIER{"cpc"}{$key};
                    }
                }
            }

            $configuration_uuid_kwarg{$uuid}{'iml_mode_uc'} = uc($configuration_uuid_kwarg{$uuid}{'iml_mode'});
            $CPC_IML_MODES->{$uuid} = uc($configuration_uuid_kwarg{$uuid}{'iml_mode'});
        }
    }

    for my $conf_element (@{$raw_conf_ref}) {
        my $class = $conf_element->{'class'} || "";

        if ($class eq "logical-partition") {

            my $object_uri = $conf_element->{'object-uri'} || "";
            my $uuid = basename($object_uri);

            # DPM exclusion
            # logical-partition are not real LPARs visible in HMC
            # partition class below is used as LPAR
            if (defined $conf_element->{'parent'} && $conf_element->{'parent'}) {
                #print ($configuration_ref->{$id}->{'parent'}, "\n");
                my $parent_id = basename($conf_element->{'parent'});
                if ($CPC_IML_MODES->{$parent_id} eq "DPM") {
                    print "SKIPPING--- \n";
                    next;
                }
            }
            else {
                print "No parent found - LPAR: $uuid \n";
                next;
            }

            for my $key ( keys %{$conf_element} ) {
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;
                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};
                    if (defined $configuration_uuid_kwarg{$uuid}{$key} && defined $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$key}) {
                        $configuration_uuid_kwarg{$uuid}{$key} *= $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$key};
                    }
                }

                if ($key eq "storage-central-allocation") {
                    for my $storage_elements (@{$conf_element->{"storage-central-allocation"}}){

                        if ($storage_elements->{"storage-element-type"} eq "central") {
                            my %storage_element_collectables = (
                                "maximum"   => "storage_central_allocation_maximum",
                                "initial"   => "storage_central_allocation_initial",
                                "current"   => "storage_central_allocation_current",
                                "origin"    => "storage_central_allocation_origin",
                                "gap"       => "storage_central_allocation_gap",
                            );

                            for my $collectable_name (keys %storage_element_collectables) {
                                $configuration_uuid_kwarg{$uuid}{$storage_element_collectables{$collectable_name}} = $storage_elements->{${collectable_name}};
                                # NOTE TODO
                                if (defined $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$storage_element_collectables{$collectable_name}}) {
                                    $configuration_uuid_kwarg{$uuid}{$storage_element_collectables{$collectable_name}} *= $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$storage_element_collectables{$collectable_name}};
                                }
                            }
                        }
                    }
                }
            }
        }
        elsif ($class eq "partition") {
            my $object_uri = $conf_element->{'object-uri'} || "";
            my $uuid = basename($object_uri);

            for my $key ( keys %{$conf_element} ) {
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;
                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};
                    # NOTE TODO
                    if (defined $configuration_uuid_kwarg{$uuid}{$key} && defined $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$key}) {
                        $configuration_uuid_kwarg{$uuid}{$key} *= $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$key};
                    }
                }

                if ($key eq "storage-central-allocation") {
                    for my $storage_elements (@{$conf_element->{"storage-central-allocation"}}){

                        if ($storage_elements->{"storage-element-type"} eq "central") {
                            my %storage_element_collectables = (
                                "maximum"   => "storage_central_allocation_maximum",
                                "initial"   => "storage_central_allocation_initial",
                                "current"   => "storage_central_allocation_current",
                                "origin"    => "storage_central_allocation_origin",
                                "gap"       => "storage_central_allocation_gap",
                            );

                            for my $collectable_name (keys %storage_element_collectables) {
                                $configuration_uuid_kwarg{$uuid}{$storage_element_collectables{$collectable_name}} = $storage_elements->{${collectable_name}};
                                # NOTE TODO
                                if (defined $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$storage_element_collectables{$collectable_name}}) {
                                    $configuration_uuid_kwarg{$uuid}{$storage_element_collectables{$collectable_name}} *= $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$storage_element_collectables{$collectable_name}};
                                }
                            }
                        }
                    }
                }
                if ($key eq 'storage-group-uris') {
                    if (ref($conf_element->{'storage-group-uris'}) eq "ARRAY") {
                        my @storage_group_uris = @{$conf_element->{'storage-group-uris'}};
                        for my $storage_group_uri (@storage_group_uris) {
                            my $sgrp_id = basename($storage_group_uri);
                            $configuration_uuid_kwarg{$sgrp_id}{'associated_lpar_name'} = $conf_element->{'name'} || "";
                            $configuration_uuid_kwarg{$sgrp_id}{'associated_lpar_id'} = $uuid;
                        }
                    }
                }
            }
        }
        elsif ($class eq "adapter") {
            my $object_uri = $conf_element->{'object-uri'} || "";
            my $uuid = basename($object_uri);

            for my $key ( keys %{$conf_element} ) {
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;
                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};
                    # NOTE TODO
                    if (defined $configuration_uuid_kwarg{$uuid}{$key} && defined $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$key}) {
                        $configuration_uuid_kwarg{$uuid}{$key} *= $SUBSYSTEM_CONF_MULTIPLIER{"lpar"}{$key};
                    }
                }
            }
        }
        elsif ($class eq "storage-group") {
            my $object_uri = $conf_element->{'object-uri'} || "";
            my $uuid = basename($object_uri);


            for my $key ( keys %{$conf_element} ) {
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;
                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};
                }
            }
        }
        elsif ($class eq "storage-volume") {
            my $uuid = $conf_element->{'element-id'} || "";

            for my $key ( keys %{$conf_element} ) {
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;
                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};
                    if (defined $configuration_uuid_kwarg{$uuid}{$key} && defined $SUBSYSTEM_CONF_MULTIPLIER{"storage_volume"}{$key}) {
                        $configuration_uuid_kwarg{$uuid}{$key} *= $SUBSYSTEM_CONF_MULTIPLIER{"storage_volume"}{$key};
                    }
                }
            }
        }
        elsif ($class eq "nic") {
            my $uuid = $conf_element->{'element-id'} || "";

            for my $key ( keys %{$conf_element} ) {
                if (ref($conf_element->{$key}) ne "HASH" &&
                    ref($conf_element->{$key}) ne "ARRAY" &&
                    ref($conf_element->{$key}) ne "JSON::PP::Boolean") {

                    my $conf_key = $key;
                    $key =~ s/\-/\_/g;
                    $configuration_uuid_kwarg{$uuid}{$key} = $conf_element->{$conf_key};
                }
            }
        }

    }
    #exit();
    #print Dumper %configuration_uuid_kwarg;
    return \%configuration_uuid_kwarg;
}

#----------------------------------------------------------
# ARCHITECTURE TREE
#----------------------------------------------------------
#
#    CPC
#   _____
#     |
#     |--- LPAR
#     |    |
#     |     `-- NIC         @DPM
#     |
#     |--- Channel          @PR/SM
#     |
#     |--- Adapter          @DPM
#     |
#     |--- Storage Group    @DPM
#     |    |
#     |     `-- Volume      @DPM
#     |
#      `-- Processor
#
#
sub create_architecture_from_configuration {
    my %Params = @_;
    my $_hostcfg_id         = $Params{"hostcfg_id"} || "";
    my $configuration_ref   = $Params{"configuration_ref"};
    my $perf_sourced_conf_r = $Params{"additional_subsys"};

    print "Creating architecture from configuration \n";

    my %architectures = ();

    if ( ! $_hostcfg_id ) {
        print "No hostcfg_id! No architecture can be created!";
        return \%architectures;
    }

    my @architecture_cpc = ();
    my @architecture_lpar = ();
    my @architecture_channel = ();
    my @architecture_adapter = ();
    my @architecture_storage_group = ();
    my @architecture_storage_volume = ();
    my @architecture_nic = ();
    my @architecture_processor = ();

    #
    # source: performance data
    #
    #   Channel
    #   Processor
    #
    for my $id (keys %{$perf_sourced_conf_r}) {

        for my $channel_uuid (keys %{$perf_sourced_conf_r->{$id}{"channel"}}) {
            my $arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => ["$id"],
                "subsystem"   => "channel",
                "item_id"     => $channel_uuid,
                "label"       => $perf_sourced_conf_r->{$id}{"channel"}{$channel_uuid},
            };
            push(@architecture_channel, $arch);
        }

        for my $proc_uuid (keys %{$perf_sourced_conf_r->{$id}{"processor"}}) {
            my $arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => ["$id"],
                "subsystem"   => "processor",
                "item_id"     => $proc_uuid,
                "label"       => $perf_sourced_conf_r->{$id}{"processor"}{$proc_uuid},
            };
            push(@architecture_processor, $arch);
        }

    }

    #
    # source: inventory data
    #
    #   CPC
    #   LPAR = logical-partition/partition
    #
    #
    for my $id (keys %{$configuration_ref}) {
        my $item_id = $id;
        my $parent_id = "";
        my $name = $configuration_ref->{$id}->{'name'} || "";

        if (!$name) {
            next;
        }

        if ( defined $configuration_ref->{$id}->{'class'}
            && (
                $configuration_ref->{$id}->{'class'} eq "logical-partition"
                ||
                $configuration_ref->{$id}->{'class'} eq "partition"
                )
            ) {

            # LPAR has assigned CPC in data
            if (defined $configuration_ref->{$id}->{'parent'} && $configuration_ref->{$id}->{'parent'}) {
                #print ($configuration_ref->{$id}->{'parent'}, "\n");
                $parent_id = basename($configuration_ref->{$id}->{'parent'});
            }
            else {
                print "No parent found - LPAR: $id \n";
                next;
            }

            my $lpar_arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => ["$parent_id"],
                "subsystem"   => "lpar",
                "item_id"     => $item_id,
                "label"       => $name,
            };
            push(@architecture_lpar, $lpar_arch);
        }

        if (defined $configuration_ref->{$id}->{'class'} && $configuration_ref->{$id}->{'class'} eq "cpc") {
            my $cpc_arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => [],
                "subsystem"   => "cpc",
                "item_id"     => $item_id,
                "label"       => $name,
            };
            push(@architecture_cpc, $cpc_arch);
        }

        if (defined $configuration_ref->{$id}->{'class'} && $configuration_ref->{$id}->{'class'} eq "storage-group") {
            #print Dumper $configuration_ref->{$id};
            if (defined $configuration_ref->{$id}->{'cpc_uri'} && $configuration_ref->{$id}->{'cpc_uri'}) {
                #print ($configuration_ref->{$id}->{'parent'}, "\n");
                $parent_id = basename($configuration_ref->{$id}->{'cpc_uri'});
            }
            else {
                print "No parent found - storage: $id \n";
                next;
            }

            my $storage_group_arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => [$parent_id],
                "subsystem"   => "storage_group",
                "item_id"     => $item_id,
                "label"       => $name,
            };
            push(@architecture_storage_group, $storage_group_arch);
        }

        if (defined $configuration_ref->{$id}->{'class'} && $configuration_ref->{$id}->{'class'} eq "storage-volume") {
            if (defined $configuration_ref->{$id}->{'parent'} && $configuration_ref->{$id}->{'parent'}) {
                $parent_id = basename($configuration_ref->{$id}->{'parent'});
            }
            else {
                print "No parent found - storage volume: $id \n";
                next;
            }

            my $cpc_parent_id = "";
            if (defined $configuration_ref->{$parent_id}->{'cpc_uri'} && $configuration_ref->{$parent_id}->{'cpc_uri'}) {
                $cpc_parent_id = basename($configuration_ref->{$parent_id}->{'cpc_uri'});
            }
            else {
                print "No parent found - storage group: $parent_id - volume: $item_id\n";
                next;
            }

            if (defined $configuration_ref->{$parent_id}->{'associated_lpar_id'}) {
                # associate lpar by group
                $configuration_ref->{$item_id}->{'associated_lpar_id'} = $configuration_ref->{$parent_id}->{'associated_lpar_id'};
                $configuration_ref->{$item_id}->{'associated_lpar_name'} = $configuration_ref->{$parent_id}->{'associated_lpar_name'};
            }

            my $storage_group_arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => [$parent_id, $cpc_parent_id],
                "subsystem"   => "storage_volume",
                "item_id"     => $item_id,
                "label"       => $name,
            };
            push(@architecture_storage_volume, $storage_group_arch);
        }

        if (defined $configuration_ref->{$id}->{'class'} && $configuration_ref->{$id}->{'class'} eq "nic") {
            #print Dumper $configuration_ref->{$id};
            if (defined $configuration_ref->{$id}->{'parent'} && $configuration_ref->{$id}->{'parent'}) {
                #print ($configuration_ref->{$id}->{'parent'}, "\n");
                $parent_id = basename($configuration_ref->{$id}->{'parent'});
            }
            else {
                print "No parent found - nic: $id \n";
                next;
            }
            my $nic_parents = [$parent_id];

            my $cpc_parent_id = "";
            # LPAR has assigned CPC
            if (defined $configuration_ref->{$parent_id}->{'parent'} && $configuration_ref->{$parent_id}->{'parent'}) {
                $cpc_parent_id = basename($configuration_ref->{$parent_id}->{'parent'});
                $nic_parents = [$parent_id, $cpc_parent_id];
            }

            my $nic_arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => $nic_parents,
                "subsystem"   => "nic",
                "item_id"     => $item_id,
                "label"       => $name,
            };
            push(@architecture_nic, $nic_arch);
        }

        if (defined $configuration_ref->{$id}->{'class'} && $configuration_ref->{$id}->{'class'} eq "adapter") {
            # "hipersockets",
            # "osa",
            # "ficon",
            # "roce",
            # "crypto",
            # "accelerator",

            # This is LPAR
            if (defined $configuration_ref->{$id}->{'parent'} && $configuration_ref->{$id}->{'parent'}) {
                $parent_id = basename($configuration_ref->{$id}->{'parent'});
            }
            else {
                print "No parent found - ADAPTER: $id \n";
                next;
            }

            my $cpc_arch = {
                "hw_type"     => $HW_TYPE,
                "hostcfg_id"  => $_hostcfg_id,
                "parents"     => [$parent_id],
                "subsystem"   => "adapter",
                "item_id"     => $item_id,
                "label"       => $name,
            };
            push(@architecture_adapter, $cpc_arch);
        }

    }

    $architectures{'cpc'} = \@architecture_cpc;
    $architectures{'lpar'} = \@architecture_lpar;
    $architectures{'channel'} = \@architecture_channel;
    $architectures{'processor'} = \@architecture_processor;
    $architectures{'adapter'} = \@architecture_adapter;
    $architectures{'storage_group'} = \@architecture_storage_group;
    $architectures{'storage_volume'} = \@architecture_storage_volume;
    $architectures{'nic'} = \@architecture_nic;

    #print Dumper \@architecture_nic;
    #print Dumper %architectures;

    return \%architectures;

}

sub collect_performance_for_architecture {
    # TODO: add DPM for arch (?)
    my $hmc_url = shift;
    my $session = shift;

    my $last_update = int(time);

    my $metrics_context_uri = create_core_metrics_context($hmc_url, $session);
    my $data = collect_metrics_context($hmc_url, $session, $metrics_context_uri);

    my ($total_section_id_time_metric_value_r, $cpc_subsys_r) = parse_raw_performance($data, $last_update);
    my $section_id_time_metric_value_r = filter_performance($total_section_id_time_metric_value_r);

    return $section_id_time_metric_value_r, $cpc_subsys_r;
}



#------------------------------------------------------------------
# PERFORMANCE
#------------------------------------------------------------------
#
# There are 2 main data modes:
#   - PR/SM
#       - core metrics
#       - logical-partitions
#       - channel
#
#   - DPM
#       - core metrics
#       - partitions
#       - adapters
#
sub performance_cycle {
    my %params = @_;
    print "Performance cycle \n";

    my $xormon  = $params{'xormon'};
    my $cfg     = $params{'cfg'};

    my $host        = $cfg->{'host'};
    my $protocol    = $cfg->{'protocol'};
    my $port        = $cfg->{'port'};
    my $username    = $cfg->{'username'};
    my $password    = $cfg->{'password'};
    $HOSTCFG_ID     = $cfg->{'hostcfg_id'};

    my $hmc_url = "${protocol}://$host:$port";

    # NOTE: Make sure this does not take too much time!
    my $session = generate_session($protocol, $host, $port, $username, $password);

    my $metrics_context_uri = create_core_metrics_context($hmc_url, $session);
    print "MC------------------------ $metrics_context_uri \n\n\n";

    my $metrics_context_dpm_uri = create_dpm_metrics_context($hmc_url, $session);

    # NOTE: DEVELOPMENT == REMOVE LATER
    # this has all the data needed for
    if ( $HOSTCFG_ID eq "9f38b530-4360-4ff1-8b27-b6a0b81a4f50") {
        $metrics_context_dpm_uri = "/api/services/metrics/context/dpm-test";
    }


    my $last_update = 0;
    my $RECOMPUTATION_INTERVAL = 15; # internal default for core metrics
    my $perf_sample_counter = 0;

    my %performance_data = ();

    while ( $perf_sample_counter < 4 ) {

        if ( int(time) - $last_update >= $RECOMPUTATION_INTERVAL ) {
            $last_update = int(time);

            #
            # CORE METRICS
            #
            my $data = collect_metrics_context($hmc_url, $session, $metrics_context_uri);

            my ($single_section_id_time_metric_value, $cpc_subsys_r) = parse_raw_performance($data, $last_update);

            my %section_id_time_metric_value = %{filter_performance($single_section_id_time_metric_value)};

            for my $perf_section (keys %section_id_time_metric_value) {
                for my $perf_id (keys %{$section_id_time_metric_value{$perf_section}}) {
                    for my $new_timestamp (keys %{$section_id_time_metric_value{$perf_section}{$perf_id}}) {
                        for my $perf_name (keys %{$section_id_time_metric_value{$perf_section}{$perf_id}{$new_timestamp}}) {
                            $performance_data{$perf_section}{$perf_id}{$new_timestamp}{$perf_name} = $section_id_time_metric_value{$perf_section}{$perf_id}{$new_timestamp}{$perf_name};
                        }
                    }
                }
            }

            # RESET
            %section_id_time_metric_value = ();
            $single_section_id_time_metric_value = {};

            #
            # DPM METRICS
            #
            my $dpm_data = collect_metrics_context($hmc_url, $session, $metrics_context_dpm_uri);
            ($single_section_id_time_metric_value, $cpc_subsys_r) = parse_raw_performance($dpm_data, $last_update);
            %section_id_time_metric_value = %{filter_performance($single_section_id_time_metric_value)};

            for my $perf_section (keys %section_id_time_metric_value) {
                for my $perf_id (keys %{$section_id_time_metric_value{$perf_section}}) {
                    for my $new_timestamp (keys %{$section_id_time_metric_value{$perf_section}{$perf_id}}) {
                        for my $perf_name (keys %{$section_id_time_metric_value{$perf_section}{$perf_id}{$new_timestamp}}) {
                            $performance_data{$perf_section}{$perf_id}{$new_timestamp}{$perf_name} = $section_id_time_metric_value{$perf_section}{$perf_id}{$new_timestamp}{$perf_name};
                        }
                    }
                }
            }

            #print Dumper %section_id_time_metric_value;

            #print Dumper \%performance_data;
            print "Performance sample collected";
            $perf_sample_counter++;
        }
        sleep(1);
    }

    print "Saving Performance \n";
    $xormon->saveJSON2(\%performance_data) if scalar keys %performance_data > 0;
    #print Dumper \%performance_data;
    print "Performance Saved \n";

    print "Performance cycle DONE \n";
    return 201;
}

# These metric groups are associated with core metrics,
# which should be always available.
# Using maximal metrics group (array of all existing) could
# lead to error response on some HMCs/Mainframes.
sub create_core_metrics_context {
    my $hmc_url = shift;
    my $_session = shift;

    print "Creating CORE Metrics Context \n";

    my $json_data = core_metrics_payload();

    my %resp_context = general_hash_request(
        "method"    => "POST",
        "url"       => "$hmc_url/api/services/metrics/context",
        "session"   => $_session,
        "body"      => $json_data,
    );

    #print Dumper \%resp_context;

    my $context_uri = $resp_context{'metrics-context-uri'} || "";

    if ( !$context_uri ) {
        print "Problem during context creation! No URI available! Cannot collect performance.\n";
    }

    return $context_uri;
}

sub create_dpm_metrics_context {
    my $hmc_url = shift;
    my $_session = shift;

    print "Creating DPM Metrics Context \n";

    my $json_data = dpm_metrics_payload();

    my %resp_context = general_hash_request(
        "method"    => "POST",
        "url"       => "$hmc_url/api/services/metrics/context",
        "session"   => $_session,
        "body"      => $json_data,
    );

    #print Dumper \%resp_context;

    my $context_uri = $resp_context{'metrics-context-uri'} || "";

    if ( !$context_uri ) {
        print "Problem during context creation! No URI available! Cannot collect performance.\n";
    }

    return $context_uri;
}

sub core_metrics_payload {
    return '{
        "anticipated-frequency-seconds": 15,
        "metric-groups":
        [
            "logical-partition-usage",
            "cpc-usage-overview",
            "channel-usage",
            "zcpc-processor-usage",
            "zcpc-environmentals-and-power"
        ]
    }';
}

sub dpm_metrics_payload {
    return '{
        "anticipated-frequency-seconds": 15,
        "metric-groups":
        [
            "dpm-system-usage-overview",
            "adapter-usage",
            "partition-usage",
            "partition-attached-network-interface"
        ]
    }';
}

sub collect_metrics_context {
    my $hmc_url = shift;
    my $_session = shift;
    my $_metrics_context_uri = shift;

    my %resp_context = general_hash_request(
        "method"    => "GET",
        "url"       => "${hmc_url}${_metrics_context_uri}",
        "session"   => $_session,
        "type"      => "ALL",
    );

    return %resp_context{'_content'};
}

sub parse_raw_performance {
    #
    # OUT:  6-level HASH: hw_type - section - id - timestamp - metric - value
    #       Ready to save
    #
    # This function should be able to parse properly concatenated perfstrings, problem
    # is with timestamps: time must be correct! => TODO: setting mainframe time for perf
    my $raw_perf = shift;
    my $filename = shift || 0;

    print "Parse RAW perf \n";

    my %metric_prescription = MainframeData::load_persistent_data();
    my %METRIC_GROUP_METRIC_RENAME = MainframeData::get_group_renames();

    my @lines = split(/\n/, "$raw_perf");

    my $parsing_system = 0;
    my $empty_line_in_system = 0;
    my $timestamp = 0;

    my $metric_group = "";
    my $id = "";
    my $save_id = "";

    my %data_out = ();
    my %cpc_subsys = ();

    for my $line (@lines) {
        #print "L: $line\n";
        #print "RUNNING LINE $parsing_system $metric_group $id\n";
        if ( ! $parsing_system ) {
            if ($line) {
                $parsing_system = 1;
            }
        }
        if ($parsing_system) {
            #print ("$line");
            if (! "$line" && "$line" ne "0") {
                #print("EMPTY LINE\n");
                $empty_line_in_system++;
            }
            else {
                if ( ! $metric_group ) {
                    $metric_group = $line;
                    #print"NEW GRP: $metric_group\n";
                    $metric_group =~ s/\"//g;
                    $empty_line_in_system = 0;
                    next;
                }
                elsif ( $empty_line_in_system || ! $id ) {
                    $id = basename($line);
                    $id =~ s/\"//g;
                    $save_id = $id;
                    #print("NEW ID $save_id\n");
                    $timestamp = 0;
                    $empty_line_in_system = 0;
                    next;
                }
                elsif ( !$timestamp ) {
                    $timestamp = $line;
                    $timestamp =~ s/\"//g;
                    #print "TIMESTAMP: $timestamp \n";
                    $timestamp = time();
                    $timestamp = $filename;
                    $empty_line_in_system = 0;
                    next;
                }
                else {
                    #print "ELSE: LINE: $line \n";
                    $empty_line_in_system = 0;
                    my @data_line = split(",", "$line");
                    if ("$line" eq '0') {
                        @data_line = (0);
                    }

                    # name/identifier is in perf line
                    if ( $metric_group eq "channel-usage" ) {
                        my $data_value = $data_line[0]; # name
                        $data_value =~ s/\"//g;
                        $save_id = "$id-$data_value";
                        $cpc_subsys{$id}{"channel"}{$save_id} = $data_value;
                    }
                    if ( $metric_group eq "zcpc-processor-usage" ) {
                        my $data_value = $data_line[0]; # name
                        $data_value =~ s/\"//g;
                        $save_id = "$id-$data_value";
                        $cpc_subsys{$id}{"processor"}{$save_id} = $data_value;
                    }

                    if (defined $metric_prescription{$metric_group}) {
                        my $counter = 0;

                        # PRINT METRIC DEFINITIONS FOR Virtualization.ts
                        #if ( defined $METRIC_GROUP_SECTION{$metric_group}) {
                        #    print "---metric-names-$METRIC_GROUP_SECTION{$metric_group}---\n";
                        #}

                        for my $data_value (@data_line) {
                            if ( $data_value eq -1 ) {
                                $data_value = "";
                            }

                            if (defined $metric_prescription{$metric_group}->[$counter]) {

                                if ( defined $METRIC_GROUP_SECTION{$metric_group} && defined $SAVE_SUBSYS_METRICS{$METRIC_GROUP_SECTION{$metric_group}}) {
                                    # NOTE..
                                    my @timestamps = ($timestamp);
                                    my $metric_name = $metric_prescription{$metric_group}->[$counter];

                                    if (defined $METRIC_GROUP_METRIC_RENAME{$metric_group}{$metric_name}) {
                                        $metric_name = $METRIC_GROUP_METRIC_RENAME{$metric_group}{$metric_name};
                                        print "------------------------------------- $metric_name\n";
                                    }
                                    for my $mock_timestamp (@timestamps) {
                                        $data_out{$HW_TYPE}{$METRIC_GROUP_SECTION{$metric_group}}{$save_id}{$mock_timestamp}{$metric_name} = $data_value;

                                        if ( $metric_group eq "partition-attached-network-interface" ) {
                                            if ($metric_name eq "bytes-per-second-sent" || $metric_name eq "bytes-per-second-received") {
                                                my $limit_to_check = 1000*1000*1000*1000;
                                                if ( int($data_out{$HW_TYPE}{$METRIC_GROUP_SECTION{$metric_group}}{$save_id}{$mock_timestamp}{$metric_name}) >  $limit_to_check ) {
                                                    # undefine large values
                                                    my $debug_file_name = "DEBUG-extreme-partition-attached-network-interface-byte-per-second";
                                                    my $debug_extreme_msg =  "EXTREME VALUE: $metric_name $data_out{$HW_TYPE}{$METRIC_GROUP_SECTION{$metric_group}}{$save_id}{$mock_timestamp}{$metric_name}";
                                                    print STDERR "$debug_extreme_msg \n";
                                                    print STDERR "Saving response to $debug_file_name \n";
                                                    print "$raw_perf\n";
                                                    $data_out{$HW_TYPE}{$METRIC_GROUP_SECTION{$metric_group}}{$save_id}{$mock_timestamp}{$metric_name} = "";
                                                    Xormon::keepLastResponse(
                                                        {"resp"=>$raw_perf, "msg"=> "$debug_extreme_msg", "time"=> time()},
                                                        "mainframe",
                                                        $HOSTCFG_ID,
                                                        $debug_file_name
                                                    );
                                                }
                                            }

                                        }
                                    }

                                    # PRINT METRIC NAMES LIST
                                    #print "\"$metric_prescription{$metric_group}->[$counter]\",";

                                    ## PRINT METRIC DEFINITIONS FOR Virtualization.ts
                                    #my $metric_renamed = $metric_prescription{$metric_group}->[$counter];
                                    ## Xormon metrics cannot include '-' <== TS
                                    #$metric_renamed =~ s/\-/\_/g;
                                    ### METRIC TEMPLATE REVEAL
                                    ##print "$metric_renamed: {\n";
                                    ##print "    metric: '$metric_prescription{$metric_group}->[$counter]',\n";
                                    ##print "    longLabel: '$metric_prescription{$metric_group}->[$counter]',\n";
                                    ##print "    label: '$metric_prescription{$metric_group}->[$counter]'\n";
                                    ##print "},\n";

                                }

                                $counter++;
                            }

                        }
                    }
                    else {
                        print "Metric Group not defined: $metric_group \n";
                    }

                }
                $empty_line_in_system = 0;
            }
            if ($empty_line_in_system >= 2) {
                $empty_line_in_system = 0;
                $parsing_system = 0;
                $timestamp = 0;
                $metric_group = "";
                $id = "";
            }
        }
    }


    #print "OUTPUT: \n";
    #print Dumper %data_out;
    return \%data_out, \%cpc_subsys; # second is for arch
}

# NOTE: rethink this..
sub filter_performance {
    my $raw_perf = shift;
    my %filtered_perf = ();
    print "Performance Filter \n";

    for my $section (keys %SAVE_SUBSYS_METRICS) {

        if ( defined $raw_perf->{$HW_TYPE}{$section} ) {

            for my $id (keys %{$raw_perf->{$HW_TYPE}{$section}} ) {
                for my $timestamp ( keys %{$raw_perf->{$HW_TYPE}{$section}{$id}}) {

                    for my $metric (@{$SAVE_SUBSYS_METRICS{$section}}) {

                        my $metric_name = $metric;
                        $metric_name =~ s/-/_/g;

                        if ( defined $raw_perf->{$HW_TYPE}{$section}{$id}{$timestamp}{$metric} ) {
                            $filtered_perf{$HW_TYPE}{$section}{$id}{$timestamp}{$metric_name} = $raw_perf->{$HW_TYPE}{$section}{$id}{$timestamp}{$metric};
                        }
                        else {
                            $filtered_perf{$HW_TYPE}{$section}{$id}{$timestamp}{$metric_name} = "";
                        }

                    }
                }

            }
        }
    }

    return \%filtered_perf;
}


#-----------------------------------------------------------------------------------
# REQUEST
#-----------------------------------------------------------------------------------
sub general_hash_request {
    my %connection_params = @_;

    my $method          = $connection_params{'method'} || "";
    my $url             = $connection_params{'url'}    || "";
    my $api_session     = $connection_params{'session'}|| "";
    my $body            = $connection_params{'body'}   || ""; # now: encoded JSON only
    my $return_type     = $connection_params{'type'}   || ""; # "" | "ALL" | "ARRAY"

    print("$method $url \n");

    my $user_agent    = LWP::UserAgent->new(
      ssl_opts => {
        SSL_cipher_list => 'DEFAULT:!DH',
        verify_hostname => 0,
        SSL_verify_mode => 0
      }
    );

    my $request = HTTP::Request->new( $method => $url );

    $request->header( 'Accept' => 'application/json' );

    if ( $api_session ) {
        $request->header( "X-API-Session" => $api_session );
    }

    if ( defined $body && $body) {
        $request->content_type('application/json');
        $request->content_length(length($body));
        $request->content($body);
    }

    my $result;
    if ($DEVELOP_LOAD) {
        $result = load_http_response_snapshot($url, "content");
    }
    else {
        $result = $user_agent->request($request);
    }


    if ($RESPONSE_SNAPSHOT) {
        save_http_response($url, $result);
    }

    #print("RC: $result->{_rc}\n");

    #print Dumper $result;

    if ( $return_type eq "ALL" ) {
        return %{$result};
    }

    if ( $return_type eq "ARRAY" ) {
        my @decoded_json;
        eval{
            @decoded_json = @{decode_json($result->{'_content'})};
        };
        if($@){
            my $error_message = "";
            $error_message .= "PROBLEM OCCURED during decode_json HASH with url $url!" ;
            $error_message .= "\n --- RESULT->_content --- \n $result->{'_content'} \n";
            print "$error_message";
            print Dumper $result->{'_headers'};
            #error( "$error_message ");
            return ()
        }
        return @decoded_json;
    }

    my %decoded_json;
    eval{
        %decoded_json = %{decode_json($result->{'_content'})};
    };
    if($@){
        my $error_message = "";
        $error_message .= "PROBLEM OCCURED during decode_json HASH with url $url!" ;
        $error_message .= "\n --- RESULT->_content --- \n $result->{'_content'} \n";
        print "$error_message";
        print Dumper $result->{'_headers'};
        #error( "$error_message ");
        return ()
    }
    return %decoded_json;
}

#-----------------------------------------------------------------------------------
# SESSION
#-----------------------------------------------------------------------------------
sub generate_session {
    my ($protocol, $host, $port, $username, $password) = @_;

    my %auth = (
        "userid"    => "$username",
        "password"  => "$password"
    );

    my $_json      = JSON->new->utf8;
    my $_json_data = $_json->encode(\%auth);

    my %resp_session = general_hash_request(
        "method" => "POST",
        "url" => "${protocol}://$host:$port/api/sessions",
        "body" => $_json_data,
    );

    #print Dumper \%resp_session;
    my $_session = $resp_session{'api-session'} || "";

    return $_session;

}

sub logout_session {
    my $hmc_url     = shift;
    my $_session    = shift;
    print("Logging out \n");

    my %resp_logout = general_hash_request(
        "method"    => "DELETE",
        "url"       => "$hmc_url/api/session/this-session",
        "session"   => $_session,
        "type"      => "ALL"
    );

    #print Dumper \%resp_logout;
    #my $rc = $resp_logout{"_rc"};

    #print "SESSION LOGOUT: RC $rc \n";
}

#-----------------------------------------------------------------------------------
# RESPONSE SNAPSHOT
#-----------------------------------------------------------------------------------
sub save_http_response {
    my ($url_to_save, $data_to_save) = @_;

    print "HMC_RESPONSE_SNAPSHOT: SAVING RESPONSE: URL: $url_to_save\n";

    my $save_filename = match_url_to_file_path($url_to_save);

    eval {
        my %mock_data = (
            '_msg'        => $data_to_save->{'_msg'},
            '_rc'         => $data_to_save->{'_rc'},
            'is_success'  => $data_to_save->is_success,
        );

        eval {
            $mock_data{'_content'} = decode_json($data_to_save->{'_content'});
        };
        if ($@) {
            # prevent crash by perf CSVs
            $mock_data{'_content'} = $data_to_save->{'_content'};
        }

        print "HMC_RESPONSE_SNAPSHOT: SAVING RESPONSE: FILE: $save_filename\n";
        Xormon::keepLastResponse(\%mock_data, "mainframe", $HOSTCFG_ID, $save_filename);
    };
    if ($@) {
        print STDERR "$@";
    }

}

sub load_http_response_snapshot {
    my ($url_to_save, $load_type) = @_;

    my $mock_response = {};

    print "!! DEV ONLY !! HMC_RESPONSE_SNAPSHOT: LOADING RESPONSE: URL: $url_to_save\n";

    my $file_name = match_url_to_file_path($url_to_save); # returns basic filename (e.g. usage_tags.json)
    #my $development_data_dir = "/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/mainframe/responses/hmc-newer.com/raw";
    my $development_data_dir = "/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/mainframe/responses/hmc-older.com";
    if ($HOSTCFG_ID eq "f848efc0-df97-4592-968b-218dc611ca89") {
        $development_data_dir = "/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/mainframe/responses/hmc-older.com";
    }
    elsif ($HOSTCFG_ID eq "9f38b530-4360-4ff1-8b27-b6a0b81a4f50"){
        $load_type = "";
        $development_data_dir = "/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/mainframe/responses/fis-linuxONE";
    }
    else {
        $development_data_dir = "/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/mainframe/responses/hmc-newer.com";
    }

    my $path_to_read = "${development_data_dir}/raw/${file_name}";

    print("$path_to_read\n");
    if ( ! -f $path_to_read ) {
        $path_to_read = "${development_data_dir}/snap/${file_name}.json";
    }
    if ( ! -f $path_to_read ) {
        print("NO SNAPSHOT AVAILABLE: $path_to_read");
        return $mock_response;
    }

    eval{
      $mock_response = file_to_string($path_to_read);
    };
    if($@){
      warn "UNKNOWN file::>$file_name<::elif";
      print "$@";
      $mock_response = {};
    }
    #print Dumper $mock_response;

    my %mr = ();

    if ($load_type eq "content") {
        $mr{_content} = $mock_response;
        $mr{_rc} = 201;
        $mr{_msg} = "OK";
    }
    else {
        $mock_response = decode_json($mock_response);
        if (! ($url_to_save =~ m/context\//)) {
            # this one has string in return, not JSON
            #print Dumper $mock_response;
            print" \n$url_to_save \n\n";
            my $_json      = JSON->new->utf8;
            my $_json_data = $_json->encode($mock_response->{_content});
            $mock_response->{_content} = $_json_data;
        }

        return $mock_response;
    }

    return \%mr;
}

# DEV ONLY
sub file_to_string {
  my $filename = shift;
  my $json;
  print("READING FILE: ${filename} ");
  open(FH, '<', $filename) || print( " Can't open: $filename : $!" . __FILE__ . ":" . __LINE__ ) && return 0;
  while(<FH>){
     $json .= $_;
  }
  close(FH);
  return $json;
}

sub match_url_to_file_path {
    my $url_received  = shift;
    my $response_type = shift || ""; # meant as xml/json

    my $file_name = $url_received;

    $file_name =~ s/.*\/api\///;
    $file_name =~ s/\//-/g;

    $file_name =~ s/202\d\d\d\d\dT\d\d\d\d\d\d[+-]\d\d\d\d/time-format-nosep/g;
    $file_name =~ s/202\d-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d\d\d/time-format-sep/g;

    if ($file_name =~ m/metrics-context/ && $EXTRA_CONTEXT_DISTINCTION) {
        $file_name = "$file_name-$EXTRA_CONTEXT_DISTINCTION";
        $EXTRA_CONTEXT_DISTINCTION = "";
    }

    if ($response_type){
        $file_name = "${response_type}-$file_name";
    }
    else {
        $file_name = "$file_name";
    }

    my $filepath = "$file_name";

    return $filepath;
}

#
# ENDPOINT SCAN
#
# Endpoint availability and data for debug
#
# There should be:
#   - extra configuration endpoints specific to mainframe
#   - TODO: metrics contexts
#       - group is allowed, but fails on some mainframes
#
sub endpoint_scan {
    my $hmc_url     = shift;
    my $_session    = shift;

    print("-----------------------------------\n");
    print("ENDPOINT SCAN \n");
    print("-----------------------------------\n");

    my @available_metric_groups = MainframeData::available_metric_groups();
    for my $metric_group (@available_metric_groups) {

        my $json_data = qq({
            "anticipated-frequency-seconds": 15,
            "metric-groups":
            [
                "$metric_group"
            ]
        });

        my %resp_context = general_hash_request(
            "method"    => "POST",
            "url"       => "$hmc_url/api/services/metrics/context",
            "session"   => $_session,
            "body"      => $json_data,
        );

        #print Dumper \%resp_context;

        my $context_uri = $resp_context{'metrics-context-uri'} || "";

        if ( !$context_uri ) {
            print "Problem during context creation! No URI available! Cannot collect performance.\n";
        }
        else {
            my %resp_context = general_hash_request(
                "method"    => "GET",
                "url"       => "${hmc_url}${context_uri}",
                "session"   => $_session,
                "type"      => "ALL",
            );
        }
    }
    my %cpc_links = general_hash_request(
        "method"    => "GET",
        "url"       => "$hmc_url/api/cpcs",
        "session"   => $_session,
        "type"      => "HASH",
    );

    for my $element (@{$cpc_links{'cpcs'}}) {
        #print Dumper $element;
        my $object_uri = $element->{'object-uri'} || "";
        my $cpc_uuid = basename($object_uri);

        my @api_get_cpc_endpoints = (
            "",
            "/logical-partitions",
            "/adapters",
            "/capacity-records",
            "/group-profiles",
            "/hardware-messages",
            # DPM only
            "/partitions",
            "/capacity-groups",
            "/zbxs",
            "/racks",
        );

        for my $endpoint (@api_get_cpc_endpoints) {
            general_hash_request(
                "method"    => "GET",
                "url"       => "$hmc_url/api/cpcs/${cpc_uuid}$endpoint",
                "session"   => $_session,
                "type"      => "ALL",
            );
        }
        my @api_post_cpc_endpoints = (
            # DPM only
            "/operations/export-port-names-list",
        );

        for my $endpoint (@api_post_cpc_endpoints) {
            general_hash_request(
                "method"    => "POST",
                "url"       => "$hmc_url/api/cpcs/${cpc_uuid}$endpoint",
                "session"   => $_session,
                "type"      => "ALL",
            );
        }

    }

    my @get_endpoints_to_scan = (
        "/api/console",
        "/api/ensembles",
        "/api/workload-resource-groups",
        "/api/cpcs",
        "/api/console/hardware-messages",
        "/api/console/tasks",
        "/api/console/users",
        "/api/zbxs",
        "/api/blades",
        "/api/bladecenters",
        "/api/racks",
        "/api/virtualization-hosts",
        "/api/storage-resources",
        "/api/virtual-networks",
        "/api/console/user-patterns",
        "/api/console/ldap-server-definitions",
        "/api/groups",
        # DPM
        "/api/console/operations/list-permitted-partitions",
        "/api/virtual-switches",
        "/api/storage-sites",
        "/api/storage-fabrics",
        "/api/storage-groups",
        "/api/storage-templates",
        "/api/console/operations/list-unmanaged-cpcs",
    );
    for my $endpoint (@get_endpoints_to_scan) {
        general_hash_request(
            "method"    => "GET",
            "url"       => "$hmc_url$endpoint",
            "session"   => $_session,
            "type"      => "ALL",
        );
    }
    my @post_endpoints_to_scan = (
        "/api/services/inventory",
    );
    for my $endpoint (@post_endpoints_to_scan) {
        general_hash_request(
            "method"    => "POST",
            "url"       => "$hmc_url$endpoint",
            "session"   => $_session,
            "type"      => "ALL",
        );
    }
    # Create perf samples
    my $core_context_uri = create_core_metrics_context($hmc_url, $_session);

    my %resp_context = general_hash_request(
        "method"    => "GET",
        "url"       => "${hmc_url}${core_context_uri}",
        "session"   => $_session,
        "type"      => "ALL",
    );
    # complete perf availability scan
    # TODO: subsystems with available object-uri field to call

}
# Category: "zvm-resources"
#"zvm-virtualization-host"
#"zvm-virtual-server"
# Category: "power-vm-resources"
#"power-vm-virtualization-host"
#"power-vm-virtual-server"
# Category: "x-hyp-resources"
#"x-hyp-virtualization-host"
#"x-hyp-virtual-server"
# Category: "prsm-resources"
#"prsm-virtualization-host"
#"prsm-virtual-server"
# Category: "dpm-resources"
#"adapter"
#"partition"
#"virtual-switch"
#"storage-site"
#"storage-fabric"
#"storage-switch"
#"storage-subsystem"
#"storage-control-unit"
#"storage-group"
#"storage-template"
# Category: "virtual-server-common"
#"power-vm-virtual-server-common"
#"prsm-virtual-server-common"
#"x-hyp-virtual-server-common"
#"zvm-virtual-server-common"
# Category: "zbx-resources"
#"zbx"
#"rack"
#"power-blade"
#"system-x-blade"
#"isaopt-blade"
#"dpxi50z-blade"
#"bladecenter"
# Category: "ensemble-wide-resources"
#"ensemble"
#"workload-resource-group"
#"virtual-network"
#"storage-resource"
# Category: "core-resources"
#"cpc"
#"logical-partition"
# Category: "console-resources"
#"console"
#"custom-group"
#"user"
#"user-role"

1;