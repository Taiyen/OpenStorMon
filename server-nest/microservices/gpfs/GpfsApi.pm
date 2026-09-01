package GpfsApi;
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
  DEFAULT_TIMEOUT => 260,                # 4m30s = 260s
  API_ROOT_PATH   => '/scalemgmt/v2/',
};
# use HTTP::Status qw(:constants);

sub new {
  my $class = shift;
  my $debug = shift;
  my $self  = {};
  $self = bless $self, $class;
  $self->set_debug($debug);
  return $self;
}

sub request {
  my $self     = shift;
  my $method   = shift;
  my $path     = shift;
  my $data_ref = shift;
  my $logFileName = shift;

  my $url = $self->get_proto() . "://" . $self->get_servername() . ":" . $self->get_port() . API_ROOT_PATH;

  my $ua = LWP::UserAgent->new(
    timeout    => DEFAULT_TIMEOUT,
    keep_alive => 1,
    ssl_opts   => {
      SSL_cipher_list => 'DEFAULT:!DH',
      verify_hostname => 0,
      SSL_verify_mode => 0
    }
  );
  $url = $url . $path;

  my $req = HTTP::Request->new( $method => $url );
  $req->header( 'Connection' => 'keep-alive' );
  $req->authorization_basic( $self->get_username(), $self->get_password() );

  if ($data_ref) {
    my $json = encode_json($data_ref);
    $req->content($json);
  }
  my $start_time = Time::HiRes::time();
  my $res        = $ua->request($req);
  my $end_time   = Time::HiRes::time();
  my $duration   = ( $end_time - $start_time ) * 1000;    # duration in milliseconds
  $self->set_last_request_duration($duration);
  $self->set_status_code( $res->code );
  $self->set_status_line( $res->status_line );
  my %res_decoded;

  if ( !$res->is_success ) {
    $self->{'logger'}->error( 'API ERROR: ' . $res->status_line );
    $self->{'logger'}->error( "\tREQUEST: " . $res->request->uri );
    $self->{'logger'}->error( "\tTIME: " . $res->current_age . 's' );
    $self->{'logger'}->error( "\tRESPONSE: " . $res->content );
    return \%res_decoded;    # if an error it returns an empty hash
  }
  my $json_parser = JSON->new();
  my $json_result = $res->content();
  $self->set_json_result($json_result);

  my $result_parsed;
  eval {
    $result_parsed = $json_parser->decode($json_result);
    $result_parsed = normalize_json_booleans($result_parsed);
    1;                       # Eval needs to return true to make sure there's no mistake.
  } or do {
    my $error = $@;
    $self->{'logger'}->error("JSON PARSE ERROR: $error");
    &VrDump( $res, 'API RESULT' );
  };

  if ( ref($result_parsed) eq "HASH" ) {
    %res_decoded = %{$result_parsed};
  }
  else {
    $res_decoded{'result'} = $result_parsed;
  }
    if($logFileName){
        Xormon::keepLastResponse(\%res_decoded,'gpfs', $self->get_hostcfg_id() , 'last-'.$logFileName);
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

sub get {
  my $self = shift;
  my $path = shift;
  my $logFileName = shift;
  return $self->request( 'GET', $path, undef,  $logFileName );
}

sub post {
  my $self     = shift;
  my $path     = shift;
  my $data_ref = shift;
  return $self->request( 'POST', $path, $data_ref );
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

# Other setter and getter methods omitted for brevity...
sub get_last_request_duration {
  return $_[0]->{last_request_duration};
}

sub set_last_request_duration {
  my ( $self, $new_value ) = @_;
  $$self{last_request_duration} = $new_value;
  return $self;
}

sub get_json_result {
  return $_[0]->{json_result};
}
sub set_json_result {
  my ($self, $new_value) = @_;
  $$self{json_result} = $new_value;
  return $self;
}


sub get_hostcfg_id {
    return $_[0]->{hostcfg_id};
}
sub set_hostcfg_id {
    my ($self, $new_value) = @_;
    $$self{hostcfg_id} = $new_value;
    return $self;
}

1;


# ==============================================================================
# This module represents an API client with necessary auxiliary methods.
#
# Author: [Xorux]
# Date: [20.03.2025]
# ==============================================================================

=head1 NAME

Api - A module for handling API requests

=head1 SYNOPSIS

  use Api;

  my $api = Api->new($debug);
  my $response = $api->request($method, $path, $data_ref);

=head1 DESCRIPTION

This module is used for concocting, send and receive API requests, and process their possible responses.

=head2 METHODS

=over

=item C<new>

Constructor method for the API module.
Accepts debug information as an argument.

=item C<request>

Core method that sends requests to the API.
Accepts three parameters: HTTP method, API endpoint, and a hash reference containing the body of the request.

=item C<get>

Method for sending GET requests.
Accepts API endpoint as a parameter.

=item C<post>

Method for sending POST requests.
Accepts API endpoint and a hash reference containing the request body as parameters.

=item C<normalize_json_booleans>

Internal function for normalizing JSON data.
Accepts data node as parameter.

=item C<set_debug>, C<get_debug>

Setter and getter methods for debug mode.

=cut

=back
