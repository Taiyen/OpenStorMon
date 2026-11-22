use strict;
use warnings;
use LWP;
use JSON;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use HTTP::Date;
use POSIX qw(strftime ceil);
require "xml.pl";

use Xormon;
use Test;
use Power;
use CMC;

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3106;
my $port = Xormon::checkPrefixPort($DEFAULT_PORT);

my $HMC_SESSION_GLOBAL = "";
my $HMC_SESSION_URL_DELETE = "";
my $HMC_SESSION_STATUS = 0;

my $service = IO::Socket->new(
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

my $hw_type = 'power';

# waiting for a new client connection
while ($client = $service->accept()) {

    my $pid;
    unless (defined( $pid = fork() ) ) {
        Xormon::error("Wait for fork");
        sleep 5;
    }

    if ($pid == 0) {
        # get information about a newly connected client
        my $client_address = $client->peerhost();
        my $client_port = $client->peerport();

        $SIG{INT} = sub {
            print STDERR "SIGINT";
            exit(); # handled via END
        };

        Xormon::log("Connection from $client_address:$client_port");

        # read up to 2048 characters from the connected client
        my $data = "";
        $client->recv($data, 2048);

        my $decoded = decode_json($data);
        my $cfg = $decoded->{'data'};
        $cfg->{'task'} = $decoded->{'task'};
        $cfg->{'jwt'} = $decoded->{'jwt'};
        $cfg->{'client_address'} = $client_address;

        #
        # CMC
        #
        if ( defined $cfg->{type} && $cfg->{type} eq "CMC") {
            if ( CMC::is_cmc_task($decoded->{'task'}) ) {
                my $xormon_cmc = Xormon->new("$client_address", $decoded->{'jwt'}, $hw_type, $cfg->{'hostcfg_id'}, $cfg->{'hostalias'}, $cfg->{debug});

                # replication / proxy agent
                if (defined $decoded->{'destinations'}) {
                    $xormon_cmc->setDestinations($decoded->{'destinations'});
                }

                CMC::cmc_task($client, $xormon_cmc, $cfg);
                exit();
            }
            else {
                Xormon::log("CMC: undefined task: $decoded->{'task'}");
                $client->send("undefined task");
                $client->shutdown(SHUT_WR);
                exit();
            }
        }
        #
        # Stop cmc task for HMC
        if ( $decoded->{'task'} eq "cmc") {
            my $response = "undefined task";
            $client->send($response);
            $client->shutdown(SHUT_WR);
            exit();
        }

        #
        # HMC
        #
        my $power = Power->new($cfg);

        $power->{'logger'}->info("Received task: ".$decoded->{'task'});

        $power->{'microservice_data'} = $power->{'xormon'}->getData();
        $power->{'microservice_data_into_db'} = $power->{'microservice_data'} if (defined $power->{'microservice_data'});

        if ($decoded->{'task'} eq 'perf' || $decoded->{'task'} eq 'conf' || $decoded->{'task'} eq 'hmclogs') {
            $client->send("Task [$decoded->{'task'}] successfuly started");
            $client->shutdown(SHUT_WR);

            $power->{'task'} = $decoded->{'task'};
            $power->{'xormon'}->startJob($decoded->{'task'}, $cfg->{'hostalias'}, $$);

            #
            # CONNECTION
            #
            # sends 0 connection state for all servers related to hostcfg
            my ($combined_connection_state, $connection_message) = $power->hosts_connection_check();
            my $primary_test_res = $power->conntest_primary_hmc();
            my $secondary_test_res = $power->conntest_secondary_hmc();

            if ( (!$combined_connection_state) && ($primary_test_res || $secondary_test_res)) {
                $power->save_hmc_servers_connection_status(2, $cfg->{'hostcfg_id'}, $connection_message);
            }

            if (!($primary_test_res || $secondary_test_res)) {
                $power->{'logger'}->error("No connection to HMC! Ending task.");

                $power->save_hmc_servers_connection_status(0, $cfg->{'hostcfg_id'}, "No HMC connection. End job.");
                $power->save_hmc_is_connected(0, "No HMC connection. End job.");
                $power->save_hmc_servers_data_status(0, $cfg->{'hostcfg_id'}, "");

                $power->{'xormon'}->endJob($decoded->{'task'}, $cfg->{'hostalias'}, "error", $$);
                exit();
            }

            #
            # SESSION
            #
            $power->set_on_keep_last_response();

            if ($power->login_to_hmc()){
                $HMC_SESSION_URL_DELETE = "$power->{'protocol'}://$power->{'host'}:$power->{'port'}/rest/api/web/Logon";
                $HMC_SESSION_GLOBAL = "$power->{'APISession'}";
                $HMC_SESSION_STATUS = 1;

                END {
                    # handle any possibly hanging sessions
                    sub delete_glob_session {
                        print STDERR "Logout hanging HMC session: DELETE $HMC_SESSION_URL_DELETE \n";
                        my $ua = LWP::UserAgent->new(
                            timeout => 30,
                            ssl_opts => { SSL_cipher_list => 'DEFAULT:!DH', verify_hostname => 0, SSL_verify_mode => 0 },
                        );
                        my $req_del = HTTP::Request->new( "DELETE" => $HMC_SESSION_URL_DELETE );
                        $req_del->header( 'X-API-Session' => $HMC_SESSION_GLOBAL );
                        my $response = $ua->request($req_del);
                        #print Dumper $response;
                    }
                    if ($HMC_SESSION_STATUS) {
                        delete_glob_session();
                    }
                }

                $power->save_hmc_is_connected(1);
            }
            else {
                $power->{'logger'}->error("The login was not successful. End job.");

                my $message = "Login to $power->{'host'}:$power->{'port'} was not successful.";
                $power->{'logger'}->error($message);

                my $last_session_response = $power->get_last_response();
                $power->{'logger'}->error(Dumper $last_session_response);

                # HMC response to connection test result
                my $content_cut = "";
                if ($last_session_response->{'_content'} =~ m/\<Message.*\>(.*)\<\/Message.*/ ){
                    $content_cut = "Response Content Message: \'$1\'";
                }
                if (!$content_cut) {
                    # Default
                    $message .= "Wrong username ($power->{'username'}) or password. \nHMC might also be unavailable/restarting.";
                }
                $message .= "\n\n$content_cut";

                $power->save_hmc_servers_connection_status(0, $cfg->{'hostcfg_id'}, "$message");
                $power->save_hmc_is_connected(0, "$message End job.");
                $power->save_hmc_servers_data_status(-1, $cfg->{'hostcfg_id'}, "");

                $power->{'xormon'}->endJob($decoded->{'task'}, $cfg->{'hostalias'}, "error", $$);
                exit();
            }

            $power->set_off_keep_last_response();


            #
            # SESSION - load from or save in DB
            #
            # check if there is a valid session token in database,
            # log out if neccesary and login again
            $power->check_db_token_and_logout_if_necessary();
            $power->{'microservice_data_into_db'}{'SessionToken'} = $power->{'APISession'};
            $power->{'microservice_data_into_db'}{'SessionToken_created'} = time;

            my $resp = $power->{'xormon'}->saveData($power->{'microservice_data_into_db'});
            $power->{'logger'}->info("Save API Session for $power->{'hostcfg_id'}. RC : $resp");

            # session check
            if ( $power->{'APISession'} eq 'invalid_session_token' ) {
                my $message = "Login to $power->{'host'}:$power->{'port'} was not successful. Wrong username ($power->{'username'}) or password. HMC might also be unavailable/restarting.";
                $power->{'logger'}->error($message);

                $power->{'xormon'}->endJob($decoded->{'task'}, $cfg->{'hostalias'}, "error", $$);
                $power->{'logger'}->info("Task [$decoded->{'task'}] for ". $cfg->{'hostalias'}. " is done");
                exit;
            }

            # replication / proxy agent
            if (defined $decoded->{'destinations'}) {
                $power->{'xormon'}->setDestinations($decoded->{'destinations'});
            }

            my $rc = 0;
            if ( $decoded->{'task'} eq 'hmclogs' ) {
                $rc = $power->collect_hw_logs();
            }
            else {
                $rc = api2json($cfg, $power);
            }

            my $status = rc_status($rc);
            if ($rc != 201) {
                $power->{'logger'}->info("Problem with api2json function");
            }

            $power->{'xormon'}->endJob($decoded->{'task'}, $cfg->{'hostalias'}, $status, $$);
        }
        elsif ($decoded->{'task'} eq "test") {
            $power->{'xormon'}->startJob($decoded->{'task'}, $cfg->{'hostalias'}, $$);
            my $rc  = apitest($client, $power);
            my $status = rc_status($rc);
            $power->{'xormon'}->endJob($decoded->{'task'}, $cfg->{'hostalias'}, $status, $$);
        }
        else {
            my $response = "undefined task";
            $client->send($response);
            $client->shutdown(SHUT_WR);
            $power->{'logger'}->info("Task [$decoded->{'task'}] not defined.");
        }


        my $rc_logout = $power->logout($power->{'APISession'});
        $HMC_SESSION_STATUS = 0;

        my $message = "Logout $power->{'username'} ($rc_logout) at $power->{'protocol'}://$power->{'host'}:$power->{'port'}/rest/api/web/Logon";
        if ($rc_logout == 204){
            $power->{'logger'}->info("$message");
            $power->{'microservice_data_into_db'}{'SessionToken'} = "session_logged_out";
        }
        else {
            $power->{'logger'}->error($message);
        }

        $power->save_microservice_data();

        $power->{'logger'}->info("Task [$decoded->{'task'}] is done");
        exit();
    }
    else {
        $client->autoflush(1);
    }
}

sub rc_status {
    my $_rc = shift || "";

    my %rc_status = (
        "201" => "successful",
        "401" => "unauthorized",
        "500" => "error",
    );

    if (defined $rc_status{"$_rc"}) {
        return $rc_status{"$_rc"};
    }
    else {
        return "error"; # NOTE..
    }
}


sub api2json {
    my ($data, $power) = @_;

    # getServers
    # /rest/api/pcm/preferences
    $power->{'logger'}->info("Fetch server from $data->{'host'}");
    my $servers = $power->getServers();

    my $LastFetchTimeServer = $power->{'microservice_data'}->{'LastFetchTimeServer'} || 0;
    my $LastFetchTimeLpar = $power->{'microservice_data'}->{'LastFetchTimeLpar'} || 0;

    my $LastFetch = $LastFetchTimeServer ? $LastFetchTimeServer : ($LastFetchTimeLpar ? $LastFetchTimeLpar : 0);

    if (defined $power->{'OPTIONS'}{'HMC_COLLECTION_OVERLAP'}
        && $power->{'OPTIONS'}{'HMC_COLLECTION_OVERLAP'}
    ) {
        $LastFetch = $LastFetch - 20*60;
    }

    $power->{'logger'}->info("LastFetch : $LastFetch");

    #
    # Architecture: HMC
    # - logs only, no relations
    my $hmc_uuid = $power->collect_hmc_id();
    my $architecture_hmc_rc = $power->{'xormon'}->saveArchitecture(
        [{
            "item_id"       => $hmc_uuid,
            "label"         => $power->{'host'},
            "hw_type"       => 'power',
            "subsystem"     => 'hmc',
            "parents"       => [],
            "hostcfg_id"    => $data->{'hostcfg_id'}
        }]
    );

    #
    # Architecture: servers
    #
    my %server_uuid_label = (); # solution of: VIOS endpoint once returned connecting server name instead of UUID

    my $subsystem = 'server';

    for my $server (@{$servers}){

        my $server_uid = $server->{'Metadata'}{'Atom'}{'AtomID'} ? $server->{'Metadata'}{'Atom'}{'AtomID'} : undef;
        my $server_name = $server->{'SystemName'}{'content'} ? $server->{'SystemName'}{'content'} : undef;

        my $server_serial = $server->{'MachineTypeModelSerialNumber'}{'SerialNumber'}{'content'};
        $power->{'map_server_uuid_serial'}{$server_uid} = $server_serial;

        $server_uuid_label{$server_uid} = $server_name;

        if ($power->should_exclude_by_name_ip_condition($server_name)) {
            $power->exclude_server($server_uid);
            $power->{'logger'}->error("Server Excluded ($server_uid): Skipping save");
            next;
        }
        if ($power->is_server_excluded($server_uid)) {
            $power->{'logger'}->error("WARNING: skipping excluded server $server_name ($server_uid)");
            next;
        }

        $power->{'logger'}->debug("Working (init) for server $server_name ($server_uid)");

        if (!defined $server_uid || !defined $server_name){
            $power->{'logger'}->error("Not defined server_uid for initial architecture, skip");
            next;
        }

        #architecture server
        my %server_arch = (
            "item_id"       => $server_uid,
            "label"         => $server->{'SystemName'}{'content'},
            "hw_type"       => $hw_type,
            "subsystem"     => $subsystem,
            "parents"       => [],
            "hostcfg_id"    => $data->{'hostcfg_id'}
        );
        push(@{$power->{'architecture_server'}}, \%server_arch);
    }

    my $architecture_server_rc = $power->{'xormon'}->saveArchitecture( $power->{'architecture_server'} );
    $architecture_server_rc = defined $architecture_server_rc ? $architecture_server_rc : "unknown" ;
    $power->{'logger'}->info("Save Architecture ($architecture_server_rc) Server");

    #
    # Architecture: LPARs
    #
    my $lpars = $power->getLpars();

    $subsystem = 'vm';
    for (my $i=0; $i<$power->lpar_multiplicator(); $i++){
        for my $lpar (@{$lpars}){

            my $lpar_uid = $lpar->{'PartitionUUID'}{'content'};
            my $lpar_label = $lpar->{'PartitionName'}{'content'} ? $lpar->{'PartitionName'}{'content'} : $lpar_uid;
            my $lpar_id = $lpar->{'PartitionID'}{'content'};

            $power->{'logger'}->debug("Working (init) for lpar $lpar_label ($lpar_uid)");

            if ($i>0){
                $lpar_uid = "$lpar_uid$i";
                $lpar_label = "$lpar_label-copy-$i";
            }

            my $server_href = $lpar->{'AssociatedManagedSystem'}{'href'};
            my @server_href_split = split ('/', $server_href);
            my $server_uid = $server_href_split[-1];

            if ($power->is_server_excluded($server_uid)) {
                $power->{'logger'}->error("Server Excluded ($server_uid): Skipping LPAR $lpar_uid ($lpar_label)");
                next;
            }

            my %lpar_arch = (
                "item_id"       => $lpar_uid,
                "label"         => $lpar_label,
                "hw_type"       => $hw_type,
                "subsystem"     => $subsystem,
                "parents"       => [ $server_uid ],
                "hostcfg_id"    => $data->{'hostcfg_id'},
                "mapping_value" => "$power->{'map_server_uuid_serial'}{$server_uid}_$lpar_id"
            );
            push(@{$power->{'architecture_lpar'}}, \%lpar_arch);

            #
            # LPM
            #
            my $partition_xormon_id = "$server_uid-$lpar_uid";
            my %lpar_migration_arch = (
                "item_id"       => $partition_xormon_id,
                "label"         => $lpar_label,
                "hw_type"       => $hw_type,
                "subsystem"     => "server_vm",
                "parents"       => [ $server_uid, $lpar_uid ],
                "hostcfg_id"    => $data->{'hostcfg_id'}
            );
            #print "Lpar : $lpar_uid label: $lpar_label\n";
            push(@{$power->{'architecture_lpar_migration'}}, \%lpar_migration_arch);
        }
    }

    my $architecture_lpars_rc = $power->{'xormon'}->saveArchitecture( $power->{'architecture_lpar'} );
    $architecture_lpars_rc = defined $architecture_lpars_rc ? $architecture_lpars_rc : "unknown" ;
    $power->{'logger'}->info("Save Architecture ($architecture_lpars_rc) LPAR");

    my $architecture_lpars_m_rc = $power->{'xormon'}->saveArchitecture( $power->{'architecture_lpar_migration'} );
    $architecture_lpars_m_rc = defined $architecture_lpars_m_rc ? $architecture_lpars_m_rc : "unknown" ;
    $power->{'logger'}->info("Save Architecture ($architecture_lpars_m_rc) LPAR - LPM");

    #
    # Architecture: VIOSs
    #
    my $vioses = $power->getVioses();

    for my $vios (@{$vioses}){
        my $vios_uid = $vios->{'PartitionUUID'}{'content'};
        my $vios_label = $vios->{'PartitionName'}{'content'} ? $vios->{'PartitionName'}{'content'} : $vios_uid;
        my $vios_id = $vios->{'PartitionID'}{'content'};

        $power->{'logger'}->debug("Working (init) for vios $vios_label ($vios_uid)");

        my $server_uid = "";
        if ( ! defined $vios->{'AssociatedManagedSystem'}{'href'} ) {
            # This happened at least once, decommisioned server, associated VIOS was still in this response
            $power->{'logger'}->info("VIOS $vios_label ($vios_uid) - No AssociatedManagedSystem UUID found in HMC response.");

            if ( defined $vios->{'SystemName'}{'content'} ) {
                my $associated_server_name = $vios->{'SystemName'}{'content'};
                foreach my $server_uuid_search (keys %server_uuid_label) {

                    if ($associated_server_name eq $server_uuid_label{$server_uuid_search}) {
                        $server_uid = $server_uuid_search;
                        $power->{'logger'}->info("VIOS $vios_label ($vios_uid) - Associated server found from SystemName: $associated_server_name");
                        last;
                    }
                }
            }

            if ( ! $server_uid ) {
                $power->{'logger'}->error("Skipping VIOS $vios_label ($vios_uid) - No AssociatedManagedSystem UUID or Server Name found.");
                next;
            }

        }
        else {
            my $server_href = $vios->{'AssociatedManagedSystem'}{'href'};
            my @server_href_split = split ("/", $server_href);
            $server_uid = $server_href_split[-1];
        }

        if ($power->is_server_excluded($server_uid)) {
            $power->{'logger'}->error("Server Excluded ($server_uid): Skipping VIOS $vios_label ($vios_uid)");
            next;
        }

        #architecture vios
        my %vios_arch = (
            "item_id"       => $vios_uid,
            "label"         => $vios_label,
            "hw_type"       => $hw_type,
            "subsystem"     => $subsystem,
            "parents"       => [ $server_uid ],
            "hostcfg_id"    => $data->{'hostcfg_id'},
            "mapping_value" => "$power->{'map_server_uuid_serial'}{$server_uid}_$vios_id"
        );
        push(@{$power->{'architecture_vios'}}, \%vios_arch);
    }

    my $architecture_vioses_rc = $power->{'xormon'}->saveArchitecture( $power->{'architecture_vios'} );
    $architecture_vioses_rc = defined $architecture_vioses_rc ? $architecture_vioses_rc : "unknown" ;
    $power->{'logger'}->info("Save Architecture ($architecture_vioses_rc) VIOS");

    #
    # PERFORMANCE
    #
    if ($power->{'task'} eq 'perf'){

        my $server_cpu_data = {};
        my %sharedProcessorPools;

        my $hasPerfData = 0;
        for my $server_element (@{$servers}){
            my $server_uid = $server_element->{'Metadata'}{'Atom'}{'AtomID'};
            my $server_name = $server_element->{'SystemName'}{'content'};

            if ($power->is_server_excluded($server_uid)) {
                $power->{'logger'}->error("Server Excluded ($server_uid): Skipping performance");
                next;
            }

            $power->{'logger'}->debug("Working (performance) for server $server_name ($server_uid)");

            if (!defined $server_uid || !defined $server_name){
                $power->{'logger'}->error("Not defined server_uid for performance, skip");
                next;
            }

            #
            # Shared Processor Pools
            #
            # NOTE: Pool ID vs Pool UUID
            # /rest/api/uom/ManagedSystem/$uid/SharedProcessorPool
            #
            my $serverSharedProcessorPool = $power->getServerSharedProcessorPool($server_uid);

            my @pool_configuration_keys = (
                "MaximumProcessingUnits",
                "CurrentReservedProcessingUnits",
            );

            if ( scalar @{ $serverSharedProcessorPool } > 0 ){
                for my $shp (@{ $serverSharedProcessorPool }){
                    my $PoolID = $shp->{'PoolID'}{'content'};
                    my $PoolUID= $shp->{'Metadata'}{'Atom'}{'AtomID'};
                    my $PoolName= $shp->{'PoolName'}{'content'};
                    $power->{'logger'}->debug("Working (performance) for shared pool $PoolName ($PoolID)");
                    $sharedProcessorPools{$server_uid}{'SharedProcessorPool'}{$PoolID}{'uid'} = $PoolUID;
                    $sharedProcessorPools{$server_uid}{'SharedProcessorPool'}{$PoolUID}{'id'} = $PoolID;
                    $sharedProcessorPools{$server_uid}{'SharedProcessorPool'}{$PoolID}{'label'} = $PoolName;
                    $sharedProcessorPools{$server_uid}{'SharedProcessorPool'}{$PoolUID}{'label'} = $PoolName;

                    for my $pool_conf_key (@pool_configuration_keys) {
                        if (defined($shp->{$pool_conf_key})
                            && Power::hash_check($shp->{$pool_conf_key})
                            && defined $shp->{$pool_conf_key}{"content"}
                        ) {
                            $sharedProcessorPools{$server_uid}{'SharedProcessorPool'}{$PoolID}{$pool_conf_key} = $shp->{$pool_conf_key}{"content"};
                            $sharedProcessorPools{$server_uid}{'SharedProcessorPool'}{$PoolUID}{$pool_conf_key} = $shp->{$pool_conf_key}{"content"};
                        }
                    }

                }
            }

            #
            # Processed Metrics
            #
            # /rest/api/pcm/ManagedSystem/$uid/ProcessedMetrics
            #
            my $ProcessedMetrics = $power->getServerProcessed($server_uid, $LastFetch);
            my $EnergyMetrics = $power->getServerProcessed($server_uid, $LastFetch, undef, "Energy");

            my $data_out = {};

            for my $sample_uid (keys %{ $ProcessedMetrics }){
                my $sample = $ProcessedMetrics->{$sample_uid};

                #LogicalPartition Performance Data
                if ($sample->{'category'}{'term'} eq "LogicalPartition") {
                    (my $label, my $uid) = split ("_", $sample->{'title'}{'content'});
                    $power->{'logger'}->info("Fetch Performance data ($server_name LPAR) $uid\_$label");
                    $power->collect_lpar_performance($data_out, $sample, $server_uid, $server_cpu_data);

                    # TODO: get more info, look for more status names
                    $power->{'STATUS'}{'SERVER'}{$server_uid}{'perf-status'} = 'ok';
                    $hasPerfData = 1;
                }
            }

            #
            # SERVER PERFORMANCE
            #
            for my $sample_uid (keys %{ $ProcessedMetrics }){
                my $sample = $ProcessedMetrics->{$sample_uid};

                if ($sample->{'category'}{'term'} eq "ManagedSystem") {
                    my ($label, undef, undef) = split ('\+', $sample->{'title'}{'content'});
                    ($label, my $uid) = split ("_", $label);
                    $power->{'logger'}->info("Fetch Performance data ($server_name Server) $uid\_$label");
                    $power->collect_server_performance($data_out, $sample, $server_uid, \%sharedProcessorPools, $server_cpu_data);

                    # TODO: get more info, look for more status names
                    $power->{'STATUS'}{'SERVER'}{$server_uid}{'perf-status'} = 'ok';
                    $hasPerfData = 1;
                }
            }


            #
            # DEBUG HMC REST API: SAVE LPAR PERFORMANCE SAMPLE
            #
            if (defined $power->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'}
                && $power->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'}
                && $power->{'SYSTEMUTIL_DAY_LPAR_READY'}) {

                my $lpar_name = $power->{'OPTIONS'}{'HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR'};

                my $twenty_min_secs = 20*60;
                my $day_cycle_counter = int((time() % 86400)/$twenty_min_secs);
                my $save_filename = "systemUtilSamples-lpar-$lpar_name-sample-$day_cycle_counter";

                $power->{'logger'}->info("HMC_DEBUG_SYSTEMUTIL_PROC_DAY_LPAR: SAVING RESPONSE: FILE: $save_filename");
                Xormon::keepLastResponse($power->{'SYSTEMUTIL_DAY_LPAR_SAMPLES'}, "power", $power->{hostcfg_id}, $save_filename);
                $power->{'SYSTEMUTIL_DAY_LPAR_SAMPLES'} = ();
            }

            # SERVER ENERGY PERFORMANCE
            for my $sample_uid (keys %{ $EnergyMetrics }){
                my $sample = $EnergyMetrics->{$sample_uid};

                if ($sample->{'category'}{'term'} eq "ManagedSystem") {
                    my ($label, undef, undef) = split ('\+', $sample->{'title'}{'content'});
                    ($label, my $uid) = split ("_", $label);
                    $power->{'logger'}->info("Fetch Energy data ($server_name) $uid\_$label");
                    $power->collect_server_energy_performance($data_out, $sample, $server_uid,);

                    # TODO: get his deeper, add more info
                    $power->{'STATUS'}{'SERVER'}{$server_uid}{'perf-status'} = 'ok';
                    $hasPerfData = 1;

                }
                else {
                    $power->{'logger'}->error("Not implemented Energy data for category $sample->{'category'}{'term'} $server_name");
                }
            }

            #
            # SAVE PERFORMANCE PER SUBSYSTEM
            #
            # NOTE: check currently used method saveJSON2
            #$power->{'xormon'}->saveJSON2($data_out) if scalar keys %{$data_out} > 0;
            for my $subsys (keys %{$data_out->{$hw_type}}) {
                my $data_save = {};
                $data_save->{$hw_type}{$subsys} = $data_out->{$hw_type}{$subsys};
                my $ret_c = "NULL";
                if (scalar keys %{$data_save} > 0) {
                    $ret_c = $power->{'xormon'}->saveJSON2($data_save);
                    $power->{'logger'}->info("Save performance [$server_name] ($ret_c) $subsys");
                }
                else {
                    $power->{'logger'}->info("Save performance [$server_name]: no data: $subsys");
                }
            }
        }

    }

    #
    # CONFIGURATION
    #
    my %conf_out;
    if ($power->{'task'} eq 'conf'){
        $subsystem = 'server';
        for my $server_element (@{$servers}){
            my $server_uid = $server_element->{'Metadata'}{'Atom'}{'AtomID'};
            my $server_name = $server_element->{'SystemName'}{'content'};

            if ($power->is_server_excluded($server_uid)) {
                $power->{'logger'}->error("Server Excluded ($server_uid): Skipping configuration");
                next;
            }

            $power->{'logger'}->debug("Working (configuration) for server $server_name ($server_uid)");

            if (!defined $server_uid || !defined $server_name) {
                $power->{'logger'}->error("Not defined server_uid for configuration, skip");
                next;
            }

            #
            # Shared Processor Pools
            #
            my $serverSharedProcessorPool = $power->getServerSharedProcessorPool($server_uid);
            #$serverSharedProcessorPool;
            if ( scalar @{ $serverSharedProcessorPool } > 0 ){
                for my $shp (@{ $serverSharedProcessorPool }){
                    my $PoolID = $shp->{'PoolID'}{'content'};
                    my $PoolUID= $shp->{'Metadata'}{'Atom'}{'AtomID'};
                    my $PoolName= $shp->{'PoolName'}{'content'};
                    my $shp_detail = $power->getServerSharedProcessorPoolDetail($server_uid, $PoolUID);
                    my $t = [];

                    if (ref($shp_detail->{'AssignedPartitions'}{'link'}) eq 'HASH'){
                        push @{$t}, $shp_detail->{'AssignedPartitions'}{'link'};
                    }
                    elsif (ref($shp_detail->{'AssignedPartitions'}{'link'}) eq 'ARRAY'){
                        $t = $shp_detail->{'AssignedPartitions'}{'link'}; # NOTE: check this
                    }

                    foreach my $link_piece (@{$t}){
                        my $link = $link_piece->{href};
                        my @parts = split ('/', $link);
                        my $lpar_uid = $parts[-1];
                        $conf_out{'vm'}{$lpar_uid}{'SharedPoolLabel'} = $PoolName;
                        $conf_out{'vm'}{$lpar_uid}{'SharedPoolUUID'} = $PoolUID;
                    }

                    my $numOfPartitions = scalar @{$t};
                    $power->{'logger'}->info("Fetch Shared Processor Pool ($server_name) $shp->{'PoolName'}{'content'} ($numOfPartitions LPARs)");

                    # if pool has some available partitions, then it is active
                    if ($numOfPartitions){
                        for my $shp_conf_name (keys %{$shp_detail}){
                            eval {
                                $conf_out{'pool'}{$PoolUID}{$shp_conf_name} = $shp_detail->{$shp_conf_name}{'content'} if (defined $shp_detail->{$shp_conf_name}{'content'});
                            };
                        }
                    }
                }
            }

            # SERVER STATUS to CONFIG
            $conf_out{$subsystem}{$server_uid}{'AggregationEnabled'} = $server_element->{'AggregationEnabled'}{'content'};
            $conf_out{$subsystem}{$server_uid}{'LongTermMonitorEnabled'} = $server_element->{'LongTermMonitorEnabled'}{'content'};
            $conf_out{$subsystem}{$server_uid}{'ShortTermMonitorEnabled'} = $server_element->{'ShortTermMonitorEnabled'}{'content'};
            $conf_out{$subsystem}{$server_uid}{'EnergyMonitorEnabled'} = $server_element->{'EnergyMonitorEnabled'}{'content'};
            $conf_out{$subsystem}{$server_uid}{'EnergyMonitoringCapable'} = $server_element->{'EnergyMonitoringCapable'}{'content'};
            $conf_out{$subsystem}{$server_uid}{'ComputeLTMEnabled'} = $server_element->{'ComputeLTMEnabled'}{'content'};

            # Configuration Metrics Server
            $power->{'logger'}->info("Fetch Configuration data Server ($server_name)");
            my $server = $power->collect_server_configuration($server_uid);
            my $confirurationDetailRc = $power->collect_detail_server_configuration(\%conf_out, $server);

            #
            # HS server
            # TODO: remove this
            my $server_state = defined $server->{'State'}{'content'} ? $server->{'State'}{'content'} : 'unknown';
            my $health_status;

            if ($server_state eq 'operating'){
                $health_status = 'ok'
            }
            else {
                $health_status = 'warning';
            }

            my %server_status = (
                'item_id'   => $server_uid,
                'status'    => $health_status,
                'updated'   => "".localtime()."",
                'data'      => $server_state
            );

            push(@{$power->{'status'}}, \%server_status);
        }

        # save HS
        #print Dumper $power->{'status'};
        my $hs_rc = $power->{'xormon'}->saveStatus($power->{'status'});
        $power->{'logger'}->info("Save Health Status ($hs_rc)");

        $power->{'conf'} = \%conf_out;
    }

    $power->server_hs($servers);

    $power->save_architecture();

    $power->save_configuration();


    return 201;
}

sub apitest {
    my $client = shift;
    my $power  = shift;

    my $test = Test->new($client);

    #
    # TCP test
    # - primary/secondary HMC
    #
    my $connection_primary      = Test::connTest($power->{'host_primary'}, $power->{'port'});
    my $connection_secondary    = 1;

    my $primary_msg = "";
    my $secondary_msg = "";
    if ($power->{'dual_hmc'}) {
        $primary_msg    = "";
        $secondary_msg  = "(secondary HMC)";
    }

    if ($connection_primary) {
        # show address
        $test->addSection("TCP Connection - $power->{'host_primary'}:$power->{'port'} $primary_msg", 1);
    }
    else {
        my $message = "TCP connection to $power->{'host_primary'}:$power->{'port'} has failed! Open it on the firewall.";
        $power->{'logger'}->error($message);
        if ($power->{'dual_hmc'}) {
            $test->addSection("TCP Connection $primary_msg", 0, $message, 1);
        }
        else {
            $test->addSection("TCP Connection $primary_msg", 0, $message);
        }
    }
    # SECONDARY HMC
    if ($power->{'dual_hmc'}) {
        my $connection_secondary    = Test::connTest($power->{'host_secondary'}, $power->{'port'});
        if ($connection_secondary == 1) {
            # show address
            $test->addSection("TCP Connection - $power->{'host_secondary'}:$power->{'port'} $secondary_msg", 1);
        }
        else {
            my $message = "TCP connection to $power->{'host_secondary'}:$power->{'port'} has failed! Open it on the firewall.";
            $power->{'logger'}->error($message);
            if ($connection_primary || $connection_secondary) {
                $test->addSection("TCP Connection $secondary_msg", 0, $message, 1);
            }
            else {
                $test->addSection("TCP Connection $secondary_msg", 0, $message);
            }
        }
    }

    #
    # Authorization test
    #
    # login and get session, also check the default host (if it is really available),
    # if not use backup host
    my $last_response = {};
    $power->set_on_keep_last_response(); # keep on for connection test

    my $session_logon_rc = $power->login_to_hmc();

    if ( $power->{'APISession'} eq 'invalid_session_token') {
        my $message = "Login to $power->{'host'}:$power->{'port'} was not successful.\n\n";
        # Default
        $message .= "Verify username ($power->{'username'}) and password. \nHMC might also be unavailable/restarting.";

        # HMC response to connection test result
        $last_response = $power->get_last_response();
        my $content_cut = "";
        if ($last_response->{'_content'} =~ m/\<Message.*\>(.*)\<\/Message.*/ ){
            $content_cut = "Response Content Message: \'$1\'";
        }
        if ($last_response->{'_content'} =~ m/Console Internal Error/ ){
            $message .= "\nMake sure HMC version is v8 or higher.";
        }
        #else {
        #  $content_cut = "Complete error response can be found in XorMon logs -> IBM Power section";
        #}

        if ($content_cut) {
            $message .= "\n\n$content_cut";
        }

        $power->{'logger'}->error($message);

        $test->addSection("Authorization test" , 0, $message);

        $test->stop();

        $power->save_hmc_servers_connection_status(0, $power->{'hostcfg_id'}, "$message");
        $power->save_hmc_is_connected(0, "$message");
        $power->save_hmc_servers_data_status(-1, $power->{'hostcfg_id'}, "");

        $power->{'logger'}->error("The login was not successful. End job.");
        return "401";
    }
    else {
        $power->save_hmc_is_connected(1);
        $test->addSection("Authorization test", 1);
    }


    #
    # HMC version
    #
    my $console_info = $power->apiRequest('GET', 'application/xml', '/rest/api/uom/ManagementConsole');

    # older HMCs might not have these fields
    eval {
        my %version_info = %{$console_info->{entry}{'content'}{'ManagementConsole:ManagementConsole'}{'VersionInfo'}};
        my $version_string = $console_info->{entry}{'content'}{'ManagementConsole:ManagementConsole'}{'ManagementConsoleCurrentLevel'}{'content'} || "";

        if (!$version_string) {
            $version_string .= "V$version_info{'Version'}{'content'} ";
            $version_string .= "R$version_info{'Release'}{'content'} ";
            $version_string .= "SP$version_info{'ServicePackName'}{'content'}.$version_info{'Minor'}{'content'} ";
        }

        if ($version_string) {
            $test->addSection("HMC version: $version_string" , 1);
        }
        else {
            $power->{'logger'}->error("WARNING: No HMC version found! It could be older HMC.");
        }
    };
    if ($@) {
        $power->{'logger'}->info("WARNING: HMC version info problem: $@");
    }

    #
    # HMC time check
    #
    # using /rest/api/uom/ManagementConsole
    #
    if ( defined $console_info->{entry}{'published'} ) {
        my $hmc_time = int(str2time($console_info->{entry}{'published'}));
        my $now_ts = time;

        my $time_diff_xormon_hmc = $hmc_time - $now_ts;

        if ( abs($time_diff_xormon_hmc) > 3600 ) {
            my $data_message = "The time is different on Xormon server [$now_ts] and HMC [$hmc_time] \n";
            $data_message .= "Difference of $time_diff_xormon_hmc seconds can result in data collection problems \n";
            $data_message .= "Make sure time zone and actual time is correct on the HMC.\n";
            $data_message .= "Note: each time zone change requires HMC reboot.\n";

            $power->{'logger'}->error($data_message);
            $test->addSection("HMC - Time Check" , 0, $data_message, 1);
        }
    }

    #
    # SERVER count check
    #
    my $resp_preferences = $power->apiRequest('GET', 'application/xml', "/rest/api/pcm/preferences");
    if ($power->last_response_warning_message()) {
        $test->addSection("Managed Systems Error" , 0, $power->last_response_warning_message(), 1);
    }

    my $getServers = $power->getServers();

    my $numOfServers = scalar (@{$getServers});

    if ( $numOfServers <= 0){
        my $login_url = $power->{'protocol'}."://".$power->{'host'}.":".$power->{'port'}."/rest/api/web/Logon";
        my $message = "HMC didn't return any ManagedSystems.\nEnter this URL into a browser and login as $power->{'username'}.\n $login_url";
        $test->addSection("Managed Systems", 0, $message, 0);
        $power->{'logger'}->error($message);

        #if ($power->last_response_warning_message()) {
        #    $test->addSection("Managed Systems" , 0, $power->last_response_warning_message());
        #}

        $test->stop();
        return 500;
    }
    else {
        $test->addSection("Managed Systems ($numOfServers)", 1);
    }

    #
    # PROBLEMATIC REST API ENDPOINTS - HMC LEVEL
    #
    #
    # global VIOS: warns in case any single server has VIOS problem -> tested only on servers (no duplicate warnings)
    #
    #$power->apiRequest('GET', 'application/xml', '/rest/api/uom/VirtualIOServer');
    #$last_response = $power->get_last_response();
    #
    #if (!$last_response->{'is_success'} || "$last_response->{'_rc'}" eq '500') {
    #    $power->{'logger'}->error("API TEST: unsuccessful fetch of /rest/api/uom/VirtualIOServer");
    #    $power->{'logger'}->error(Dumper $last_response->{'_msg'});
    #    $test->addSection(
    #        "REST API ERROR: GET /rest/api/uom/VirtualIOServer ", 0,
    #        qq(RC: $last_response->{'_rc'}\nMessage: \'$last_response->{'_msg'} \'\n\nCheck this for resolution: <a href="https://forum.xorux.com/discussion/comment/6485#Comment_6485" target="_blank">https://forum.xorux.com/discussion/comment/6485#Comment_6485</a>), 1
    #    );
    #}

    #
    # SINGLE SERVER TEST
    #
    # REST API preconditions for data collection
    # Server Configuration Check
    # Server status check
    # Firmware version check
    # TODO: PROBLEMATIC HW STATES
    # TODO: PROBLEMATIC REST API ENDPOINTS
    # Time difference check
    # Server Performance Data Check
    #
    for my $managedsystem (@{ $getServers }){

        my $ms_status = 'OK';
        my $server_uid = $managedsystem->{'Metadata'}{'Atom'}{'AtomID'};
        my $server_name = $managedsystem->{'SystemName'}{'content'};

        my $has_vios_issue = 0;
        my $has_conf_problem = 0;

        #
        # REST API preconditions for data collection
        #
        if ($managedsystem->{'LongTermMonitorEnabled'}{'content'} eq 'false'){
            my $message = "$server_name : LongTermMonitor is disabled for $server_name \n";
            $message .= qq(Follow <a href="https://xormon.com/IBM-Power-monitoring-installation.php" target="_blank">this</a> to enable it.);

            $power->{'logger'}->error($message);
            $test->addSection("$server_name Performance: LongTermMonitor" , 0, $message, 1);

        }
        elsif ($managedsystem->{'AggregationEnabled'}{'content'} eq 'false') {
            # Aggregation should be enabled by enabling long term monitor
            my $message =  "$server_name : Aggregation is disabled for $server_name";

            $power->{'logger'}->error($message);
            $test->addSection("$server_name Performance: Aggregation" , 0, $message, 1);

        }

        #
        # Server Configuration Check
        #
        # - /rest/api/uom/ManagedSystem/$server_uid
        my $server_configuration = $power->collect_server_configuration($server_uid);
        my $server_state = $server_configuration->{'State'}{'content'} || 'undefined';


        $last_response = $power->get_last_response();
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
            $power->{'logger'}->error(Dumper  $last_response);
          }
          print Dumper $last_response->{'_content'};

          my $message = "HMC REST API ERROR detail:\n";
          $message .= "GET /rest/api/uom/ManagedSystem/$server_uid \n";
          # several times encountered: rc 500, no message, content includes message
          $message .= qq(RC: $last_response->{'_rc'}\nMessage: \'$last_response->{'_msg'} \'\n$reason_code_msg\n$content_cut \n);
          $power->{'logger'}->error($message);
          $test->addSection("$server_name - Configuration data error" , 0, "$message", 1);
          $has_conf_problem = 1;
        }

        #
        # TODO: PROBLEMATIC HW STATES
        #
        # Send messages about some specific states of HW, e.g. HW state or firmware version that has some knowns bugs

        #
        # TODO: PROBLEMATIC REST API ENDPOINTS
        #

        #
        # VIOS response check
        #
        my $vioses_server = $power->apiRequest('GET', 'application/xml', "/rest/api/uom/ManagedSystem/${server_uid}/VirtualIOServer");
        $last_response = $power->get_last_response();

        $last_response->{'_content'} =~ s/\R//g;

        if ((!$last_response->{'is_success'}) || "$last_response->{'_rc'}" eq '500') {
          my $content_cut = "";
          $has_vios_issue = 1;

          if (defined $vioses_server->{'Message'}{'content'}) {
            $content_cut = $vioses_server->{'Message'}{'content'};
            $content_cut = "Content Message: \'$content_cut \'";
          }
          elsif ($last_response->{'_content'} =~ m/\<Message.*\>(.*)\<\/Message.*/ ){
            $content_cut = "Content Message: \'$1\'";
          }
          else {
            $content_cut = "Complete error response can be found in XorMon logs -> IBM Power section";
            $power->{'logger'}->error(Dumper $vioses_server);
          }
          print Dumper $last_response->{'_content'};

          my $message = "REST API ERROR:\n";
          $message .= "GET /rest/api/uom/ManagedSystem/${server_uid}/VirtualIOServer\n";
          # several times encountered: rc 500, no message, content includes message
          $message .= qq(RC: $last_response->{'_rc'}\nMessage: \'$last_response->{'_msg'} \'\n$content_cut \n);
          my $help_message .= qq(Check this for resolution: https://xormon.com/IBM-Power-Systems-VIO-issue.php\n\n);

          $power->{'logger'}->error($message);
          $test->addSection("$server_name - VIOS error" , 0, "$server_name : $message \n$help_message", 1);
        }

        #
        # Server status check
        # If server is not in operating state, send a message but do not set status to 0, it can happen when some servers are powered off
        if ($server_state ne 'operating'){
            my $message = "$server_name : Server is in $server_state state";
            $power->{'logger'}->error($message);
            $test->addSection("$server_name - Configuration" , 0, "Server is in $server_state state", 1);
            if ($server_state eq 'power off') {
                # additional checks are meaningless for servers turned off
                next;
            }
        }

        #
        # Firmware version check
        # If there is a specific problem with specific firmware, send a short description of the problem and link how to resolve it.
        #
        if ( $server_configuration->{'SystemFirmware'}{'content'} eq "some problematic version of MS firmware" ){
            my $message = '';
            $power->{'logger'}->error("$server_name : Problem with $server_configuration->{'SystemFirmware'}{'content'} is described here: https://www.xormon.com/help/");
            $test->addSection("$server_name Firmware" , 0, "$server_name : Problem with $server_configuration->{'SystemFirmware'}{'content'} is described here: https://www.xormon.com/help/");
        }

        #
        # Time difference check
        #
        my $xormon_time = time;
        my $server_time = int($server_configuration->{'SystemTime'}{'content'} / 1000);
        my $time_diff_xormon_server = $server_time - $xormon_time;

        if ( abs($time_diff_xormon_server) > 3600 ) {
            # Section removed, time difference is quite common and does not cause collection problems, keep only in log
            # SystemTime does not seem to be same as time on server
            my $message = "WARNING: The time is different on Xormon server [$xormon_time] and Managed System [$server_time] \n";
            $message .= "Difference of $time_diff_xormon_server seconds can result in data collection problems";
            $power->{'logger'}->info($message);

            #$power->{'logger'}->error($message );
            #$test->addSection("$server_name - Time Check" , 0, $message, 1);
        }

        #
        # Server Performance Data Check
        #
        #my $processedMetrics = $power->getServerProcessed($server_uid, time-1200);
        my $url = "/rest/api/pcm/ManagedSystem/$server_uid/ProcessedMetrics";
        my $resp = $power->apiRequest('GET', 'application/xml', $url);

        my $processedMetrics = {};
        if (defined $resp->{'entry'}{'id'}){
            # NOTE
            $processedMetrics->{'only_one_uuid'} = $resp->{'entry'};
        }
        else {
            $processedMetrics = $resp->{'entry'};
        }

        $last_response = $power->get_last_response();
        my $ok_processed_metrics = 1;
        my $message_url = "GET /rest/api/pcm/ManagedSystem/$server_uid/ProcessedMetrics\n";

        if (!$last_response->{'is_success'} || "$last_response->{'_rc'}" eq '500') {
            $ok_processed_metrics = 0;
            $power->{'logger'}->error("API TEST: unsuccessful fetch of /rest/api/pcm/ManagedSystem/$server_uid/ProcessedMetrics");
            $power->{'logger'}->error(Dumper $last_response->{'_msg'});
            $test->addSection(
                "$server_name - problem during Processed Metrics fetch", 0,
                qq(${message_url}RC: $last_response->{'_rc'}\nMessage: \'$last_response->{'_msg'} \'\n\nThis problem could lead to performance monitoring problems.), 1
            );
        }
        elsif (scalar keys %{ $processedMetrics } < 1){
            $ok_processed_metrics = 0;
            my $message = "${message_url}Processed Metrics endpoint returned empty response. Performance data are not available.";
            $power->{'logger'}->error($message );
            $test->addSection("$server_name - No Processed Metrics data." , 0, $message, 1);
        }

        # FINAL PART: server OK
        if ($managedsystem->{'AggregationEnabled'}{'content'} ne 'false'
            && $managedsystem->{'LongTermMonitorEnabled'}{'content'} ne 'false'
            && $server_state eq 'operating' && $ok_processed_metrics
            && (!$has_vios_issue)
            && (!$has_conf_problem)
          ){
            $test->addSection("$server_name" , 1);
        }
        elsif ($has_vios_issue || $has_conf_problem) {
            $test->addSection("$server_name" , 0, "", 1);
        }
    }

    $power->set_off_keep_last_response();

    $test->stop();
    return 201;
}

$service->close();
