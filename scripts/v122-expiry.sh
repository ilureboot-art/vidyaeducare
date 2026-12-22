#!/usr/bin/env bash
set -euo pipefail
# Provision after the service has been configured with the same dedicated invoker.
: "${V122_SCHEDULER_EMAIL:?Set a dedicated scheduler service account}"
[[ "$V122_SCHEDULER_EMAIL" =~ ^[a-z0-9-]+@vidyaeducare\.iam\.gserviceaccount\.com$ ]]
url=https://studio--vidyaeducare.us-central1.hosted.app/api/admin/schedules/expiry
gcloud scheduler jobs create http vidya-v122-expiry --project=vidyaeducare --location=us-central1 \
  --schedule='* * * * *' --time-zone=Asia/Kolkata --http-method=POST --uri="$url" \
  --oidc-service-account-email="$V122_SCHEDULER_EMAIL" --oidc-token-audience="$url" --max-retry-attempts=2
