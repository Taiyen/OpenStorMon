package SQLServer;

use strict;
use warnings;

use JSON;
use Data::Dumper;
use Digest::MD5 qw(md5 md5_hex md5_base64);
use lib "$FindBin::Bin/";

sub get_filepath_rrd_bpage {
  my $page = shift;
  my $server = shift;
  my $host = shift;
  my $type = get_type_from_page($page);
  get_filepath_rrd({type => $type, uuid => $server, id =>$host});
}

sub get_driver {
  my (%args)      = @_;
  my $driver_file = "$FindBin::Bin/sqlserver_driver.txt";

  unlink($driver_file) if ( $args{reset} );

  if ( open( my $fh, "<", $driver_file ) ) {
    my $cached = <$fh>;
    close($fh);
    if ( defined $cached ) {
      $cached =~ s/\s+$//;
      return $cached if ( $cached =~ /^\{.+\}$/ );
    }
  }

  my $driver = detect_driver();
  if ( $driver =~ /^\{/ && open( my $fh, ">", $driver_file ) ) {
    print $fh "$driver\n";
    close($fh);
  }
  return $driver;
}

sub detect_driver {
  my $odbc_inst = "/etc/odbcinst.ini";
  return "err-instne" unless ( -e $odbc_inst );

  open( my $fh, "<", $odbc_inst ) or return "err-instne";
  my @drivers;
  while ( my $line = <$fh> ) {
    next if ( $line =~ /^\s*[;#]/ );
    push( @drivers, $1 ) if ( $line =~ /^\s*\[\s*([^\]]+?)\s*\]\s*$/ );
  }
  close($fh);

  my ($msodbc) = sort { ( $b =~ /(\d+)/ )[0] <=> ( $a =~ /(\d+)/ )[0] } grep { /^ODBC Driver \d+ for SQL Server$/i } @drivers;
  my ($freetds) = grep { /FreeTDS/i } @drivers;
  my $driver = $msodbc // $freetds;

  return defined $driver ? "{$driver}" : "err-driverne";
}

sub isdigit {
  my $digit = shift;

  my $digit_work = $digit;
  $digit_work =~ s/[0-9]//g;
  $digit_work =~ s/\.//;
  #$digit_work =~ s/\-//;

  if ( length($digit_work) == 0 ) {
    # is a number
    return 1;
  }

  return 0;
} ## end sub isdigit

sub basename {
  my $full      = shift;
  my $separator = shift;
  my $out = "";
  #my $length = length($full);
  if(defined $separator and defined $full and  index($full, $separator) != -1){
    $out = substr($full, length($full) - index(reverse($full), $separator), length($full));
    return $out;
  }
  return $full;
}

sub md5_string {
  my $data = shift;
  my $out = md5_hex($data);

  return $out;
}


1;