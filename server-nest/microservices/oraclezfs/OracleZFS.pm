package OracleZFS;

use strict;
use warnings;

use JSON;
use Data::Dumper;
use Digest::MD5 qw(md5 md5_hex md5_base64);



sub md5_string {
  my $data = shift;
  my $out = md5_hex($data);

  return $out;
}
1;