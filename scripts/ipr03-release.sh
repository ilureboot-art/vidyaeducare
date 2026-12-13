#!/usr/bin/env bash
# App Hosting follows main automatically. Only patch the named Firestore
# release after the application serving the exact reviewed commit passes.
set -euo pipefail
[[ "$GITHUB_REF" == refs/heads/main && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
base=9cde5f9f8674ac72a06e265df87e3baa85696c8a
prior=build-2026-12-13-002
old=projects/vidyaeducare/rulesets/2d9ef01c-d201-4cb7-8b22-77f0ec743047
root=https://firebaserules.googleapis.com/v1
release=projects/vidyaeducare/releases/cloud.firestore/vidyaeducaredatabase
api=https://firebaseapphosting.googleapis.com/v1beta/projects/vidyaeducare/locations/us-central1/backends/studio
site=https://studio--vidyaeducare.us-central1.hosted.app
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
get() { curl --retry 2 --max-time 45 -fsS -H "Authorization: Bearer $(gcloud auth print-access-token)" "$1"; }
mutate() {
 local code
 code=$(curl --max-time 70 -sS -X "$1" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H 'Content-Type: application/json' --data-binary @"$3" -o "$tmp/reply" -w '%{http_code}' "$2")
 if [[ $code != 2* ]]; then
   jq -c '.error|{code,status,message}' "$tmp/reply" >&2
   return 1
 fi
}
current() { get "$root/$release" | jq -er --arg release "$release" 'select(.name==$release)|.rulesetName'; }
traffic() {
 get "$api/traffic" | jq -er 'select(.reconciling!=true and (.current.splits|length)==1 and .current.splits[0].percent==100)|.current.splits[0].build|split("/")|last'
}
verify_rules() {
 get "$root/$1" | jq -er '.source.files|select(length==1)|.[0]|select(.name=="firestore.rules")|.content' >"$tmp/remote"
 diff -B -Z -q "$tmp/remote" "$2"
}
latest() { [[ $(git ls-remote origin refs/heads/main | cut -f1) == "$GITHUB_SHA" ]]; }
latest
git show "$base:firestore.rules" >"$tmp/base"
get "$api/builds/$prior" | jq -ec --arg sha "$base" '{name,state,sha:.source.codebase.hash}|select(.state=="READY" and .sha==$sha)'
get https://firestore.googleapis.com/v1/projects/vidyaeducare/databases/vidyaeducaredatabase | jq -e '.name=="projects/vidyaeducare/databases/vidyaeducaredatabase"'
initial=$(current)
echo "IPR03 prior rules $initial"
if [[ $initial == "$old" ]]; then verify_rules "$old" "$tmp/base"; else verify_rules "$initial" firestore.rules; fi
for attempt in {1..80}; do
  active=$(traffic) || { sleep 15; continue; }
  if [[ "$active" == "$prior" ]]; then sleep 15; continue; fi
  get "$api/builds/$active" | jq -ec --arg sha "$GITHUB_SHA" '{name,state,sha:.source.codebase.hash}|select(.sha==$sha and .state=="READY")'
  break
done
[[ -n "$active" && "$active" != "$prior" ]]
version=$(get https://secretmanager.googleapis.com/v1/projects/vidyaeducare/secrets/GEMINI_API_KEY/versions/latest|jq -er 'select(.state=="ENABLED")|.name|split("/")|last')
get https://run.googleapis.com/v2/projects/vidyaeducare/locations/us-central1/services/studio | jq -ec --arg version "$version" '
 {revision:[.trafficStatuses[]|select(.percent==100)|.revision],identity:.template.serviceAccount,
 gemini:[.template.containers[].env[]?|select(.name=="GEMINI_API_KEY")|.valueSource.secretKeyRef|select((.secret|split("/")|last)=="GEMINI_API_KEY")|.version],
 expiry:any(.template.containers[].env[]?;.name=="ENABLE_QUIZCLASH_EXPIRY_SCHEDULER" and .value=="1")} |
 select(.identity=="firebase-app-hosting-compute@vidyaeducare.iam.gserviceaccount.com" and (.expiry|not) and (.gemini==[$version] or .gemini==["latest"]) and (.revision|length)==1)'
bash scripts/ipr03-smoke.sh "$site"
candidate=$initial
if [[ $initial == "$old" ]]; then
 jq -n --rawfile src firestore.rules '{source:{files:[{name:"firestore.rules",content:$src}]}}' >"$tmp/source"
 mutate POST "$root/projects/vidyaeducare/rulesets" "$tmp/source"
 candidate=$(jq -er '.name|select(startswith("projects/vidyaeducare/rulesets/"))' "$tmp/reply")
 echo "IPR03 compiled $candidate"
 verify_rules "$candidate" firestore.rules
 latest
 [[ $(traffic) == "$active" && $(current) == "$old" ]]
 jq -n --arg name "$release" --arg rules "$candidate" '{release:{name:$name,rulesetName:$rules}}' >"$tmp/change"
 mutate PATCH "$root/$release" "$tmp/change"
fi
get "$root/$release" | jq -ec --arg name "$release" --arg rules "$candidate" 'select(.name==$name and .rulesetName==$rules)|{name,rulesetName,updateTime}'
verify_rules "$candidate" firestore.rules
[[ $(traffic) == "$active" ]]
echo "IPR03 verified $GITHUB_SHA $active at 100% $candidate"
