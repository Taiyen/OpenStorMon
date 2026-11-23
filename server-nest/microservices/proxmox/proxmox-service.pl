use LWP;
use JSON;
use strict;
use warnings;
use Data::Dumper;
use FindBin;
use lib "$FindBin::Bin/"; # use lib in this folder
use lib "../../../perl-modules";
use Test;
use Proxmox;
use Xormon;
use POSIX;
use Digest::MD5 qw(md5_hex);
use XormonLogger;
use Xormon qw(VrDump);

$SIG{CHLD} = 'IGNORE';

use IO::Socket qw(AF_INET AF_UNIX SOCK_STREAM SHUT_WR);

my $DEFAULT_PORT = 3103;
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

# waiting for a new client connection
my $client;
while ($client = $server->accept()) {

    my $pid;
    unless ( defined( $pid = fork() ) ) {
        Xormon::error("Wait for fork");
        sleep 5;
    }

    if ($pid == 0) {

        # get information about a newly connected client
        my $client_address = $client->peerhost();
        my $client_port = $client->peerport();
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
        $client->recv($data, 2048);

        my $decoded = decode_json($data);
        my $cfg = $decoded->{data};

        Xormon::log("Received task: ".$decoded->{task});
        my $response = '';
        if ($decoded->{task} eq "fetch") {

            $client->send("Task successfuly started");
            $client->shutdown(SHUT_WR);

            my $xormon = Xormon->new("$client_address", $decoded->{jwt}, 'proxmox', $cfg->{hostcfg_id}, $cfg->{hostalias}, $cfg->{debug});

            # target destinations check
            if (defined $decoded->{'destinations'}) {
                $xormon->setDestinations($decoded->{'destinations'});
            }

            process($xormon, $cfg);

        } elsif ($decoded->{task} eq "test") {

            apitest($client, $cfg);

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

sub process {
    my $xormon = shift;
    my $cfg = shift;

    $xormon->startJob('fetch', $cfg->{hostalias}, $$);

    my $perfData = api2json($xormon, $cfg);

    #foreach my $subsystem (keys %{$perfData->{'proxmox'}}) {
    #    foreach my $item (keys %{$perfData->{'proxmox'}{$subsystem}}) {
    #        foreach my $time (keys %{$perfData->{'proxmox'}{$subsystem}{$item}}) {
    #            foreach my $metric (keys %{$perfData->{'proxmox'}{$subsystem}{$item}{$time}}) {
    #                $perfData->{'proxmox'}{$subsystem}{$item}{$time}{$metric} = ceil($perfData->{'proxmox'}{$subsystem}{$item}{$time}{$metric});
    #            }
    #        }
    #    }
    #}

    my $rc = $xormon->saveJSON2($perfData);

    my $status = "successful";
    if ($rc eq "401") {
        $status = "unauthorized";
    } elsif ($rc ne "201") {
        $status = "error";
    }

    $xormon->endJob('fetch', $cfg->{hostalias}, $status, $$);

    Xormon::log("Task [fetch] for ".$cfg->{hostalias}." is done");
}

sub api2json {
    my $xormon = shift;
	my $data = shift;

    trimHosts($data);
    my ($host, $fallback) = pickHost($data);
    if (defined $host) {
        $xormon->isConnected(1);
    } else {
        $xormon->isConnected(0, connFailedMessage($data) . " has failed!");
        $xormon->hasData(-1);
        return ();
    }
    if ($host ne $data->{host}) {
        Xormon::log("[".$data->{hostalias}."] TCP connection to ".$data->{host}.":".$data->{port}." has failed, using backup host $host");
    }

    my $proxmox = Proxmox->new($data->{protocol}, $host, $data->{port}, $fallback);
    my $auth = $proxmox->authCredentials($data->{username}, $data->{password}, $data->{domain}, $data->{hostalias});

    my %perf;
    my @architecture;
    my @status;
    my @metrics;
    my %conf;
    my %tmp;
    my $service_data = $xormon->getData();
    my $last = (defined $service_data->{timestamp}) ? $service_data->{timestamp} : time()-1200;
    # number of executions per hour, we want to read all ip and mac addresses per hour. If the fetch is longer than an hour we use 3, which means each fetch reads a third of the Vms
    my $fetch_vm_address_modulo = $data->{'fetch'} <= 60 ? int(60 / $data->{'fetch'}) : 3;
    my $fetch_vm_addres_this = (defined $service_data->{fetch_vm_addres_next}) ? $service_data->{fetch_vm_addres_next} : 0;
    #cluster
    my $cluster = $proxmox->getClusterName();
    my $cluster_id = md5_hex( $cluster );

    #architecture
    my %cluster_arch = (
        "item_id" => $cluster_id,
        "label" => $cluster,
        "hw_type" => "proxmox",
        "subsystem" => "cluster",
        "parents" => [],
        "hostcfg_id" => $data->{hostcfg_id}
    );
    push(@architecture, \%cluster_arch);

    #storages (for wwn)
    my %node_wwn;
    my $stors = $proxmox->getStorages();
    Xormon::keepLastResponse($stors, 'proxmox', $data->{hostcfg_id}, 'storages') if defined $stors;
    for ( @{ $stors->{data} } ) {
        my $stor = $_;

        if (defined $stor->{vgname} && defined $stor->{base} && defined $stor->{nodes}) {
            my @nodes = split(',', $stor->{nodes});
            my @wwn_split = split('-', $stor->{base});
            my $wwn = $wwn_split[1];
            for (@nodes) {
                my $node = $_;
                if (exists $node_wwn{$node}[0]) {
                    push(@{$node_wwn{$node}}, substr($wwn, 1));
                } else {
                    $node_wwn{$node}[0] = substr($wwn, 1);
                }
            }
        }
    }

    #nodes
    my $nodes = $proxmox->getNodes();
    Xormon::keepLastResponse($nodes, 'proxmox', $data->{hostcfg_id}, 'nodes') if defined $nodes;

    # node returns the current data
    if (defined $nodes) {
        $xormon->hasData(1);
    } else {
        $xormon->hasData(0, "Unable to get nodes data");
    }

    my $nodesC = scalar @{$nodes->{data}};
    Xormon::log("[".$data->{hostalias}."] Found $nodesC nodes");

    my %snapshot_counts;

    for (@{$nodes->{data}}) {
        my $node = $_;

        my $node_id = md5_hex( $cluster."-".$node->{node} );

        Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] start");

        #conf
        $conf{$node_id}{cluster} = $cluster;
        $conf{$node_id}{name} = $node->{node};
        $conf{$node_id}{status} = $node->{status};
        if (defined $node->{uptime}) {
            $conf{$node_id}{uptime} = time()-$node->{uptime};
        }

        $conf{$node_id}{maxcpu}  = $node->{maxcpu};
        $conf{$node_id}{maxmem}  = $node->{maxmem};
        $conf{$node_id}{maxdisk} = $node->{maxdisk};

        #health status
        #my %node_status = (
        #    "item_id" => $node_id,
        #    "status" => "ok"
        #);
        #push(@status, \%node_status);

        #wwn
        my @wwns;
        my %diskTypes;
        my %pathDiskMapping;
        my $disks = $proxmox->getNodeDisks($node->{node});
        Xormon::keepLastResponse($disks, 'proxmox', $data->{hostcfg_id}, 'node_disks_'.$node->{node}) if defined $disks;
        if (defined $disks) {
            for (@{$disks->{data}}) {
                my $disk = $_;
                if ($disk->{serial} ne "unknown" && length($disk->{serial}) > 8) {
                    push(@wwns, uc($disk->{serial}));

                    # colect wwn for disk to storage mapping
                    if (defined $disk->{used}) {
                        $diskTypes{lc($disk->{used})} = 1;
                    }
                    $pathDiskMapping{ $disk->{devpath} } = $disk->{serial};
                }

            }
            if (exists $node_wwn{$node->{node}}[0]) {
                for (@{$node_wwn{$node->{node}}}) {
                    my $wwn = $_;
                    push(@wwns, uc($wwn));
                }
            }
        } else {
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] disks returned an empty response, skipping...");
        }

        #node disk to storage mapping
        my %storageToWww;
        if (exists $diskTypes{'lvm'} || exists $diskTypes{'lvmthin'}) {
            my $lvmDisks = $proxmox->getNodeLVMDisks($node->{node});
            Xormon::keepLastResponse($lvmDisks, 'proxmox', $data->{hostcfg_id}, 'node_lvm_disks_'.$node->{node}) if defined $lvmDisks;
            if (defined $lvmDisks) {
                for (@{$lvmDisks->{data}->{children}}) {
                    my $lvmDisk = $_;
                    my $storageName = $lvmDisk->{name};
                    for (@{$lvmDisk->{children}}) {
                        my $child = $_;
                        if (defined $pathDiskMapping{ $child->{name} }) {
                            my $wwn = $pathDiskMapping{ $child->{name} };
                            if (defined $storageToWww{$storageName}) {
                                push( @{$storageToWww{$storageName}}, uc($wwn) );
                            } else {
                                $storageToWww{$storageName}[0] = uc($wwn);
                            }
                        }
                    }
                }
            } else {
                Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] lvm disks returned an empty response, skipping...");
            }
        }

        #architecture
        my %node_arch = (
            "item_id" => $node_id,
            "label" => $node->{node},
            "hw_type" => "proxmox",
            "subsystem" => "node",
            "parents" => [$cluster_id],
            "hostcfg_id" => $data->{hostcfg_id},
            "wwns" => \@wwns
        );
        push(@architecture, \%node_arch);

        #node status (live) for KSM shared bytes + PVE version stamp
        my $node_status = $proxmox->getNodeStatus($node->{node});
        Xormon::keepLastResponse($node_status, 'proxmox', $data->{hostcfg_id}, 'node_status_'.$node->{node}) if defined $node_status;
        my $ksm_shared;
        if (defined $node_status && defined $node_status->{data}) {
            $ksm_shared = $node_status->{data}{ksm}{shared};
            if (defined $node_status->{data}{pveversion}) {
                $conf{$node_id}{pveversion} = $node_status->{data}{pveversion};
            }
        }

        #perf data
        my $node_metrics = $proxmox->getNodeMetrics($node->{node});
        Xormon::keepLastResponse($node_metrics, 'proxmox', $data->{hostcfg_id}, 'node_metrics_'.$node->{node}) if defined $node_metrics;
        if (defined $node_metrics) {
            for (@{$node_metrics->{data}}) {
                my $node_metric = $_;
                if ($node_metric->{time} < $last || !defined $node_metric->{cpu}) { next }
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{swaptotal} = $node_metric->{swaptotal};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{memused} = $node_metric->{memused};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{iowait} = $node_metric->{iowait}*100; # from 0.00-1 to 0-100 for %
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{swapused} = $node_metric->{swapused};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{swapfree} = $node_metric->{swaptotal}-$node_metric->{swapused};
                #$perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{loadavg} = $node_metric->{loadavg};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{maxcpu} = $node_metric->{maxcpu};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{roottotal} = $node_metric->{roottotal};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{rootused} = $node_metric->{rootused};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{rootfree} = $node_metric->{roottotal}-$node_metric->{rootused};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{cpu_utilization_percent} = $node_metric->{cpu}*100; # from 0.00-1 to 0-100 for %
                #$perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{cpu_utilization_percent_max} = $node_metric->{cpu}*100; # from 0.00-1 to 0-100 for %
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{cpu_utilization_cores} = $node_metric->{cpu}*$node_metric->{maxcpu};
                #$perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{cpu_utilization_cores_max} = $node_metric->{cpu}*$node_metric->{maxcpu};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{memtotal} = $node_metric->{memtotal};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{memfree} = $node_metric->{memtotal} -  $node_metric->{memused};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{netout} = $node_metric->{netout};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{netin} = $node_metric->{netin};

                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{psi_cpu_full} = $node_metric->{pressurecpufull};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{psi_cpu_some} = $node_metric->{pressurecpusome};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{psi_io_full} = $node_metric->{pressureiofull};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{psi_io_some} = $node_metric->{pressureiosome};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{psi_memory_full} = $node_metric->{pressurememoryfull};
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{psi_memory_some} = $node_metric->{pressurememorysome};

                # PVE 9 schema field (undef on older PVE) - ZFS ARC bytes
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{arcsize} = $node_metric->{arcsize};

                # live KSM shared (from /status); same value across all RRD points in this batch
                $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{memshared} = $ksm_shared;

                # NOTE: memavailable from RRD intentionally NOT ingested — on PVE 8.4+/9.x it equals
                # memtotal-memused (our memfree), so it's redundant. Same reasoning excludes
                # /status memory.free (true MemFree): admin-relevant figure is MemAvailable in `memfree`.

                # derived utilization %
                if (defined $node_metric->{memtotal} && $node_metric->{memtotal} > 0 && defined $node_metric->{memused}) {
                    $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{mem_util_host} = $node_metric->{memused} / $node_metric->{memtotal} * 100;
                }
                if (defined $node_metric->{swaptotal} && $node_metric->{swaptotal} > 0 && defined $node_metric->{swapused}) {
                    $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{swap_util} = $node_metric->{swapused} / $node_metric->{swaptotal} * 100;
                }
                if (defined $node_metric->{roottotal} && $node_metric->{roottotal} > 0 && defined $node_metric->{rootused}) {
                    $perf{'proxmox'}{'node'}{$node_id}{$node_metric->{time}}{rootused_percent} = $node_metric->{rootused} / $node_metric->{roottotal} * 100;
                }
            }
        } else {
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] node metrics returned an empty response, skipping...");
        }

        #vm disks
        my @vmDisks;
        # Dedupe key = "storage:volume" — same volume attached to multiple VMs/LXC on
        # the same node (e.g. shared disk via different bus, template/clone, snapshot mount)
        # produces a single disk_arch entry; the additional VM/LXC ids are collected as parents.
        my %diskToParents;

        #vm under node
        my $vms = $proxmox->getNodeVMs($node->{node});
        Xormon::keepLastResponse($vms, 'proxmox', $data->{hostcfg_id}, 'node_vms_'.$node->{node}) if defined $vms;

        if (defined $vms) {
            my $vmsC = scalar @{$vms->{data}};
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] Found $vmsC VMs");

            for (@{$vms->{data}}) {
                my $vm = $_;

                my $vm_id = md5_hex( $cluster."-".$vm->{vmid} );

                #conf
                $conf{$vm_id}{cluster} = $cluster;
                $conf{$vm_id}{name} = $vm->{name};
                $conf{$vm_id}{status} = $vm->{status};
                $conf{$vm_id}{power_state} = $vm->{status} eq 'stopped' ? 'off' : 'on';
                $conf{$vm_id}{uptime} = time()-$vm->{uptime};

                $conf{$vm_id}{maxmem}  = $vm->{maxmem};
                $conf{$vm_id}{maxdisk} = $vm->{maxdisk};
                $conf{$vm_id}{cpus}    = $vm->{cpus};
                if(($vm->{vmid} % $fetch_vm_address_modulo) == $fetch_vm_addres_this){
                    my $vm_address = $proxmox->getVMAdressIpMac($node->{node}, $vm->{vmid});
                    Xormon::keepLastResponse($vm_address, 'proxmox', $data->{hostcfg_id}, 'vm_address') if defined $vm_address;
                    my $vm_osinfo  = $proxmox->getVMOSinfo($node->{node}, $vm->{vmid});
                    Xormon::keepLastResponse($vm_osinfo, 'proxmox', $data->{hostcfg_id}, 'vm_osinfo') if defined $vm_osinfo;
                    my (@mac_address, @ip_address);

                    if( defined( $vm_address->{'data'}{'result'}) and ref( $vm_address->{'data'}{'result'} ) eq 'ARRAY' ) {
                        foreach my $interface (@{$vm_address->{'data'}{'result'}}) {
                            next if $interface->{'hardware-address'} eq '00:00:00:00:00:00';
                            push @mac_address, $interface->{'hardware-address'};
                            push @ip_address, map {$_->{'ip-address'}} grep {$_->{'ip-address-type'} eq 'ipv4'} @{$interface->{'ip-addresses'}};
                        }
                        $conf{$vm_id}{'mac_address'} = join(", ", @mac_address) if (@mac_address);
                        $conf{$vm_id}{'ip_address'} = join(", ", @ip_address) if (@ip_address);
                    }

                    my $os_name = $vm_osinfo->{'data'}{'result'}{'pretty-name'} // $vm_osinfo->{'data'}{'result'}{'name'};
                    $conf{$vm_id}{'os'} = $os_name if( defined $os_name );

                }

                # vm config call for uuid
                my $vm_config = $proxmox->getVMConfig($node->{node}, $vm->{vmid});
                Xormon::keepLastResponse($vm_config, 'proxmox', $data->{hostcfg_id}, 'vm_config') if defined $vm_config;
                if (defined $vm_config->{data}{smbios1}) {
                    $conf{$vm_id}{uuid} = $vm_config->{data}{smbios1};
                    $conf{$vm_id}{uuid} =~ s/uuid=//;
                }

                # get vm disks — dedupe by storage:volume across all VMs/LXC on this node;
                # multiple references (shared disk, snapshot, clone) all become parents of one disk arch entry.
                foreach my $key (sort keys %{$vm_config->{data}}) {
                    if ($key =~ /^(scsi|virtio|ide|sata|mp)\d+$|^rootfs$/) {
                        my $val = $vm_config->{data}{$key};
                        next unless defined $val;

                        # ignore none disks
                        next if $val =~ /^none\b/;

                        my ($volpart) = split /,/, $val, 2;
                        my ($storage, $volume) = split /:/, $volpart, 2;
                        next unless defined $storage && defined $volume;

                        my $diskKey = $storage . ":" . $volume;
                        if (exists $diskToParents{$diskKey}) {
                            push @{$diskToParents{$diskKey}}, $vm_id;
                            next;
                        }
                        $diskToParents{$diskKey} = [$vm_id];

                        push @vmDisks, {
                            key     => $key,
                            storage => $storage,
                            volume  => $volume,
                            raw     => $val,
                        };
                    }
                }

                # vm snapshots
                my $vm_snapshots = $proxmox->getVMSnapshots($node->{node}, $vm->{vmid});
                my $vm_snapshot_count = 0;
                if (defined $vm_snapshots && defined $vm_snapshots->{data}) {
                    my %snap_hash;
                    for my $snap (@{$vm_snapshots->{data}}) {
                        next if $snap->{name} eq 'current';
                        $vm_snapshot_count++;
                        $snap_hash{$snap->{name}} = {
                            'name'        => $snap->{name},
                            'description' => $snap->{description} // '',
                            'snaptime'    => $snap->{snaptime} // 0,
                            'vmstate'     => $snap->{vmstate} // 0,
                            'parent'      => $snap->{parent} // '',
                        };
                    }
                    if (%snap_hash) {
                        $conf{$vm_id}{snapshot_list} = JSON->new->utf8(0)->encode(\%snap_hash);
                    } else {
                        $conf{$vm_id}{snapshot_list} = "{}";
                    }
                } else {
                    $conf{$vm_id}{snapshot_list} = "{}";
                }
                $snapshot_counts{'vm'}{$vm->{vmid}} = $vm_snapshot_count;

                #health status
                #my %vm_status = (
                #    "item_id" => $vm_id,
                #    "status" => "warning"
                #);
                #push(@status, \%vm_status);

                #architecture
                my %vm_arch = (
                    "item_id" => $vm_id,
                    "label" => $vm->{name},
                    "hw_type" => "proxmox",
                    "subsystem" => "vm",
                    "parents" => [$node_id, $cluster_id],
                    "hostcfg_id" => $data->{hostcfg_id},
                );

                if (defined $conf{$vm_id}{uuid}) {
                    # for agent mapping
                    $vm_arch{"mapping_value"} = $conf{$vm_id}{uuid};
                }

                push(@architecture, \%vm_arch);

                # vm host arch
                my $node_vm_id = genNodeVmId($node_id, $vm_id);
                my %node_vm_arch = (
                    "item_id" => $node_vm_id,
                    "label" => $vm->{name},
                    "hw_type" => "proxmox",
                    "subsystem" => "node_vm",
                    "parents" => [$node_id, $vm_id],
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                push(@architecture, \%node_vm_arch);

                #perf data
                my $vm_metrics = $proxmox->getVMMetrics($node->{node}, $vm->{vmid});
                Xormon::keepLastResponse($vm_metrics, 'proxmox', $data->{hostcfg_id}, 'vm_metrics') if defined $vm_metrics;
                for (@{$vm_metrics->{data}}) {
                    my $vm_metric = $_;

                    if ($vm_metric->{time} < $last || !defined $vm_metric->{cpu} ) { next; }

                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{maxmem} = $vm_metric->{maxmem};
                    #$perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{disk} = $vm_metric->{disk};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{diskread} = $vm_metric->{diskread};
                    # $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{maxdisk} = $vm_metric->{maxdisk};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{diskwrite} = $vm_metric->{diskwrite};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{netin} = $vm_metric->{netin};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{memfree} = $vm_metric->{maxmem}-$vm_metric->{mem};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{mem} = $vm_metric->{mem};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{maxcpu} = $vm_metric->{maxcpu};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{cpu_utilization_percent} = $vm_metric->{cpu}*100; # from 0.00-1 to 0-100 for %
                    #$perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{cpu_utilization_percent_max} = $vm_metric->{cpu}*100; # from 0.00-1 to 0-100 for %
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{cpu_utilization_cores} = $vm_metric->{maxcpu} * $vm_metric->{cpu};
                    #$perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{cpu_utilization_cores_max} = $vm_metric->{maxcpu} * $vm_metric->{cpu};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{netout} = $vm_metric->{netout};

                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{psi_cpu_full} = $vm_metric->{pressurecpufull};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{psi_cpu_some} = $vm_metric->{pressurecpusome};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{psi_io_full} = $vm_metric->{pressureiofull};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{psi_io_some} = $vm_metric->{pressureiosome};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{psi_memory_full} = $vm_metric->{pressurememoryfull};
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{psi_memory_some} = $vm_metric->{pressurememorysome};

                    # PVE 9: host-side cgroup memory consumption (detects balloon misreporting)
                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{memhost} = $vm_metric->{memhost};

                    # derived utilization %
                    if (defined $vm_metric->{maxmem} && $vm_metric->{maxmem} > 0 && defined $vm_metric->{mem}) {
                        $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{mem_util_host} = $vm_metric->{mem} / $vm_metric->{maxmem} * 100;
                    }

                    $perf{'proxmox'}{'vm'}{$vm_id}{$vm_metric->{time}}{snapshot_count} = $vm_snapshot_count;

                    # node vm perf data
                    $perf{'proxmox'}{'node_vm'}{$node_vm_id}{$vm_metric->{time}}{cpu_utilization_percent} = $vm_metric->{cpu}*100; # from 0.00-1 to 0-100 for %
                    $perf{'proxmox'}{'node_vm'}{$node_vm_id}{$vm_metric->{time}}{cpu_utilization_cores} = $vm_metric->{maxcpu} * $vm_metric->{cpu};



                }
            }
        } else {
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] vms returned an empty response, skipping...");
        }

        #lxc under node
        my $lxcs = $proxmox->getNodeLXCs($node->{node});
        Xormon::keepLastResponse($lxcs, 'proxmox', $data->{hostcfg_id}, 'node_lxcs_'.$node->{node}) if defined $lxcs;

        if (defined $lxcs) {
            my $lxcsC = scalar @{$lxcs->{data}};
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] Found $lxcsC LXCs");

            for (@{$lxcs->{data}}) {
                my $lxc = $_;

                my $lxc_id = md5_hex( $cluster."-".$lxc->{vmid} );

                #conf
                $conf{$lxc_id}{cluster} = $cluster;
                $conf{$lxc_id}{name} = $lxc->{name};
                $conf{$lxc_id}{status} = $lxc->{status};
                $conf{$lxc_id}{power_state} = $lxc->{status} eq 'stopped' ? 'off' : 'on';
                $conf{$lxc_id}{uptime} = time()-$lxc->{uptime};

                #health status
                #my %lxc_status = (
                #    "item_id" => $lxc_id,
                #    "status" => "ok"
                #);
                #push(@status, \%lxc_status);

                #architecture
                my %lxc_arch = (
                    "item_id" => $lxc_id,
                    "label" => $lxc->{name},
                    "hw_type" => "proxmox",
                    "subsystem" => "lxc",
                    "parents" => [$node_id, $cluster_id],
                    "hostcfg_id" => $data->{hostcfg_id}
                );
                push(@architecture, \%lxc_arch);

                # lxc snapshots
                my $lxc_snapshots = $proxmox->getLXCSnapshots($node->{node}, $lxc->{vmid});
                my $lxc_snapshot_count = 0;
                if (defined $lxc_snapshots && defined $lxc_snapshots->{data}) {
                    my %snap_hash;
                    for my $snap (@{$lxc_snapshots->{data}}) {
                        next if $snap->{name} eq 'current';
                        $lxc_snapshot_count++;
                        $snap_hash{$snap->{name}} = {
                            'name'        => $snap->{name},
                            'description' => $snap->{description} // '',
                            'snaptime'    => $snap->{snaptime} // 0,
                            'vmstate'     => $snap->{vmstate} // 0,
                            'parent'      => $snap->{parent} // '',
                        };
                    }
                    if (%snap_hash) {
                        $conf{$lxc_id}{snapshot_list} = JSON->new->utf8(0)->encode(\%snap_hash);
                    } else {
                        $conf{$lxc_id}{snapshot_list} = "{}";
                    }
                } else {
                    $conf{$lxc_id}{snapshot_list} = "{}";
                }
                $snapshot_counts{'lxc'}{$lxc->{vmid}} = $lxc_snapshot_count;

                #perf data
                my $lxc_metrics = $proxmox->getLXCMetrics($node->{node}, $lxc->{vmid});
                Xormon::keepLastResponse($lxc_metrics, 'proxmox', $data->{hostcfg_id}, 'lxc_metrics') if defined $lxc_metrics;
                for (@{$lxc_metrics->{data}}) {
                    my $lxc_metric = $_;

                    if ($lxc_metric->{time} < $last || !defined $lxc_metric->{cpu}) { next; }

                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{maxmem} = $lxc_metric->{maxmem};
                    #$perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{disk} = $lxc_metric->{disk};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{diskread} = $lxc_metric->{diskread};
                    # maxdisk removed — no column in metrics_proxmox_lxc schema (matches VM handling)
                    # $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{maxdisk} = $lxc_metric->{maxdisk};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{diskwrite} = $lxc_metric->{diskwrite};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{netin} = $lxc_metric->{netin};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{mem} = $lxc_metric->{mem};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{memfree} = $lxc_metric->{maxmem} - $lxc_metric->{mem};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{maxcpu} = $lxc_metric->{maxcpu};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{cpu} = $lxc_metric->{cpu}*100; # from 0.00-1 to 0-100 for %
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{cpucores} = $lxc_metric->{maxcpu} * $lxc_metric->{cpu};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{netout} = $lxc_metric->{netout};

                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{psi_cpu_full} = $lxc_metric->{pressurecpufull};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{psi_cpu_some} = $lxc_metric->{pressurecpusome};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{psi_io_full} = $lxc_metric->{pressureiofull};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{psi_io_some} = $lxc_metric->{pressureiosome};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{psi_memory_full} = $lxc_metric->{pressurememoryfull};
                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{psi_memory_some} = $lxc_metric->{pressurememorysome};

                    # NOTE: PVE LXC RRD does not return memhost field — LXC 'mem' already reflects
                    # the host cgroup view (memory.current - memory.stat.file). memhost only exists
                    # for QEMU VMs where balloon-reported mem can differ from host's view.

                    # derived utilization %
                    if (defined $lxc_metric->{maxmem} && $lxc_metric->{maxmem} > 0 && defined $lxc_metric->{mem}) {
                        $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{mem_util_host} = $lxc_metric->{mem} / $lxc_metric->{maxmem} * 100;
                    }

                    $perf{'proxmox'}{'lxc'}{$lxc_id}{$lxc_metric->{time}}{snapshot_count} = $lxc_snapshot_count;

                }

                # lxc config
                my $lxc_config = $proxmox->getLXCConfig($node->{node}, $lxc->{vmid});
                Xormon::keepLastResponse($lxc_config, 'proxmox', $data->{hostcfg_id}, 'lxc_config') if defined $lxc_config;

                # get lxc disks — same dedupe scheme as VM block above
                foreach my $key (sort keys %{$lxc_config->{data}}) {
                    if ($key =~ /^(scsi|virtio|ide|sata|mp)\d+$|^rootfs$/) {
                        my $val = $lxc_config->{data}{$key};
                        next unless defined $val;

                        # ignore none disks
                        next if $val =~ /^none\b/;

                        my ($volpart) = split /,/, $val, 2;
                        my ($storage, $volume) = split /:/, $volpart, 2;
                        next unless defined $storage && defined $volume;

                        my $diskKey = $storage . ":" . $volume;
                        if (exists $diskToParents{$diskKey}) {
                            push @{$diskToParents{$diskKey}}, $lxc_id;
                            next;
                        }
                        $diskToParents{$diskKey} = [$lxc_id];

                        push @vmDisks, {
                            key     => $key,
                            storage => $storage,
                            volume  => $volume,
                            raw     => $val,
                        };
                    }
                }
            }
        } else {
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] lxc returned an empty response, skipping...");
        }

        #storage under node
        my %storageMapping;
        my $storages = $proxmox->getNodeStorages($node->{node});
        Xormon::keepLastResponse($storages, 'proxmox', $data->{hostcfg_id}, 'node_storages_'.$node->{node}) if defined $storages;

        if (defined $storages) {
            my $storagesC = scalar @{$storages->{data}};
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] Found $storagesC storages");

            for (@{$storages->{data}}) {
                my $storage = $_;

                my $storage_id = md5_hex( $cluster."-".$node->{node}."-".$storage->{storage} );
                $storageMapping{$storage->{storage}} = $storage_id;

                #conf
                $conf{$storage_id}{cluster} = $cluster;
                $conf{$storage_id}{name} = $storage->{storage}." (".$node->{node}.")";
                $conf{$storage_id}{active} = $storage->{active};
                $conf{$storage_id}{shared} = $storage->{shared};
                $conf{$storage_id}{type} = $storage->{type};
                $conf{$storage_id}{enabled} = $storage->{enabled};

                #architecture
                my %storage_arch = (
                    "item_id" => $storage_id,
                    "label" => $storage->{storage} . " (" . $node->{node} . ")",
                    "hw_type" => "proxmox",
                    "subsystem" => "storage",
                    "parents" => [$node_id, $cluster_id],
                    "hostcfg_id" => $data->{hostcfg_id}
                );

                if (defined $storageToWww{$storage->{storage}}) {
                    $storage_arch{wwns} = $storageToWww{$storage->{storage}};
                }

                push(@architecture, \%storage_arch);

                #perf data
                my $storage_metrics = $proxmox->getStorageMetrics($node->{node}, $storage->{storage});
                Xormon::keepLastResponse($storage_metrics, 'proxmox', $data->{hostcfg_id}, 'storage_metrics') if defined $storage_metrics;
                for (@{$storage_metrics->{data}}) {
                    my $storage_metric = $_;

                    if ($storage_metric->{time} < $last || !defined $storage_metric->{used}) { next }

                    $perf{'proxmox'}{'storage'}{$storage_id}{$storage_metric->{time}}{used} = $storage_metric->{used};
                    $perf{'proxmox'}{'storage'}{$storage_id}{$storage_metric->{time}}{total} = $storage_metric->{total};
                    $perf{'proxmox'}{'storage'}{$storage_id}{$storage_metric->{time}}{free} = $storage_metric->{total} - $storage_metric->{used};
                    $perf{'proxmox'}{'storage'}{$storage_id}{$storage_metric->{time}}{used_percent} = $storage_metric->{total} > 0 ? ($storage_metric->{used} / $storage_metric->{total}) * 100 : 0;
                }

            }
        } else {
            Xormon::log("[".$data->{hostalias}."] [".$node->{node}."] storages returned an empty response, skipping...");
        }

        # handle vm/lxc disks — multiple guest parents (and storages) are merged on one disk arch entry.
        # Same volume can appear on multiple storages (storage migration mid-fetch, dual-mapped backing); disk_id
        # collides → existing entry is reused and additional parents/storage are appended (deduped).
        my %seenDiskIds;
        for my $vmDisk (@vmDisks) {
            if (!defined $storageMapping{$vmDisk->{storage}}) {
                next;
            }

            my $disk_id = md5_hex( $cluster."-".$node->{node}."-".$vmDisk->{volume} );
            my $diskKey = $vmDisk->{storage} . ":" . $vmDisk->{volume};
            my @guestParents = exists $diskToParents{$diskKey} ? @{$diskToParents{$diskKey}} : ();
            my $storage_id = $storageMapping{$vmDisk->{storage}};

            if (exists $seenDiskIds{$disk_id}) {
                my $existing = $seenDiskIds{$disk_id};
                my %seen = map { $_ => 1 } @{$existing->{parents}};
                for my $p (@guestParents, $storage_id) {
                    push @{$existing->{parents}}, $p unless $seen{$p}++;
                }
                next;
            }

            my %disk_arch = (
                "item_id" => $disk_id,
                "label" => $vmDisk->{volume},
                "hw_type" => "proxmox",
                "subsystem" => "disk",
                "parents" => [$node_id, $cluster_id, @guestParents, $storage_id],
                "hostcfg_id" => $data->{hostcfg_id}
            );
            push(@architecture, \%disk_arch);
            $seenDiskIds{$disk_id} = \%disk_arch;
        }

    }

    #save last read
    my $fetch_vm_addres_next = ($fetch_vm_addres_this + 1) >= $fetch_vm_address_modulo ? 0 : $fetch_vm_addres_this + 1;
    my %service_data_new = ('timestamp' => time()-300, 'fetch_vm_addres_next' => $fetch_vm_addres_next);
    $xormon->saveData(\%service_data_new);

    #save architecture
    $xormon->saveArchitecture(\@architecture);

    #save configuration
    $xormon->saveConfJSON(\%conf);

    #save health status
    #$xormon->saveStatus(\@status);

    #save metrics def
    #$xormon->registerMetrics(\@metrics);

    return \%perf;
}

sub apitest {
    my $client = shift;
    my $data = shift;

    my $test = Test->new($client);

    trimHosts($data);
    my ($host, $fallback) = pickHost($data);
    if (!defined $host) {
        $test->addSection("TCP connection test", 0, connFailedMessage($data) . " has failed! Open it on the firewall.");
        $test->stop();
        return;
    } elsif ($host eq $data->{host}) {
        $test->addSection("TCP connection test", 1);
    } else {
        $test->addSection("TCP connection test", 1, "TCP connection to " . $data->{host} . ":" . $data->{port} . " has failed, using backup host $host");
    }

    my $proxmox = Proxmox->new($data->{protocol}, $host, $data->{port}, $fallback);

    my $authTest = $proxmox->authTest($data->{username}, $data->{password}, $data->{domain}, $data->{name});
    if ($authTest == 1) {
        $test->addSection("Auth test", 1);
    } else {
        $test->addSection("Auth test", 0, "Wrong credentials");
        $test->stop();
        return;
    }

    my $nodes;
    eval {
    my $auth = $proxmox->authCredentials($data->{username}, $data->{password}, $data->{domain}, $data->{name});
    $nodes = $proxmox->getNodes();
    };
    Xormon::keepLastResponse($nodes, 'proxmox', $data->{hostcfg_id}, 'apitest_nodes') if defined $nodes;
    if ($@) {
        $test->addSection("Data test", 0, $@);
        $test->stop();
    }

    if (defined $nodes->{data}) {
        my $nodesC = scalar @{$nodes->{data}};
        $test->addSection("Data test", 1, "Number of nodes: $nodesC");
    } else {
        $test->addSection("Data test", 0, "Can not list nodes");
        $test->stop();
        return;
    }
    #checking the rights to read data from vm agent
    my $permissions;
    my $version;
    eval {
        my $auth = $proxmox->authCredentials($data->{username}, $data->{password}, $data->{domain}, $data->{name});
        $permissions = $proxmox->getPermissions();
        $version = $proxmox->getVersion();

    };
    Xormon::keepLastResponse($permissions, 'proxmox', $data->{hostcfg_id}, 'apitest_permissions') if defined $permissions;
    Xormon::keepLastResponse($version, 'proxmox', $data->{hostcfg_id}, 'apitest_version') if defined $version;
    if ($@) {
        $test->addSection("VM Agent Permissions Test", 0, $@);
        $test->stop();
    }

    my $version_number;
    my $dot_possition = index($version->{'data'}->{'version'}, '.');
    if ($dot_possition >= 0) {
        $version_number = substr($version->{'data'}->{'version'}, 0, $dot_possition);
    }
    else {
        $version_number = 0;
        Xormon::log("Invalid version number: " . $version->{'data'}->{'version'});
    }

    if ($version_number < 9) {
        if (defined $permissions->{'data'}{'/vms'}{'VM.Monitor'}) {
            my $nodesC = scalar @{$nodes->{data}};
            $test->addSection("VM Agent Permissions Test", 1, "");
        }
        else {
            $test->addSection("VM Agent Permissions Test", 0, "<strong>Warning:</strong> The user does not have VM.monitor permission for /vms. OS, IP address, and MAC address information will not be collected. Performance data collection will not be affected.", 1);
        }
    }
    return $test->stop();
}

# Strips surrounding whitespace from the host and the backup host of the device configuration,
# so both are compared and connected to in the same form.
sub trimHosts {
  my $data = shift;

  for my $key ('host', 'backup_host') {
    $data->{$key} =~ s/^\s+|\s+$//g if defined $data->{$key};
  }
}

# The backup host from the device configuration (already trimmed by trimHosts), or undef when
# it is not filled in (the form can save an empty string) or is the same as the primary host.
sub backupHost {
  my $data = shift;

  my $backup = $data->{backup_host};
  return undef if !defined $backup || $backup eq '' || $backup eq $data->{host};

  return $backup;
}

# Picks the host to collect from: the primary host when its API port accepts a TCP connection,
# otherwise the backup host. The TCP check runs first because a powered-off node usually doesn't
# refuse the connection but lets it time out, and two login attempts against it (30 s each) would
# exceed the 30 s timeout of the connection test in the UI before the switch to the backup host.
# Returns (host, fallback): the fallback is the backup host to try when the login on the primary
# host fails, and undef when the backup host is already in use. Returns () when neither host is reachable.
sub pickHost {
  my $data = shift;

  my $backup = backupHost($data);

  if (Test::connTest($data->{host}, $data->{port}) == 1) {
    return ($data->{host}, $backup);
  }
  if (defined $backup && Test::connTest($backup, $data->{port}) == 1) {
    return ($backup, undef);
  }

  return ();
}

sub connFailedMessage {
  my $data = shift;

  my $backup = backupHost($data);
  my $message = "TCP connection to " . $data->{host} . ":" . $data->{port};
  $message .= " and to backup host " . $backup . ":" . $data->{port} if defined $backup;

  return $message;
}

sub genNodeVmId {
  my $vmId = shift;
  my $nodeId = shift;

  return Xormon::create_hash_key_long("$nodeId-$vmId");
}


$server->close();
