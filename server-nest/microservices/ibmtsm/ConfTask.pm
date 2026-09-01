package ConfTask;

use strict;
use warnings;

use parent 'BaseCollectTask';
use IBMTSM;

# ConfTask - 'conf' task for IBM TSM microservice.
# Lifecycle handled by BaseCollectTask; this class only declares
# the hw_type and the collector to invoke.
#
# Note: existing 'package' declaration preserved as-is - this refactor
# does not change package names of existing files.

sub hw_type { 'ibmtsm' }

sub collect_data {
    my ($self, $xormon, $cfg) = @_;
    return IBMTSM::collect_conf($xormon, $cfg);
}

1;
