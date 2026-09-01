package TestTask;

use strict;
use warnings;

use parent 'Task';

use Test;
use IBMTSM;

# TestTask class to handle 'test' tasks
# This class extends the Task base class

# The execute method for the TestTask
# It handles the specific logic for testing connections
sub execute {
    my ($self) = @_;
    my $cfg = $self->{data}->{data};
    my $test = Test->new($self->{client});

    $self->log("Task '$self->{data}->{task}' for " . $self->{data}->{data}->{hostalias} . " successfuly started.");

    my $hostcfg_id    = $cfg->{hostcfg_id};
    my $host_alias    = $cfg->{hostalias};
    my $ip            = $cfg->{sshHost};
    my $port          = $cfg->{sshPort};
    my $user          = $cfg->{sshUsername};
    my $password      = defined $cfg->{sshPassword} ? $cfg->{sshPassword} : "";
    my $dsmadmcuser   = $cfg->{dsmadmcUsername};
    my $dsmadmcpass   = $cfg->{dsmadmcPassword};
    my $stanza        = $cfg->{stanza};

    my @rows;
    my ($code, $text) = Xormon::conntest_tcp($ip, $port);
    $test->addSection("Host network connection", $code, $text);
    if ($code == 0){
      return $test->stop();
    }
    my $ssh_connect;
    if ($cfg->{'isKeyFile'} == 1 && defined $cfg->{'sshKeyFile'} && $cfg->{'sshKeyFile'} ne "") {
      $ssh_connect = Xormon::openssh_new_keyfile( $ip, $port, $user, 30, $cfg->{'sshKeyFile'} );
    } elsif ($password ne "") {
      $ssh_connect = Xormon::openssh_new( $ip, $port, $user, 30, $password );
    }
    if (!defined $ssh_connect || $ssh_connect =~ m/^Error|^ERROR/ ) {
      push(@rows, $ssh_connect);
      $test->addSection("SSH connection", 0, $ssh_connect);
      IBMTSM::close_session($ssh_connect);
      return $test->stop();
    }
    my $cmd = qq(dsmadmc -errorlogname=/tmp/xormon-dsmerror.log -se=$stanza -id=$dsmadmcuser -pass=$dsmadmcpass -noconfirm -dataonly=yes -COMMAdelimited "select stgpool_name as label,maxscratch,numscratchused,pct_utilized,est_capacity_mb*1024*1024 as capacity,dedup_space_saved_mb*1024*1024 as dedup_space_saved,comp_space_saved_mb*1024*1024 as comp_space_saved from stgpools");
    my %result = %{ IBMTSM::run_ssh($ssh_connect, $cmd)};
    if (defined $result{errors} and defined $result{errors}[0]) {
      for my $error (@{$result{errors}}){
        push(@rows, "Command for pool data returned an error $error");
      }
      $test->addSection("Data test", 0, \@rows);
      IBMTSM::close_session($ssh_connect);
      return $test->stop();
    }else {
      $test->addSection("Data test", 1, "Data OK");
    }
    print "Closing connection";
    IBMTSM::close_session($ssh_connect);

    # STOP test
    $test->stop();

    # Unnecessary $test stop, do same
    $self->shutdown();

    # Log
    $self->log("Task '$self->{data}->{task}' for " . $self->{data}->{data}->{hostalias} . " is done.");
}

1;
