package FetchTask;

use strict;
use warnings;

use parent 'BaseCollectTask';
use IBMTSM;

# FetchTask - 'fetch' task for IBM TSM microservice.
# Lifecycle handled by BaseCollectTask; this class only declares
# the hw_type and the collector to invoke.

sub hw_type { 'ibmtsm' }

sub collect_data {
    my ($self, $xormon, $cfg) = @_;
    return IBMTSM::collect_data($xormon, $cfg);
}

1;
