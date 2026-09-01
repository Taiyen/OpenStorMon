package FetchTask;

use strict;
use warnings;

use parent 'BaseCollectTask';
use METRONODE;

# FetchTask - 'fetch' task for Metronode microservice.
# Lifecycle handled by BaseCollectTask; this class only declares
# the hw_type and the collector to invoke.

sub hw_type { 'metronode' }

sub collect_data {
    my ($self, $xormon, $cfg) = @_;
    local $SIG{CHLD} = 'DEFAULT'; ### execute_in_shell: waitpid: No child processes
    return METRONODE::collect_data($xormon, $cfg);
}

1;
