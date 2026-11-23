#!/usr/bin/env bash
set -euo pipefail
repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
fixture=$(mktemp -d "${TMPDIR:-/tmp}/openstormon-env-test.XXXXXXXX")
trap 'rm -rf -- "$fixture"' EXIT
mkdir -p "$fixture/scripts" "$fixture/deployment" "$fixture/bin" "$fixture/tmp"
cp "$repo_root/scripts/validate-compose.sh" "$fixture/scripts/"
cp "$repo_root/deployment/compose.yml" "$repo_root/deployment/.env.example" "$fixture/deployment/"
cat > "$fixture/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == compose ]]
shift
project_dir='' env_file='' compose_file=''
while (($#)); do
  case "$1" in
    --project-name) [[ "$2" == openstormon-config-check ]]; shift 2 ;;
    --project-directory) project_dir=$2; shift 2 ;;
    --env-file) env_file=$2; shift 2 ;;
    -f) compose_file=$2; shift 2 ;;
    config) shift ;;
    --quiet) shift ;;
    *) exit 91 ;;
  esac
done
[[ "$project_dir" == "$TMPDIR"/openstormon-compose-check.* ]]
[[ "$env_file" == "$project_dir/.env" ]]
[[ "$compose_file" == "$project_dir/compose.yml" ]]
cmp "$env_file" "$FIXTURE/deployment/.env.example"
cmp "$compose_file" "$FIXTURE/deployment/compose.yml"
[[ "${FORCE_FAILURE:-0}" == 0 ]] || exit 42
STUB
chmod +x "$fixture/bin/docker"
export FIXTURE="$fixture" TMPDIR="$fixture/tmp"
export PATH="$fixture/bin:$PATH"
for existing in yes no; do
  for failure in 0 1; do
    rm -f "$fixture/deployment/.env"
    if [[ "$existing" == yes ]]; then
      printf 'DO_NOT_TOUCH=fake-test-secret\n' > "$fixture/deployment/.env"
      chmod 600 "$fixture/deployment/.env"
      cp -p "$fixture/deployment/.env" "$fixture/sentinel"
      original_mode=$(stat -c '%a' "$fixture/deployment/.env")
    fi
    status=0
    FORCE_FAILURE="$failure" bash "$fixture/scripts/validate-compose.sh" || status=$?
    if [[ "$failure" == 0 ]]; then [[ "$status" == 0 ]]; else [[ "$status" == 42 ]]; fi
    if [[ "$existing" == yes ]]; then
      cmp "$fixture/sentinel" "$fixture/deployment/.env"
      [[ $(stat -c '%a' "$fixture/deployment/.env") == "$original_mode" ]]
    else
      [[ ! -e "$fixture/deployment/.env" ]]
    fi
    [[ -z $(find "$fixture/tmp" -mindepth 1 -print -quit) ]]
  done
done
echo 'PASS: existing/absent .env and success/failure paths preserve deployment inputs'
