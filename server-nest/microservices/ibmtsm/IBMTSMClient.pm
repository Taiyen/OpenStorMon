package IBMTSMClient;

use strict;
use warnings;
use JSON;
use Xormon;

use parent 'Client';

# Reads the whole task message (Xormon::recvTask) instead of the single 2048-byte recv in the
# shared Client, which is still used unchanged by metronode, vplex and synology.
sub recv_data {
    my ($self) = @_;
    my $data = Xormon::recvTask($self->{client});
    # The backend sends UTF-8 bytes: decode_json() turns them into characters.
    return decode_json($data);
}

1;
