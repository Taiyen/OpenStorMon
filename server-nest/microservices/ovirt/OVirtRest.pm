package OVirtRest;
#
# Minimal oVirt Engine REST client for LUN/WWID enrichment.
#
# The main oVirt collector reads the DWH database (ovirt_engine_history), which
# has no LUN/WWID information. This client talks to the oVirt REST API to obtain
# the storage-array WWN of each block (iSCSI/FC) storage domain and direct-LUN
# disk, so the collector can emit `target_wwns` and let the backend link oVirt
# storage to the storage-array volume (storage_mappings → Topology).
#
# The REST API accepts only Bearer tokens (Basic auth is disabled), so we first
# obtain an SSO access token via the OAuth password grant.
#
use strict;
use warnings;
use LWP::UserAgent ();
use HTTP::Request ();
use JSON::PP qw(decode_json);
use Xormon ();

sub new {
  my ( $class, %o ) = @_;
  my $self = {
    host       => $o{host},
    port       => ( $o{port} || 443 ),
    proto      => ( $o{proto} || 'https' ),
    user       => $o{user},
    pass       => $o{pass},
    hostcfg_id => $o{hostcfg_id},    # enables keepLastResponse logging
    token      => undef,
    error      => undef,
  };
  $self->{root} = "$self->{proto}://$self->{host}:$self->{port}/ovirt-engine";
  $self->{ua}   = LWP::UserAgent->new(
    timeout  => ( $o{timeout} || 60 ),
    ssl_opts => { verify_hostname => 0, SSL_verify_mode => 0 },
  );
  return bless $self, $class;
}

sub _esc {
  my $s = shift // '';
  $s =~ s/([^A-Za-z0-9_.~-])/sprintf('%%%02X', ord($1))/ge;
  return $s;
}

# SSO password grant -> Bearer token. Returns 1 on success, 0 on failure (with
# a human-readable reason left in $self->{error}).
sub login {
  my $self = shift;
  my $req  = HTTP::Request->new( POST => "$self->{root}/sso/oauth/token" );
  $req->header( 'Accept'       => 'application/json' );
  $req->header( 'Content-Type' => 'application/x-www-form-urlencoded' );
  my %f = (
    grant_type => 'password',
    scope      => 'ovirt-app-api',
    username   => $self->{user},
    password   => $self->{pass},
  );
  $req->content( join '&', map { "$_=" . _esc( $f{$_} ) } keys %f );

  my $res = $self->{ua}->request($req);
  my $dec = eval { decode_json( $res->decoded_content // '' ) };
  if ( $dec && $dec->{access_token} ) {
    $self->{token} = $dec->{access_token};
    # the token itself must not reach the log, so only the outcome is kept
    $self->_keep_last( 'sso_token',
      { request  => { method => 'POST', url => "$self->{root}/sso/oauth/token", user => $self->{user} },
        response => { http_code => $res->code, success => 1 },
      }
    );
    return 1;
  }
  $self->{error} =
      ( $dec && ( $dec->{error_description} || $dec->{error} ) )
    || ( 'HTTP ' . $res->code );
  $self->_keep_last( 'sso_token',
    { request  => { method => 'POST', url => "$self->{root}/sso/oauth/token", user => $self->{user} },
      response => { http_code => $res->code, success => 0, error => $self->{error} },
    },
    1
  );
  return 0;
}

# How many entries of an array are kept as a sample of the response.
use constant SAMPLE_ITEMS => 3;

# Endpoint group of a path: entity ids collapse to 'id', so every per-entity
# call folds into one name. /hosts/<uuid>/storage and /vms/<uuid>/disk
# attachments become hosts_id_storage and vms_id_diskattachments — a fixed
# handful of names regardless of how big the engine is.
sub _endpoint_group {
  my $path = shift // '';
  $path =~ s{\?.*$}{};
  my @segments = map { m{^[0-9a-fA-F-]{8,}$} || m{^\d+$} ? 'id' : lc($_) }
    grep { length } split m{/}, $path;
  my $name = join '_', @segments;
  $name =~ s{[^A-Za-z0-9_.-]+}{_}g;
  return length $name ? $name : 'root';
}

# Shrink a decoded response to a shape sample: long arrays keep their first
# few entries plus a note about what was left out. The point of these files is
# to show what the engine returns and in what types, not to archive the data.
sub _sample {
  my ( $node, $depth ) = @_;
  $depth //= 0;
  return $node if $depth > 12;    # runaway guard for odd payloads

  if ( ref $node eq 'ARRAY' ) {
    my $last = $#$node < SAMPLE_ITEMS - 1 ? $#$node : SAMPLE_ITEMS - 1;
    my @out = map { _sample( $_, $depth + 1 ) } @{$node}[ 0 .. $last ];
    push @out, sprintf( '... %d more of %d entries omitted', scalar(@$node) - SAMPLE_ITEMS, scalar(@$node) )
      if @$node > SAMPLE_ITEMS;
    return \@out;
  }
  if ( ref $node eq 'HASH' ) {
    return { map { $_ => _sample( $node->{$_}, $depth + 1 ) } keys %$node };
  }
  return $node;
}

# Keep a sample request/response per endpoint group on disk, the way the
# Nutanix collector does (Xormon::keepLastResponse -> <logdir>/ovirt/
# <hostcfg_id>/<name>.json), so one can see what a real engine answers.
#
# Bounded on purpose, because this client calls some endpoints per entity:
#   * one file per endpoint *group*, not per entity (see _endpoint_group)
#   * only the first call of a group in a run is written — the rest differ only
#     in which entity they asked about
#   * arrays inside are sampled (see _sample), so the file size does not follow
#     the size of the engine
# Failures skip all of that and always overwrite rest_last_error.json, since the
# last error is worth more than the order it happened in.
#
# Silent no-op without a hostcfg_id (probe scripts, tests). Credentials and the
# bearer token are never written out.
sub _keep_last {
  my ( $self, $endpoint, $payload, $failed ) = @_;
  return unless defined $self->{hostcfg_id} && length $self->{hostcfg_id};
  # Xormon is loaded by the caller (ovirt-service.pl); without it, skip quietly
  # rather than break a collection over a debug file
  return unless defined &Xormon::keepLastResponse;

  my $group = _endpoint_group($endpoint);
  my $file  = $failed ? 'rest_last_error' : "rest_$group";
  return if !$failed && $self->{_logged}{$group}++;

  $payload->{endpoint} = $endpoint;
  $payload->{timestamp} = scalar localtime;
  $payload->{data} = _sample( $payload->{data} ) if defined $payload->{data};
  $payload->{note} = 'sample of one call per endpoint group; long arrays are truncated'
    unless $failed;

  eval { Xormon::keepLastResponse( $payload, 'ovirt', $self->{hostcfg_id}, $file ); 1 };
  return;
}

# GET $path (relative to /ovirt-engine/api) -> decoded hashref or undef.
sub get {
  my ( $self, $path ) = @_;
  my $req = HTTP::Request->new( GET => "$self->{root}/api$path" );
  $req->header( 'Authorization' => "Bearer $self->{token}" );
  $req->header( 'Accept'        => 'application/json' );
  $req->header( 'Version'       => '4' );
  my $res = $self->{ua}->request($req);

  my $data = $res->is_success ? eval { decode_json( $res->decoded_content // '' ) } : undef;
  my $failed = !defined $data;    # non-2xx, or a body that is not JSON
  $self->_keep_last(
    $path,
    { request  => { method => 'GET', url => "$self->{root}/api$path" },
      response => { http_code => $res->code, success => ( $failed ? 0 : 1 ),
                    ( $res->is_success ? () : ( error => scalar $res->status_line ) ),
                    ( ( $res->is_success && !defined $data ) ? ( error => 'response is not valid JSON' ) : () ) },
      data     => $data,
    },
    $failed
  );

  return $data;
}

# Normalize an oVirt logical_unit id to the storage-array WWN match key:
# reuse Xormon::formatWWN (strip separators + uppercase, the same canonical form
# every storage-array collector produces) and then drop the leading multipath
# designator '3' (SCSI id type 3 = NAA, e.g. 3600601...->600601...). The strip is
# guarded to a 33-char id ('3' + 32 hex of an NAA-6 WWN) so a bare WWN that does
# not carry the multipath prefix is never truncated. This yields the same key as
# the VMware `naa.<wwn>` convention the storage-array collectors match against.
sub format_lun_wwn {
  my $id = shift;
  return '' unless defined $id;
  my $wwn = Xormon::formatWWN($id);
  $wwn =~ s/^3// if length($wwn) == 33;
  return $wwn;
}

# Query storage domains and disks. Returns a hashref:
#   { sd_wwns    => { storage_domain_id => [wwn,...] },   # block domain LUN WWNs
#     sd_serials => { storage_domain_id => [serial,...] },# LUN serial numbers
#     direct_lun => { disk_id => wwn } }                  # direct-LUN disks
# Only block (iSCSI/FC) domains and direct-LUN disks yield WWNs; file domains
# (NFS/Gluster/glance) are skipped.
sub collect_storage {
  my $self = shift;
  my ( %sd, %ser, %direct );

  my $sds = $self->get('/storagedomains');
  for my $d ( @{ ( $sds && $sds->{storage_domain} ) || [] } ) {
    my $stype = $d->{storage}{type} // '';
    next unless $stype eq 'iscsi' || $stype eq 'fcp';

    my $lus = $d->{storage}{volume_group}{logical_units}{logical_unit};
    if ( ref $lus ne 'ARRAY' ) {
      my $det = $self->get("/storagedomains/$d->{id}");
      $lus = $det->{storage}{volume_group}{logical_units}{logical_unit}
        if $det && ref $det->{storage}{volume_group}{logical_units}{logical_unit} eq 'ARRAY';
    }
    next unless ref $lus eq 'ARRAY';
    # storage_mappings is keyed by (item_id, wwn), so the same WWN twice on one
    # item breaks the whole save with a duplicate key error — and two logical
    # units can normalize to the same WWN (a LUN listed per path, or ids that
    # only differ in the multipath prefix format_lun_wwn strips)
    my %seen_wwn;
    for my $lu (@$lus) {
      my $wwn = format_lun_wwn( $lu->{id} );
      next unless length $wwn;
      next if $seen_wwn{$wwn}++;
      push @{ $sd{ $d->{id} } }, $wwn;
      push @{ $ser{ $d->{id} } }, $lu->{serial}
        if defined $lu->{serial} && length $lu->{serial};
    }
  }

  # Direct-LUN disks carry the array WWN on the disk itself. They are not
  # tracked in the DWH, so we map them to their VM via diskattachments later.
  my $disks = $self->get('/disks');
  for my $dk ( @{ ( $disks && $disks->{disk} ) || [] } ) {
    my $lus = $dk->{lun_storage}{logical_units}{logical_unit};
    next unless ref $lus eq 'ARRAY' && @$lus;
    my $wwn = format_lun_wwn( $lus->[0]{id} );
    $direct{ $dk->{id} } = $wwn if length $wwn;
  }

  return { sd_wwns => \%sd, sd_serials => \%ser, direct_lun => \%direct };
}

# A JSON collection member is a hashref when the engine returns a single entry
# and an arrayref otherwise; normalize to a list.
sub _as_array {
  my $node = shift;
  return () unless defined $node;
  return @$node if ref $node eq 'ARRAY';
  return ($node) if ref $node eq 'HASH';
  return ();
}

# Hosts with their storage-relevant attributes. Returns an arrayref of
#   { id, name, status, spm, initiator }
# status is needed because /hosts/{id}/storage makes the engine query VDSM on
# the host — only hosts that are 'up' can answer.
sub collect_hosts {
  my $self = shift;
  my $res  = $self->get('/hosts');
  my @out;
  for my $h ( _as_array( $res && $res->{host} ) ) {
    push @out, {
      id        => $h->{id},
      name      => $h->{name},
      status    => ( $h->{status} // '' ),
      spm       => ( ref $h->{spm} eq 'HASH'   ? $h->{spm}{status}      : undef ),
      initiator => ( ref $h->{iscsi} eq 'HASH' ? $h->{iscsi}{initiator} : undef ),
    };
  }
  return \@out;
}

# LUNs a host actually sees (FC and iSCSI alike). This is the host -> array
# link: LogicalUnit.id is the same multipath WWID as on a storage domain, so no
# separate matching is needed, and the host needs no HBA WWPN (which the API
# does not expose anyway). Each LUN also carries the domain it belongs to
# (storage_domain_id) or the direct-LUN disk it backs (disk_id).
# Returns an arrayref of
#   { wwn, type, domain, disk, paths, status, size, serial, vendor, product }
sub host_luns {
  my ( $self, $host_id ) = @_;
  my $res = $self->get("/hosts/$host_id/storage");
  my @luns;
  for my $entry ( _as_array( $res && $res->{host_storage} ) ) {
    my $type = $entry->{type} // '';
    for my $lu ( _as_array( $entry->{logical_units} && $entry->{logical_units}{logical_unit} ) ) {
      my $wwn = format_lun_wwn( $lu->{id} );
      next unless length $wwn;
      push @luns, {
        wwn     => $wwn,
        type    => $type,
        domain  => $lu->{storage_domain_id},
        disk    => $lu->{disk_id},
        paths   => $lu->{paths},
        status  => $lu->{status},
        size    => $lu->{size},
        serial  => $lu->{serial},
        vendor  => $lu->{vendor_id},
        product => $lu->{product_id},
      };
    }
  }
  return \@luns;
}

# Map direct-LUN disks to the VMs they are attached to. For each vm id, fetch
# /vms/{id}/diskattachments and, for any attachment whose disk is a known
# direct-LUN ($direct = { disk_id => wwn }), record the WWN against the VM.
# Returns { vm_id => [wwn,...] }. No-op (no REST calls) when $direct is empty.
sub vm_direct_lun_wwns {
  my ( $self, $vm_ids, $direct ) = @_;
  my %vm;
  return \%vm unless $direct && %$direct && ref $vm_ids eq 'ARRAY';

  for my $vm_id (@$vm_ids) {
    my $da   = $self->get("/vms/$vm_id/diskattachments");
    my $atts = $da && $da->{disk_attachment};
    next unless ref $atts eq 'ARRAY';
    # two direct-LUN disks can point at the same physical LUN (a shared disk
    # attached twice, a leftover disk object for the same WWID), which would put
    # the same (item_id, wwn) into storage_mappings twice and fail the save
    my %seen_wwn;
    for my $a (@$atts) {
      my $disk_id = ( ref $a->{disk} eq 'HASH' && $a->{disk}{id} ) ? $a->{disk}{id} : $a->{id};
      next unless $disk_id && exists $direct->{$disk_id};
      next if $seen_wwn{ $direct->{$disk_id} }++;
      push @{ $vm{$vm_id} }, $direct->{$disk_id};
    }
  }
  return \%vm;
}

1;
