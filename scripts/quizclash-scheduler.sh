#!/usr/bin/env bash
# Use a dedicated, already provisioned job identity. This script never changes IAM.
set -euo pipefail
project=vidyaeducare
region=us-central1
name=quizclash-expiry
target=https://studio--vidyaeducare.us-central1.hosted.app/api/internal/quizclash-expiry
case "${1:-check}" in
  check)
    gcloud scheduler jobs describe "$name" --location="$region" --project="$project" \
      --format='json(state,schedule,timeZone,httpTarget.uri,httpTarget.oidcToken.serviceAccountEmail,httpTarget.oidcToken.audience,lastAttemptTime,status.code)'
    ;;
  create)
    identity="${QUIZCLASH_JOB_ACCOUNT:?Set the dedicated Cloud Scheduler service account email}"
    [[ "$identity" =~ ^[a-z][a-z0-9-]+@vidyaeducare\.iam\.gserviceaccount\.com$ ]]
    [[ "$identity" != vidyaeducare-github-deploy@* && "$identity" != firebase-app-hosting-compute@* ]]
    subject="$(gcloud iam service-accounts describe "$identity" --project="$project" --format='value(uniqueId)')"
    [[ "$subject" =~ ^[0-9]+$ && "$subject" == "${QUIZCLASH_SCHEDULER_SUBJECT:?Missing configured subject}" ]]
    [[ "$target" == "${QUIZCLASH_SCHEDULER_AUDIENCE:?Missing configured audience}" ]]
    gcloud scheduler jobs create http "$name" --location="$region" --project="$project" \
      --schedule='* * * * *' --time-zone=Asia/Kolkata --http-method=POST --uri="$target" \
      --oidc-service-account-email="$identity" --oidc-token-audience="$target" \
      --max-retry-attempts=3 --min-backoff=10s --max-backoff=60s --attempt-deadline=180s
    ;;
  *) echo 'Expected check or create' >&2; exit 2;;
esac
