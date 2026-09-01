package Api;
use strict;
use warnings FATAL => 'all';
use lib "$FindBin::Bin/";    # use lib in this folder
use lib "../../../perl-modules";
use Xormon         qw(VrDump);
use LWP::UserAgent ();
use HTTP::Request;
use JSON::PP qw(encode_json decode_json);
use Scalar::Util 'blessed';
use constant {
  TRUE            => 1,
  FALSE           => 0,
  DEFAULT_TIMEOUT => 260,    # 4m30s = 260s
};

sub new {
  my $class = shift;
  my $debug = shift;
  my $self  = {};
  $self = bless $self, $class;
  $self->set_debug($debug);
  return $self;
}

sub login {
  my $self = shift;
  my $url  = $self->get_proto() . "://" . $self->get_servername() . ":" . $self->get_port() . "/netbackup";
  $self->set_url($url);
  if ( !defined( $self->get_apikey() ) ) {
    my %auth;
    $auth{'domainType'} = $self->get_domain_type();
    $auth{'domainName'} = $self->get_domain_name();
    $auth{'userName'}   = $self->get_username();
    $auth{'password'}   = $self->get_password();
    my %result = %{ $self->request( 'POST', '/login', \%auth ) };
    $self->set_token( $result{'token'} );
  }
  else {
    $self->set_token( $self->get_apikey() );
  }
}

sub request {
  my $self     = shift;
  my $method   = shift;
  my $path     = shift;
  my $data_ref = shift;
  my $quiet    = shift;    # when true, log API errors as info, not error (e.g. expected 404s)
  my %data;
  if ( ref($data_ref) eq 'HASH' ) {
    %data = %{$data_ref};
  }

  my $ua = LWP::UserAgent->new(
    timeout    => DEFAULT_TIMEOUT,
    keep_alive => 1,
    ssl_opts   => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  my $req = HTTP::Request->new( $method => $self->get_url() . $path );
  $req->header( 'Content-Type' => 'application/vnd.netbackup+json;version=' . $self->get_version() );
  $req->header( 'Connection'   => 'keep-alive' );
  if ( $self->get_token() ) {
    $req->header( 'Authorization' => $self->get_token() );
  }
  if (%data) {
    my $json = encode_json( \%data );
    $req->content($json);
  }
  my $res = $ua->request($req);
  my %res_decoded;
  $self->set_status_code( $res->code );
  $self->set_status_line( $res->status_line );
  if ( !$res->is_success ) {
    if ($quiet) {
      # Caller treats this failure as an expected outcome (e.g. a catalog
      # image that has expired or was never created). Keep the error log
      # clean and record a single concise info line instead.
      $self->{'logger'}->info( 'API ' . $res->code . ' (expected): ' . $res->request->uri );
    }
    else {
      $self->{'logger'}->error( 'API ERROR: ' . $res->status_line );
      $self->{'logger'}->error( "\tREQUEST: " . $res->request->uri );
      $self->{'logger'}->error( "\tTIME: " . $res->current_age . 's' );
      $self->{'logger'}->error( "\tRESPONSE: " . $res->content );
    }
    return \%res_decoded;    # if an error it returns an empty hash
  }
  my $json_parser = JSON->new();
  my $json_result = $res->content();
  my $result_parsed;
  eval {
    $result_parsed = $json_parser->decode($json_result);
    $result_parsed = normalize_json_booleans($result_parsed);
    1;                       # Eval needs to return true to make sure there's no mistake.
  } or do {
    my $error = $@;
    $self->{'logger'}->error("JSON PARSE ERROR: $error");
    &VrDump( $res, 'API RESULT' );    #TODO remove line
  };

  if ( ref($result_parsed) eq "HASH" ) {
    %res_decoded = %{$result_parsed};
  }
  else {
    $res_decoded{'result'} = $result_parsed;
  }
  return \%res_decoded;

}

sub normalize_json_booleans {
  my ($data) = @_;

  if ( ref $data eq 'HASH' ) {
    foreach my $key ( keys %$data ) {
      $data->{$key} = normalize_json_booleans( $data->{$key} );
    }
  }
  elsif ( ref $data eq 'ARRAY' ) {
    @$data = map { normalize_json_booleans($_) } @$data;
  }
  elsif ( blessed($data) && $data->isa('JSON::PP::Boolean') ) {
    return $data ? 1 : 0;
  }

  return $data;
}

sub is_auth_error {
  my $self = shift;
  my $code = $self->get_status_code();
  return defined($code) && ($code == 401 || $code == 403);
}

sub get_error_message {
  my $self = shift;
  my $code = $self->get_status_code();

  if (!defined($code)) {
    return "Unknown error";
  }

  if ($code == 401) {
    return "Authentication error: Invalid credentials (HTTP 401)";
  } elsif ($code == 403) {
    return "Authorization error: insufficient permissions (HTTP 403)";
  } elsif ($code == 404) {
    return "Server error: API endpoint not found (HTTP 404)";
  } elsif ($code >= 500) {
    return "Server error: Internal server error (HTTP " . $code . ")";
  } else {
    my $status_line = $self->get_status_line();
    return "Error HTTP: " . (defined($status_line) ? $status_line : "Unknown");
  }
}

sub run {
  my $self     = shift;
  my $path     = shift;
  my $quiet    = shift;    # optional: suppress error-level logging for expected failures
  my $response = $self->request( 'GET', $path, undef, $quiet );
  $self->_save_api_dump( $path, $response ) if $self->{'api_dump_dir'};
  return $response;
}

# Enable optional capture of raw API responses to disk. Used to ship a real
# customer's API output back for schema verification — see NBU_API_DUMP env
# variable handled in Netbackup.pm::init.
sub set_api_dump_dir {
  my $self = shift;
  my $dir  = shift;
  $self->{'api_dump_dir'} = $dir;
  if ( defined $dir && length($dir) && !-d $dir ) {
    require File::Path;
    File::Path::make_path($dir);
  }
}

sub _save_api_dump {
  my ( $self, $path, $response ) = @_;
  return if !$self->{'api_dump_dir'};

  # Strip query string so every variant of the same endpoint overwrites one
  # file (jobs filter changes each cycle, page offsets, etc).
  ( my $bare = $path ) =~ s/[?#].*//;

  # /catalog/images/<id> would explode into one file per backupId — collapse
  # to a single rotating sample so the directory stays small but we still
  # have a real fragment shape on disk.
  $bare =~ s|^/catalog/images/[^/]+|/catalog/images/_sample|;

  my $safe = $bare;
  $safe =~ s|^/+||;
  $safe =~ s|/|__|g;
  $safe =~ s/[^A-Za-z0-9._-]/_/g;
  $safe = substr( $safe, 0, 200 );
  my $file = $self->{'api_dump_dir'} . '/' . $safe . '.json';
  if ( open( my $fh, '>', $file ) ) {
    binmode $fh, ':utf8';
    eval { print $fh JSON::encode_json($response); };
    close($fh);
  }
}

sub set_debug {
  my $self  = shift;
  my $debug = shift;
  $self->{'debug'} = $debug;
}

sub get_debug {
  my $self = shift;
  return $self->{'debug'};
}

sub set_url {
  my $self = shift;
  my $url  = shift;
  $self->{'url'} = $url;
}

sub get_url {
  my $self = shift;
  return $self->{'url'};
}

sub set_logger {
  my $self   = shift;
  my $logger = shift;
  $self->{'logger'} = $logger;
}

sub get_logger {
  my $self = shift;
  return $self->{'logger'};
}

sub set_servername {
  my $self       = shift;
  my $servername = shift;
  $self->{'servername'} = $servername;
}

sub get_servername {
  my $self = shift;
  return $self->{'servername'};
}

sub set_port {
  my $self = shift;
  my $port = shift;
  $self->{'port'} = $port;
}

sub get_port {
  my $self = shift;
  return $self->{'port'};
}

sub set_domain_type {
  my $self        = shift;
  my $domain_type = shift;
  $self->{'domain_type'} = $domain_type;
}

sub get_domain_type {
  my $self = shift;
  return $self->{'domain_type'};
}

sub set_domain_name {
  my $self        = shift;
  my $domain_name = shift;
  $self->{'domain_name'} = $domain_name;
}

sub get_domain_name {
  my $self = shift;
  return $self->{'domain_name'};
}

sub set_username {
  my $self     = shift;
  my $username = shift;
  $self->{'username'} = $username;
}

sub get_username {
  my $self = shift;
  return $self->{'username'};
}

sub set_password {
  my $self     = shift;
  my $password = shift;
  $self->{'password'} = $password;
}

sub get_password {
  my $self = shift;
  return $self->{'password'};
}

sub set_apikey {
  my $self   = shift;
  my $apikey = shift;
  $self->{'apikey'} = $apikey;
}

sub get_apikey {
  my $self = shift;
  return $self->{'apikey'};
}

sub set_version {
  my $self   = shift;
  my $apikey = shift;
  $self->{'apikey'} = $apikey;
}

sub get_version {
  my $self = shift;
  if ( !defined( $self->{'version'} ) ) {
    return "3.0";
  }
  return $self->{'version'};
}

sub set_token {
  my $self  = shift;
  my $token = shift;
  $self->{'token'} = $token;
}

sub get_token {
  my $self = shift;
  return $self->{'token'};
}

sub addHeader {
  my $self   = shift;
  my $header = shift;
  $self->{'header'} = $header;
}

sub set_proto {
  my $self  = shift;
  my $proto = shift;
  $self->{'proto'} = $proto;
}

sub get_proto {
  my $self = shift;
  return $self->{'proto'};
}

sub set_status_code {
  my $self        = shift;
  my $status_code = shift;
  $self->{'status_code'} = $status_code;
}

sub get_status_code {
  my $self = shift;
  return $self->{'status_code'};
}

sub set_status_line {
  my $self        = shift;
  my $status_line = shift;
  $self->{'status_line'} = $status_line;
}

sub get_status_line {
  my $self = shift;
  return $self->{'status_line'};
}

1;
