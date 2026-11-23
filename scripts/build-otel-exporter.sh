#!/usr/bin/env bash
# Recreate the Go bindings omitted from XorMon's 2.4.30 source archive.
set -euo pipefail
[[ $# == 1 ]] || { echo 'Usage: build-otel-exporter.sh OUTPUT_BINARY' >&2; exit 2; }
output=$(realpath -m -- "$1")
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cp -a "$root/server-nest/src/otel-exporter/." "$work/"
cd "$work"
command -v protoc >/dev/null
protoc --version
GOBIN="$work/tools" go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.12
export PATH="$work/tools:$PATH"
proto_root=opentelemetry/proto
paths=(common/v1/common.proto resource/v1/resource.proto metrics/v1/metrics.proto collector/metrics/v1/metrics_service.proto)
mappings=()
for proto in "${paths[@]}"; do
  mappings+=("--go_opt=M$proto_root/$proto=otel-exporter/internal/otlppb/${proto%/*}")
done
protoc -I otel-proto --go_out=. --go_opt=module=otel-exporter "${mappings[@]}" "${paths[@]/#/$proto_root/}"
go test -mod=readonly ./...
go build -mod=readonly -trimpath -o "$output" .
