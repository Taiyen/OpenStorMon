package FetchTask;

use strict;
use warnings;

use parent 'BaseCollectTask';
use SYNOLOGY;

# FetchTask - 'fetch' task for Synology microservice.
# Lifecycle handled by BaseCollectTask; this class only declares
# the hw_type and the collector to invoke.

sub hw_type { 'synology' }

sub collect_data {
    my ($self, $xormon, $cfg) = @_;
    return SYNOLOGY::collect_data($xormon, $cfg);
}

1;
