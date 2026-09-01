package FetchTask;

use strict;
use warnings;

use parent 'BaseCollectTask';
use VPLEX;

# FetchTask - 'fetch' task for VPLEX microservice.
# Lifecycle handled by BaseCollectTask; this class only declares
# the hw_type and the collector to invoke.

sub hw_type { 'vplex' }

sub collect_data {
    my ($self, $xormon, $cfg) = @_;
    local $SIG{CHLD} = 'DEFAULT'; ### execute_in_shell: waitpid: No child processes
    return VPLEX::collect_data($xormon, $cfg);
}

1;
