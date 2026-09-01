
// sub openssh_new {
//   my ( $host, $port, $user, $timeout, $passwd, $ctl_dir ) = @_;
//   my $ssh                                                 = "";
//   if( !defined $ctl_dir ) {
//     $ctl_dir = "";
//   }
//   my $error = "";
//   require Net::OpenSSH;

//   eval {
//     #Set alarm
//     my $act_time       = localtime();
//     local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
//     alarm($timeout);
//     $password = $passwd;
//     if( !defined($ctl_dir) || $ctl_dir eq '' ) {
//       $ctl_dir = tempdir('CLEANUP' => 1); # It must be there because of : too long for Unix domain socket
//     }
//     $ssh = Net::OpenSSH->new(
//       $host, 'user'   => $user, 'strict_mode' => 0, 'ctl_dir' => $ctl_dir,
//       'master_opts'   => [
//         '-q', '-o' => 'NumberOfPasswordPrompts=1',
//         '-p'       => $port,
//         '-o'       => 'StrictHostKeyChecking=no',
//         '-o'       => 'ConnectTimeout=80',
//         '-o'       => 'PreferredAuthentications=keyboard-interactive,password',
//       ],
//       'login_handler' => \&mi_login_handler,
//     );
//     if( $ssh->error ) {

//       #print STDERR ("Error: Unable to connect to remote machine. ".$ssh->error."\n");
//       #error("Error: Unable to connect to remote machine " . $ssh->error);
//       my $error_local                            = $ssh->error;
//       if( !defined $error_local ) { $error_local = ""; }
//       $error                                     = "Error: Unable to connect to remote machine $error_local";
//     }
//     alarm(0);
//   };
//   if( $@ ) {
//     if( $@ =~ /died in SIG ALRM/ ) {
//       return "Error command: ssh login timed out after : $timeout seconds";
//     }
//     return "Error command: ssh login failed $ssh $@";
//   }
//   if( defined $error && $error ne "" ) {
//     return $error;
//   }
//   return $ssh;
// }

// sub mi_login_handler {
//   my ( $ssh, $pty, $data ) = @_;

//   # print "custom login handler called!";
//   my $read = sysread($pty, ${$data}, 1024, length ${$data});
//   if( $read ) {

//     # print "buffer: >$$data<\n";
//     if( ${$data} =~ s/.*://s ) {
//       print $pty "$password\n";
//       return 1;
//     }
//   }
//   return 0;
// }

// sub openssh_disconnect {
//   my ( $ssh, $timeout ) = @_;
//   require Net::OpenSSH;

//   my $async = 0;
//   my $rc    = 0;
//   eval {
//     #Set alarm
//     my $act_time       = localtime();
//     local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
//     alarm($timeout);
//     my $pid;
//     $ssh->disconnect($async);
//     if( $ssh->error ) {
//       if( $ssh->error =~ /aborted/ ) { # async==0 -> aborted
//         #print STDERR ("openssh_disconnect: ".$ssh->error."\n");
//         $rc = 1;
//       } elsif( $ssh->error =~ /exit/ ) { # async==0 -> exit
//         #print STDERR ("openssh_disconnect: ".$ssh->error."\n");
//         $rc = 1;
//       } else {
//         #print STDERR ("Error: openssh_disconnect failed. ".$ssh->error."\n");
//         $rc = 0;
//       }
//     }
//     alarm(0);
//   };
//   if( $@ ) {
//     if( $@ =~ /died in SIG ALRM/ ) {
//       my $act_time = localtime();

//       #print STDERR "Error: Session clossing on timed out after : $timeout seconds\n";
//       return 0;
//     }

//     #print STDERR "Error: ".$@."\n";
//     return 0;
//   }
//   return $rc;
// }

// sub openssh_runcmd {
//   my ( $ssh, $cmd, $timeout, $type_data, $st_type ) = ( shift, shift, shift, shift, shift );
//   require Net::OpenSSH;

//   my $data = {};
//   my @data = ();
//   eval {
//     #Set alarm
//     my $act_time       = localtime();
//     local $SIG{'ALRM'} = sub { die "$act_time: died in SIG ALRM"; };
//     alarm($timeout);
//     if( $cmd =~ /^scp,/ ) {
//       my %param;
//       my ( undef, $remote_file, $local_file ) = split(",", $cmd);
//       $data                                   = $ssh->scp_get(\%param, $remote_file, $local_file);
//     } else {
//       if( defined $type_data && $type_data eq "ARRAY" ) {

//         #{stderr_discard => 0},
//         @data = $ssh->capture({'stderr_discard' => 1}, $cmd);
//       } else {
//         if( !defined $st_type ) { $data = $ssh->capture({'stderr_discard' => 1},
//                                                         $cmd); } elsif( $st_type eq "MACROSAN" ) { $data = $ssh->capture({
//           'stderr_discard' =>
//           1,
//           'stdin_data'     =>
//           $cmd}); }
//       }
//     }
//     alarm(0);
//   };
//   if( $@ ) {
//     if( $@ =~ /died in SIG ALRM/ ) {
//       my $act_time = localtime();
//       if( defined $type_data && $type_data eq "ARRAY" ) {
//         return "(Error command: $cmd timed out after : $timeout seconds)";
//       } else {
//         return "Error command: $cmd timed out after : $timeout seconds";
//       }
//     }
//     if( defined $type_data && $type_data eq "ARRAY" ) {
//       my $scal = join("", @data);
//       return "(Error command: $cmd : $scal\n)";
//     } else {
//       my @output = %{$data};
//       my $scal   = join("", @output);
//       return "Error command: $cmd : $scal\n";
//     }
//   }
//   if( defined $type_data && $type_data eq "ARRAY" ) {
//     return @data;
//   }
//   return $data;
// }