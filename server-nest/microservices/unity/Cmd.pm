package Cmd;
use strict;
use warnings 'FATAL' => 'all';
use IO::Select;
use Xormon qw(VrDump);

# how many seconds of silence on an unfinished line are taken for a question
# uemcli is waiting on (see run_on_pty)
use constant QUIET_PROMPT_LIMIT => 10;

my $cmd;
my $debug;
my $log;
my $timeout = 300;

###
# new($cmd, $debug = 0)
# class constructor
# @param
#   @var $cmd - string - cesta k souboru příkazu
#   @var $debug - int - 1 - prints debugging information (different numbers for different levels of information output in the future)
# @return object
sub new {
  my $class = shift;
  $cmd     = shift;
  $debug   = shift;
  $timeout = shift;
  my $self = {};
  $self->{'timeout'} = $timeout ? $timeout : 300;
  $self = bless $self, $class;
  return $self;
}

###
#addCoreParam($paramName, $paramValue, $ifNotEmpty = 0);
# adds a parameter to the stack - it is a normal parameter when resetParam is executed it will be cleared
# @param
#  @var $paramName - string - parameter name
#  @var $paramValue - string - parameter value
#  @var $ifNotEmpty - bool - if 1 then the parameter is added only if its value is non-empty
# @return void
sub addCoreParam {
  my $self       = shift;
  my $paramName  = shift;
  my $paramValue = shift;
  my $ifNotEmpty = shift;
  if ( !$ifNotEmpty || $paramValue ) {
    push( @{ $self->{'coreParams'} }, { 'paramName' => $paramName, 'paramValue' => $paramValue } );
  }
}

###
#addParam($paramName, $paramValue, $ifNotEmpty = 0);
# adds a parameter to the stack - it is a normal parameter when resetParam is executed it will be cleared
# @param
#  @var $paramName - string - parameter name
#  @var $paramValue - string - parameter value
#  @var $ifNotEmpty - bool - if 1 then the parameter is added only if its value is non-empty
# @return void
sub addParam {
  my $self       = shift;
  my $paramName  = shift;
  my $paramValue = shift;
  my $ifNotEmpty = shift;
  if ( !$ifNotEmpty || $paramValue ) {
    push( @{ $self->{'params'} }, { 'paramName' => $paramName, 'paramValue' => $paramValue } );
  }
}

###
# getCmd()
# builds and returns a complete command
# @return string - cmd + coreParams + params
#
# The password is not part of the command at all. `uemcli -p <password>` stays
# in /proc/<pid>/cmdline (0444) of both uemcli and its shell for the whole run,
# so any local user can read it and the support bundle takes it along in
# `ps auxf`. It is also executable: /opt/emc/uemcli/bin/uemcli.sh re-quotes
# every argument into a single string and `eval`s it, so a password containing
# $(...) or a backtick runs as a command under the xormon user. `-securePassword`
# makes uemcli ask for the password instead; it reads the answer from /dev/tty,
# which is why run() has to give it a pseudo terminal.
sub getCmd {
  my $self            = shift;
  my $parameterString = '';
  $self->{'password'} = undef;
  for my $param_ref ( @{ $self->{'coreParams'} }, @{ $self->{'params'} } ) {
    my %param = %{$param_ref};
    if ( $param{'paramName'} eq '-p' ) {

      # without a password there is no prompt to answer - uemcli would sit on
      # it until the alarm in run() kills the command
      next if !$param{'paramValue'};
      $self->{'password'} = $param{'paramValue'};
      $parameterString .= ' -securePassword';
      next;
    }
    $parameterString .= ' ' . $param{'paramName'};
    if ( $param{'paramValue'} ) {
      $parameterString .= ' ' . $param{'paramValue'};
    }
  }
  return $cmd . $parameterString;
}

###
# resetParams()
# Empty parameter stack. Core parameters will not be deleted
# @return void
sub resetParams {
  my $self = shift;
  undef( $self->{'params'} );
}

sub setTimeout {
  my $self    = shift;
  my $timeout = shift;
  $self->{'timeout'} = $timeout;
}

sub getTimeout {
  my $self = shift;
  return $self->{'timeout'};
}

sub set_password_remove_regex {
  my $self  = shift;
  my $regex = shift;
  my $subst = shift;

  $self->{'regex'} = $regex;
  $self->{'subst'} = $subst;
}

sub password_remove {
  my $self         = shift;
  my $input_string = shift;
  my $result       = $input_string;
  if ( defined( $self->{'regex'} ) and defined( $self->{'subst'} ) ) {
    $result = $input_string =~ s/$self->{'regex'}/$self->{'subst'}/eerg;
  }
  return $result;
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

###
# has_pty()
# IO::Pty (the perl-IO-Tty package) is loaded at runtime the same way the other
# microservices that need a terminal do it - it is an XS module that does not
# have to be installed. Without it the -securePassword prompt cannot be
# answered and the command is not run at all: falling back to `-p` would put the
# password back into `ps`, and it would do so silently, on exactly the machines
# where nobody is looking.
# @return bool
sub has_pty {
  my $self = shift;
  if ( !defined( $self->{'has_pty'} ) ) {
    $self->{'has_pty'} = eval { require IO::Pty; 1 } ? 1 : 0;
  }
  return $self->{'has_pty'};
}

###
# run_on_pty($command)
# Runs the command with a pseudo terminal on its stdin and stdout, so uemcli
# finds the /dev/tty it wants to ask for the password on, and answers the prompt
# once it shows up. The slave is switched to raw mode before the fork: the
# password is then never echoed back into the output we capture (that is what
# makes a `script -c` wrapper useless here) and the output comes without the
# \r that a terminal line discipline would otherwise insert into every line.
# The conversation on a 4.2.1 client is: "Password: ", then a newline once the
# password is taken, then the command output or the error.
# @return list - ( output, exit code )
sub run_on_pty {
  my $self    = shift;
  my $command = shift;

  my $pty = IO::Pty->new();
  $pty->slave()->set_raw();

  my $pid = fork();
  die "cannot fork a pty for the uemcli command: $!\n" if !defined($pid);

  if ( $pid == 0 ) {
    $pty->make_slave_controlling_terminal();
    my $slave = $pty->slave();
    $pty->close();

    # stderr is left where it was, so that the command's error output still ends
    # up in the service log instead of in the data we parse
    open( STDIN,  '<&', $slave ) or exit(127);
    open( STDOUT, '>&', $slave ) or exit(127);
    $slave->close();
    exec($command);
    exit(127);
  }

  $self->{'ptyPid'} = $pid;
  $pty->close_slave();

  my $out = '';

  # 0 until the password is typed, afterwards the offset just behind the prompt
  my $sent   = 0;
  my $quiet  = 0;
  my $select = IO::Select->new($pty);
  while (1) {
    if ( !$select->can_read(1) ) {

      # Silence is normal - a perf query can take tens of seconds before the
      # first row. Silence on a line that was never finished is not: that is
      # uemcli waiting for an answer, a certificate question for example, which
      # it only asks because it now has a terminal. Nobody is going to answer
      # it, so end the command instead of holding the job until the alarm.
      $quiet++ if $sent and substr( $out, $sent ) =~ /[:?\]][ \t]*\z/;
      next if $quiet < QUIET_PROMPT_LIMIT;
      $self->kill_pty();
      die "uemcli is waiting for an answer that cannot be given here:\n" . $out . "\n";
    }
    $quiet = 0;

    my $buffer = '';
    my $read   = sysread( $pty, $buffer, 65536 );

    # undef means the slave side is gone (EIO on Linux), 0 is a plain EOF
    last if !defined($read) or $read == 0;
    $out .= $buffer;
    # the prompt has no newline after it, so it only matches while uemcli is
    # really waiting on it - once the password is taken, uemcli echoes a newline
    # and the same text stops matching
    next if $out !~ /Password:[ \t]*\z/;
    if ($sent) {

      # a second prompt means uemcli did not take what we typed; answering it
      # again would only burn login attempts, and leaving it unanswered would
      # hold the job until the alarm fires
      $self->kill_pty();
      die "uemcli is asking for the password again, the credentials are most likely wrong.\n";
    }
    $pty->syswrite( $self->{'password'} . "\n" );

    # remember where the answered prompt ends: only what uemcli writes after it
    # can be a question of its own, so the prompt we just answered cannot make
    # the guard above fire on a command that is simply slow
    $sent = length($out);
  }
  $pty->close();
  waitpid( $pid, 0 );
  my $exit_code = $?;
  delete( $self->{'ptyPid'} );

  # the prompt is written to the terminal, so it arrives glued in front of the
  # first line of data - drop it before anything parses the output
  $out =~ s/\APassword:\s*//;
  return ( $out, $exit_code );
}

###
# kill_pty()
# Kills a command left behind on the pty. The alarm in run() only unwinds our
# own eval; without this the uemcli process would keep the timed-out job alive.
# The whole process group is signalled, not just the child: a command with a
# quoted parameter (the -path of a perf query) is started through a shell, so
# uemcli itself is that shell's child and would survive a signal sent to the
# shell alone. make_slave_controlling_terminal() made the child the leader of
# its own group, so nothing outside the command is hit.
# @return void
sub kill_pty {
  my $self = shift;
  my $pid  = delete( $self->{'ptyPid'} );
  return if !$pid;
  kill( 'TERM', -$pid ) or kill( 'TERM', $pid );
  waitpid( $pid, 0 );
}

###
# run($resetAfterRun = 0)
# executes the command, and returns the result
#  @param
#    @var $resetAfterRun - bool - if it is 1 then the parameter array is reset after the end of the run
#  @return string - standard command output
sub run {
  my $self          = shift;
  my $resetAfterRun = shift;
  my $command       = $self->getCmd();
  my $out           = '';
  my $exit_code     = 0;
  my $error;
  my $command_safe = $self->password_remove($command);
  if ($debug) {
    $log = $self->get_logger();
    $log->info( "running: # " . $command_safe );
  }

  if ( defined( $self->{'password'} ) and !$self->has_pty() ) {
    $self->resetParams() if $resetAfterRun;
    return ( '', "perl-IO-Tty is not installed, install it by: yum install perl-IO-Tty\nRead more here: http://www.xormon.com/IO-Tty.htm\n" );
  }

  eval {
    my $act_time = localtime();
    local $SIG{'ALRM'} = sub { die "$act_time: I'm terminating the '$command_safe' command, it's been running longer than " . $self->getTimeout() . "s."; };
    alarm( $self->getTimeout() );
    if ( defined( $self->{'password'} ) ) {
      ( $out, $exit_code ) = $self->run_on_pty($command);
    }
    else {
      $out       = `$command`;
      $exit_code = $?;    # Gets a return code
    }
    if ($debug) {
      $log->info( "timemout: " . $self->getTimeout() );
      $log->info( &VrDump( $out, $command_safe, 0, 1, 1 ) );
    }
    alarm(0);
  };

  if ($@) {
    $self->kill_pty();
    $out   = '';
    $error = $@;
  }
  elsif ( $out =~ /Error Code\:/ ) {
    $error = $out;
    $out   = '';
    if ( $error =~ /Unable to validate the specified certificate./ ) {
      $error .= "uemcli command needs to accept the certificate! It must work without that...\n";
      $error .= "Follow this:\n https://xormon.com/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#UNITY\nSetting security level under root user\n";
    }
  }

  if ($resetAfterRun) {
    $self->resetParams();
  }

  return ( $out, $error );
}

1;

=pod

=head2 run($resetAfterRun = 0)

executes the command, and returns the result

=head3 param

=over 4

=item

C<resetAfterRun - bollean> - if it is 1 then the parameter array is reset after the end of the run

=back

=head3 return

C<string>  - standard command output

=cut
