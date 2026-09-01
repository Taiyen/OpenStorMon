#!/bin/bash

# Nutanix Old vs New comparison test runner
#
# Usage:
#   ./tests/run_comparison.sh                         # capture + test all
#   ./tests/run_comparison.sh --capture-only           # just capture API data
#   ./tests/run_comparison.sh --test-only              # just run tests on existing fixtures
#   ./tests/run_comparison.sh --types central,element  # specific types only
#   ./tests/run_comparison.sh --env path/to/.env       # custom env file
#
# Run from: server-nest/microservices/nutanix/

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Add local CPAN modules if available
PERL_LOCAL="$(cd "$BASE_DIR/../../../.perl-local/lib/perl5" 2>/dev/null && pwd)" || true
if [[ -n "$PERL_LOCAL" ]]; then
    export PERL5LIB="${PERL_LOCAL}${PERL5LIB:+:$PERL5LIB}"
fi

# Defaults
ENV_FILE="$SCRIPT_DIR/.env.test"
CAPTURE_ONLY=0
TEST_ONLY=0
TYPES_FILTER=""

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --capture-only)
            CAPTURE_ONLY=1
            shift
            ;;
        --test-only)
            TEST_ONLY=1
            shift
            ;;
        --env)
            ENV_FILE="$2"
            shift 2
            ;;
        --types)
            TYPES_FILTER="$2"
            shift 2
            ;;
        -h|--help)
            echo "Usage: $0 [--env FILE] [--capture-only] [--test-only] [--types TYPE1,TYPE2]"
            echo ""
            echo "Options:"
            echo "  --env FILE       Path to .env file (default: tests/.env.test)"
            echo "  --capture-only   Only capture API data, don't run tests"
            echo "  --test-only      Only run tests on existing fixtures"
            echo "  --types LIST     Comma-separated types to test (default: all defined)"
            echo ""
            echo "Types: CENTRAL, ELEMENT, ELEMENT_OLD, CENTRAL_V4"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Check env file
if [[ ! -f "$ENV_FILE" ]]; then
    echo "ERROR: Env file not found: $ENV_FILE"
    echo "Create it from the example:"
    echo "  cp $SCRIPT_DIR/.env.test.example $SCRIPT_DIR/.env.test"
    exit 1
fi

# Load env file
set -a
source "$ENV_FILE"
set +a

# Define test machine prefixes
ALL_PREFIXES=(CENTRAL ELEMENT ELEMENT_OLD CENTRAL_V4)

# Filter if --types specified
if [[ -n "$TYPES_FILTER" ]]; then
    IFS=',' read -ra FILTER_ARRAY <<< "$TYPES_FILTER"
    PREFIXES=()
    for filter in "${FILTER_ARRAY[@]}"; do
        # Normalize: uppercase and replace - with _
        normalized=$(echo "$filter" | tr '[:lower:]-' '[:upper:]_')
        PREFIXES+=("$normalized")
    done
else
    PREFIXES=("${ALL_PREFIXES[@]}")
fi

echo "======================================"
echo "  Nutanix Comparison Test Runner"
echo "======================================"
echo ""
echo "Env file: $ENV_FILE"
echo "Types: ${PREFIXES[*]}"
echo "Mode: $(if [[ $CAPTURE_ONLY -eq 1 ]]; then echo 'capture-only'; elif [[ $TEST_ONLY -eq 1 ]]; then echo 'test-only'; else echo 'capture + test'; fi)"
echo ""

TOTAL=0
PASSED=0
SKIPPED=0
FAILED=0

for PREFIX in "${PREFIXES[@]}"; do
    HOST_VAR="${PREFIX}_HOST"
    PORT_VAR="${PREFIX}_PORT"
    USER_VAR="${PREFIX}_USER"
    PASS_VAR="${PREFIX}_PASS"
    TYPE_VAR="${PREFIX}_TYPE"

    HOST="${!HOST_VAR:-}"
    PORT="${!PORT_VAR:-9440}"
    USER="${!USER_VAR:-}"
    PASS="${!PASS_VAR:-}"
    TYPE="${!TYPE_VAR:-}"

    if [[ -z "$HOST" ]]; then
        echo "--- $PREFIX: SKIPPED (no host defined) ---"
        SKIPPED=$((SKIPPED + 1))
        continue
    fi

    if [[ -z "$TYPE" ]]; then
        echo "--- $PREFIX: SKIPPED (no type defined) ---"
        SKIPPED=$((SKIPPED + 1))
        continue
    fi

    TOTAL=$((TOTAL + 1))
    FIXTURES_DIR="$SCRIPT_DIR/fixtures/$TYPE"

    echo "======================================"
    echo "  $PREFIX ($TYPE) — $HOST:$PORT"
    echo "======================================"

    # Phase 1: Capture
    if [[ $TEST_ONLY -eq 0 ]]; then
        echo ""
        echo "--- Phase 1: Capturing API data ---"
        echo ""

        if perl "$SCRIPT_DIR/capture_api.pl" \
            --host "$HOST" \
            --port "$PORT" \
            --user "$USER" \
            --pass "$PASS" \
            --type "$TYPE" \
            --output "$FIXTURES_DIR"; then
            echo ""
            echo "Capture: OK"
        else
            echo ""
            echo "Capture: FAILED"
            FAILED=$((FAILED + 1))
            continue
        fi
    fi

    # Phase 2: Test
    if [[ $CAPTURE_ONLY -eq 0 ]]; then
        echo ""
        echo "--- Phase 2: Running comparison test ---"
        echo ""

        if [[ ! -d "$FIXTURES_DIR" ]]; then
            echo "ERROR: Fixtures directory does not exist: $FIXTURES_DIR"
            echo "Run with --capture-only first."
            FAILED=$((FAILED + 1))
            continue
        fi

        if NUTANIX_FIXTURES="$FIXTURES_DIR" \
           perl -I"$BASE_DIR" \
                -I"$BASE_DIR/../../../perl-modules" \
                -I"$SCRIPT_DIR" \
                "$SCRIPT_DIR/comparison_test.t"; then
            echo ""
            echo "Test: PASSED"
            PASSED=$((PASSED + 1))
        else
            echo ""
            echo "Test: FAILED"
            FAILED=$((FAILED + 1))
        fi
    else
        PASSED=$((PASSED + 1))
    fi

    echo ""
done

# Phase 3: Cross-API comparison (central vs central_v4)
CROSS_V3="$SCRIPT_DIR/fixtures/central"
CROSS_V4="$SCRIPT_DIR/fixtures/central_v4"

if [[ $CAPTURE_ONLY -eq 0 && -d "$CROSS_V3" && -d "$CROSS_V4" ]]; then
    echo "======================================"
    echo "  Cross-API: central (v3) vs central_v4 (v4)"
    echo "======================================"
    echo ""

    if NUTANIX_FIXTURES_V3="$CROSS_V3" \
       NUTANIX_FIXTURES_V4="$CROSS_V4" \
       perl -I"$BASE_DIR" \
            -I"$BASE_DIR/../../../perl-modules" \
            -I"$SCRIPT_DIR" \
            "$SCRIPT_DIR/cross_api_test.t"; then
        echo ""
        echo "Cross-API: PASSED"
    else
        echo ""
        echo "Cross-API: FAILED"
        FAILED=$((FAILED + 1))
    fi
    echo ""
fi

# Summary
echo "======================================"
echo "  Summary"
echo "======================================"
echo "  Total:   $TOTAL"
echo "  Passed:  $PASSED"
echo "  Failed:  $FAILED"
echo "  Skipped: $SKIPPED"
echo "======================================"

if [[ $FAILED -gt 0 ]]; then
    exit 1
fi

exit 0
