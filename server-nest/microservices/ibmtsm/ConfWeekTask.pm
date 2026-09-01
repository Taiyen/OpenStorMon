package ConfWeekTask;

use strict;
use warnings;

use parent 'BaseCollectTask';
use IBMTSM;

# ConfWeekTask - weekly 'conf' variant for IBM TSM microservice.
# Lifecycle handled by BaseCollectTask; this class only declares
# the hw_type and the collector to invoke (with the 'week' mode).

sub hw_type { 'ibmtsm' }

sub collect_data {
    my ($self, $xormon, $cfg) = @_;
    return IBMTSM::collect_conf($xormon, $cfg, 'week');
}

1;
