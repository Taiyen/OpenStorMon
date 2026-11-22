package nutanix_async;

# Shared sender for the asynchronous performance requests.
#
# Prism Central limits the v4 stats API with a token bucket rather than a cap
# on open connections: firing nine vdisk requests at once lets three or four
# through, while a two second pause lets another two pass. Sending everything
# in one burst therefore guarantees a few 429s per cycle no matter how low the
# concurrency is. So on v4 the requests go out in small waves with a pause in
# between, and whatever still comes back rate-limited is retried with backoff.
#
# Pacing is NOT free and must not be the default: it costs wave_pause/wave_size
# seconds per request no matter how fast the device answers. A Prism Element
# cluster on the v1 API needs three stats requests per VM and is not rate
# limited at all, so a fleet with ~4000 requests per cycle spent over half an
# hour per cycle sleeping and stopped fitting into its collection interval.
# Therefore: pace only where the token bucket exists (v4, via paced => 1), and
# otherwise start unpaced and switch over for the rest of the run as soon as a
# device actually answers 429.
#
# The retry matters more than the pacing: a dropped stats request used to leave
# a permanent hole in the graph, because the collector advanced its stored
# timestamp whether or not the data had arrived.

use strict;
use warnings;
use HTTP::Date ();

# Requests sent before pausing for the bucket to refill. Only used while
# pacing is on.
our $WAVE_SIZE = 2;

# Seconds between two waves.
our $WAVE_PAUSE = 1;

# Set for the rest of the process once any device has answered 429, so the
# phases that follow pace from their first wave instead of rediscovering the
# limit. One fetch runs in its own process, so this never leaks between cycles.
our $PACING_ARMED = 0;

# How many times a rate-limited request is retried before it is given up on.
our $MAX_ROUNDS = 4;

# Bounds for a Retry-After the device sends us, so a bogus value can neither
# busy-loop nor stall the whole cycle.
our $RETRY_AFTER_MIN = 1;
our $RETRY_AFTER_MAX = 30;

# Turn pacing on for the rest of this process. Called as soon as a device
# answers 429, and by the callers that know their API is rate limited.
sub arm_pacing {
    $PACING_ARMED = 1;
    return;
}

# Only for tests, which must not inherit the flag from an earlier case.
sub reset_pacing {
    $PACING_ARMED = 0;
    return;
}

sub pacing_armed {
    return $PACING_ARMED;
}

# Send prepared HTTP::Request objects through HTTP::Async, retrying whatever
# comes back rate-limited.
#
# Arguments (hashref):
#   async        HTTP::Async instance to send through
#   requests     arrayref of prepared requests
#   label        prefix for the log lines, e.g. '[VM]'
#   on_response  coderef called with every response that is not rate-limited;
#                it owns error logging and returns true when it stored data
#   log_info     / log_error  coderefs taking one message
#   paced        true when the API this talks to is known to rate-limit by
#                request rate (v4). Requests then go out in waves from the
#                start. Otherwise the first round is one burst, limited only by
#                the slots of the HTTP::Async instance, and pacing turns on for
#                the remaining rounds if a 429 actually arrives.
#   lead_pause   seconds to wait before the first wave (the phase running
#                before us has usually just drained the bucket). Ignored while
#                not pacing -- there is no bucket to wait for.
#   wave_size / wave_pause / max_rounds  override the defaults above
#
# Returns a hashref: processed (responses the callback accepted) and
# failed_requests (still rate-limited when the rounds ran out).
sub send_paced {
    my ($args) = @_;

    my $async       = $args->{async};
    my $label       = $args->{label} // '[stats]';
    my $on_response = $args->{on_response};
    my $log_info    = $args->{log_info}  // sub { };
    my $log_error   = $args->{log_error} // sub { };
    my $wave_size   = $args->{wave_size}  // $WAVE_SIZE;
    my $wave_pause  = $args->{wave_pause} // $WAVE_PAUSE;
    my $max_rounds  = $args->{max_rounds} // $MAX_ROUNDS;
    my $lead_pause  = $args->{lead_pause} // 0;

    my $paced = ($args->{paced} || $PACING_ARMED) ? 1 : 0;

    my @queue = @{ $args->{requests} // [] };

    if (!@queue) {
        return { processed => 0, failed_requests => [] };
    }

    sleep($lead_pause) if $paced && $lead_pause;

    my $processed = 0;
    my $retry_after;
    my $round = 1;

    while (@queue && $round <= $max_rounds) {
        if ($round > 1) {
            my $backoff = $retry_after // 2 ** ($round - 1);
            $log_info->("$label retrying " . scalar(@queue) . " rate-limited request(s) in ${backoff}s (round $round/$max_rounds)");
            sleep($backoff);
        }

        $retry_after = undef;
        my @rate_limited;

        while (@queue) {
            # Unpaced: hand the whole batch over at once and let HTTP::Async
            # keep its slots busy, the way this collector worked before pacing
            # existed. Paced: one wave, then wait for the bucket to refill.
            my @wave = splice(@queue, 0, $paced ? $wave_size : scalar(@queue));
            last if !@wave;

            $async->add(@wave);

            while (my $response = $async->wait_for_next_response) {
                if (is_rate_limited($response)) {
                    push @rate_limited, $response->request;

                    if (!$paced) {
                        $log_info->("$label device is rate limiting, pacing the remaining requests");
                        $paced = 1;
                    }
                    arm_pacing();

                    my $hint = retry_after_seconds($response);
                    if (defined $hint && (!defined $retry_after || $hint > $retry_after)) {
                        $retry_after = $hint;
                        $log_info->("$label device asked for Retry-After ${hint}s");
                    }
                    next;
                }

                $processed++ if $on_response->($response);
            }

            sleep($wave_pause) if $paced && @queue && $wave_pause;
        }

        @queue = @rate_limited;
        $round++;
    }

    if (@queue) {
        $log_error->("$label " . scalar(@queue) . " request(s) still rate-limited after $max_rounds rounds; their stats are skipped this cycle");
    }

    return { processed => $processed, failed_requests => \@queue };
}

# HTTP 429, or the Nutanix PLAT-10003 / RATE_LIMIT body some versions return
# with a different status.
sub is_rate_limited {
    my ($response) = @_;

    return 1 if ($response->code // 0) == 429;

    my $content = $response->content // '';
    return 1 if $content =~ /RATE_LIMIT|PLAT-10003|TOO MANY REQUESTS/i;

    return 0;
}

# A response worth asking for again. A permanent 4xx (a VM deleted between the
# configuration and the stats call answers 404) must not hold the collection
# watermark back, or it would pin it at the backfill floor forever.
sub is_retriable {
    my ($response) = @_;

    my $code = $response->code // 0;

    return 1 if $code == 0;        # transport error / timeout from HTTP::Async
    return 1 if $code == 408;
    return 1 if $code == 429;
    return 1 if $code >= 500;

    return 0;
}

# Retry-After as a number of seconds, whether the device sends a delta or an
# HTTP date. Returns undef when the header is missing or unusable, which is the
# normal case -- the caller then falls back to exponential backoff.
sub retry_after_seconds {
    my ($response) = @_;

    my $value = $response->header('Retry-After');
    return undef if !defined $value || !length $value;

    my $seconds;
    if ($value =~ /^\s*(\d+)\s*$/) {
        $seconds = $1;
    }
    else {
        my $when = HTTP::Date::str2time($value);
        return undef if !defined $when;
        $seconds = $when - time();
    }

    return undef if $seconds <= 0;

    $seconds = $RETRY_AFTER_MIN if $seconds < $RETRY_AFTER_MIN;
    $seconds = $RETRY_AFTER_MAX if $seconds > $RETRY_AFTER_MAX;

    return $seconds;
}

1;
