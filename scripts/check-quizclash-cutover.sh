#!/usr/bin/env bash
# Read-only. Never print environment values, raw job bodies or tokens.
set -euo pipefail
evidence=${1:-preflight-evidence}
target=https://studio--vidyaeducare.us-central1.hosted.app/api/internal/quizclash-expiry
failed=0
hold() { echo "::error::Production hold - $1"; failed=1; }
jq -e '.state=="ENABLED"' "$evidence/secret-version.json" >/dev/null || hold 'GEMINI_API_KEY version not confirmed enabled'
jq -e --slurpfile secret "$evidence/secret-version.json" --slurpfile backend "$evidence/backend.json" '
  (.geminiVersions|length)==1 and
  (.geminiVersions[0]=="latest" or (.geminiVersions[0]!=null and .geminiVersions[0]==$secret[0].version)) and
  (.serviceAccount|length)>0 and .serviceAccount==$backend[0].serviceAccount and (.latestReadyRevision|length)>0' "$evidence/runtime.json" >/dev/null || hold 'Cloud Run revision, runtime identity or Gemini secret binding unverified'
jq -e '.expiryEnabled==true and .audienceMatches==true and .subjectMatches==true' "$evidence/runtime.json" >/dev/null || hold 'Runtime expiry configuration unverified'
jq -e '.reconciling==false and (.current.splits|length)==1 and .current.splits[0].percent==100' "$evidence/traffic.json" >/dev/null || hold 'Traffic baseline is not stable'
jq -e '.state=="READY"' "$evidence/rollback-build.json" >/dev/null || hold 'Rollback build unavailable'
if ! jq -e '.state=="ENABLED" and .targetOk and .oidc and .method=="POST" and .schedule=="* * * * *" and .timeZone=="Asia/Kolkata" and .audienceOk and .identityOk and .recentSuccess' "$evidence/scheduler.json" >/dev/null; then
  hold 'Scheduler configuration or recent successful invocation unverified'
fi
job=$(mktemp)
trap 'rm -f "$job"' EXIT
if ! bash scripts/quizclash-scheduler.sh check >"$job"; then
  hold 'Scheduler describe failed'
elif ! jq -e --arg target "$target" '.httpTarget.uri==$target and .httpTarget.oidcToken.audience==$target and .state=="ENABLED"' "$job" >/dev/null; then
  hold 'Scheduler target or audience mismatch'
fi
account=${QUIZCLASH_JOB_ACCOUNT:-}
if [[ ! "$account" =~ ^[a-z][a-z0-9-]+@vidyaeducare\.iam\.gserviceaccount\.com$ || "$account" == vidyaeducare-github-deploy@* || "$account" == firebase-app-hosting-compute@* || ! "${QUIZCLASH_SCHEDULER_SUBJECT:-}" =~ ^[0-9]+$ ]]; then
  hold 'Dedicated invoker and numeric subject required'
elif ! subject="$(gcloud iam service-accounts describe "$account" --project=vidyaeducare --format='value(uniqueId)')" || [[ "$subject" != "$QUIZCLASH_SCHEDULER_SUBJECT" ]]; then
  hold 'Invoker unique ID could not be verified'
fi
exit "$failed"
