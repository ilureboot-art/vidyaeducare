#!/usr/bin/env bash
set -euo pipefail
baseline=19847fea0b6522b93b3149b33d9057346148751f
prior=build-2026-12-08-003
parent=projects/vidyaeducare/locations/us-central1/backends/studio
api=https://firebaseapphosting.googleapis.com/v1beta/$parent
site=https://studio--vidyaeducare.us-central1.hosted.app
rules=https://firebaserules.googleapis.com/v1/projects/vidyaeducare/releases/cloud.firestore/vidyaeducaredatabase
runtime=https://run.googleapis.com/v2/projects/vidyaeducare/locations/us-central1/services/studio
sha=$(git rev-parse HEAD)
[[ "$sha" == "$GITHUB_SHA" && $(git rev-parse HEAD:src) == 016148f772f0007e50e1a7143c007ab6db8de5c1 ]]
git diff --exit-code --quiet "$baseline" HEAD -- . ':!src' ':!.github/workflows/ipr-02.yml' ':!scripts/ipr02-cloud.sh' ':!scripts/ipr02-smoke.sh' ':!scripts/ipr02-runtime-test.sh'
get() { curl --retry 2 --max-time 40 -fsS -H "Authorization: Bearer $(gcloud auth print-access-token)" "$1"; }
post() {
  local response
  response=$(curl --max-time 60 -sS -H "Authorization: Bearer $(gcloud auth print-access-token)" -H 'Content-Type: application/json' -d "$2" "$1")
  jq -ec 'if .error then (.error|{code,status,message}|tostring|error) else {name,permissions} end' <<<"$response"
}
check_rules() {
  get "$rules" | jq -ec '{rulesetName} | select(.rulesetName=="projects/vidyaeducare/rulesets/2d9ef01c-d201-4cb7-8b22-77f0ec743047")'
}
check_runtime() {
  get "$runtime" | jq -ec --arg id "$1" --arg version "$version" '
    {revision:[.trafficStatuses[] | select(.percent==100) | .revision],serviceAccount:.template.serviceAccount,
     gemini:[.template.containers[].env[]? | select(.name=="GEMINI_API_KEY") | .valueSource.secretKeyRef | select((.secret|split("/")|last)=="GEMINI_API_KEY") | .version],
     expiry:any(.template.containers[].env[]?; .name=="ENABLE_QUIZCLASH_EXPIRY_SCHEDULER" and .value=="1")} |
    select(.serviceAccount=="firebase-app-hosting-compute@vidyaeducare.iam.gserviceaccount.com" and (.expiry|not) and (.gemini==[$version] or .gemini==["latest"]) and (.revision|length)==1 and (.revision[0]|length)>0)'
}
traffic() {
  get "$api/traffic" | jq -er 'select(.reconciling!=true and (.current.splits|length)==1 and .current.splits[0].percent==100) | .current.splits[0].build|split("/")|last'
}
version=$(get https://secretmanager.googleapis.com/v1/projects/vidyaeducare/secrets/GEMINI_API_KEY/versions/latest | jq -er 'select(.state=="ENABLED")|.name|split("/")|last')
echo "Enabled Gemini version $version"
check_rules
get https://firestore.googleapis.com/v1/projects/vidyaeducare/databases/vidyaeducaredatabase | jq -e '.name=="projects/vidyaeducare/databases/vidyaeducaredatabase"'
get "$api/builds/$prior" | jq -ec --arg base "$baseline" '{state,sha:.source.codebase.hash}|select(.state=="READY" and .sha==$base)'
post https://cloudresourcemanager.googleapis.com/v1/projects/vidyaeducare:testIamPermissions '{"permissions":["firebaseapphosting.rollouts.create","firebaseapphosting.builds.create"]}' | jq -e '.permissions|length==2'
active=$(traffic)
echo "Serving $active at 100%"
check_runtime "$active"
curl -fsS -o /dev/null --max-time 30 "$site/"
if [[ "$active" != "$prior" ]]; then
  get "$api/builds/$active" | jq -e --arg sha "$sha" '.state=="READY" and .source.codebase.hash==$sha'
  bash scripts/ipr02-smoke.sh "$site"
  exit 0
fi
[[ "$1" == deploy ]] || exit 0
[[ "$GITHUB_REF" == refs/heads/main && $(git ls-remote origin refs/heads/main | cut -f1) == "$sha" ]]
id=ipr02-${sha:0:12}
wait_for() {
  local resource=$1 expected=$2 state
  for attempt in {1..100}; do
    state=$(get "$api/$resource" | jq -r .state) || state=WAIT
    echo "$resource $state"
    [[ $state != FAILED && $state != CANCELLED && $state != SKIPPED ]] || return 1
    [[ $state =~ $expected ]] && return 0
    sleep 10
  done
  return 1
}
rollout() {
  post "$api/rollouts?rolloutId=$1" "{\"build\":\"$parent/builds/$2\"}"
  wait_for "rollouts/$1" '^SUCCEEDED$'
}
post "$api/builds?buildId=$id" "{\"source\":{\"codebase\":{\"commit\":\"$sha\"}}}"
wait_for "builds/$id" '^(BUILT|READY)$'
get "$api/builds/$id" | jq -ec --arg sha "$sha" '{state,sha:.source.codebase.hash}|select(.sha==$sha)'
[[ $(traffic) == "$prior" && $(git ls-remote origin refs/heads/main | cut -f1) == "$sha" ]]
check_rules
recover() {
  trap - ERR
  if [[ $(traffic) == "$id" ]]; then
    rollout "rollback-$id" "$prior"
    [[ $(traffic) == "$prior" ]]
  fi
  exit 1
}
trap recover ERR
set -E
rollout "$id" "$id"
[[ $(traffic) == "$id" ]]
get "$api/builds/$id" | jq -ec --arg sha "$sha" '{name,state,sha:.source.codebase.hash}|select(.sha==$sha and .state=="READY")'
check_runtime "$id"
check_rules
for attempt in {1..6}; do
  if bash scripts/ipr02-smoke.sh "$site"; then echo "Verified $sha $id at 100%"; exit 0; fi
  sleep 10
done
recover
