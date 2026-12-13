#!/usr/bin/env bash
# Exercise the production selector with synthetic Cloud Run v2 metadata only.
set -euo pipefail
source <(sed -n '/^check_runtime()/,/^}/p' scripts/ipr02-cloud.sh)
runtime=fixture
version=6
fixture='{"trafficStatuses":[{"percent":100,"revision":"studio-build-2026-12-08-003"}],"template":{"serviceAccount":"firebase-app-hosting-compute@vidyaeducare.iam.gserviceaccount.com","containers":[{"env":[{"name":"GEMINI_API_KEY","valueSource":{"secretKeyRef":{"secret":"GEMINI_API_KEY","version":"6"}}}]}]}}'
get() { jq "$filter" <<<"$fixture"; }
filter=.
check_runtime build-2026-12-08-003
for filter in '.template.serviceAccount="other"' '.template.containers[0].env=[]' '.trafficStatuses[0].percent=80' '.template.containers[0].env+=[{"name":"ENABLE_QUIZCLASH_EXPIRY_SCHEDULER","value":"1"}]'; do
  if check_runtime build-2026-12-08-003; then exit 1; fi
done
