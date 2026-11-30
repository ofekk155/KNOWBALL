#!/bin/bash
# One-time setup, run in Google Cloud Shell of project knowball-32101.
# Lets GitHub Actions of ofekk155/KNOWBALL (repo id 1467376545) deploy without any key file.
set -e
P=knowball-32101; PN=1070685428177; REPO_ID=1467376545
SA=github-deployer@$P.iam.gserviceaccount.com
gcloud config set project $P -q
echo "== Turning on the needed Google APIs (takes a minute)"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com cloudfunctions.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com run.googleapis.com eventarc.googleapis.com pubsub.googleapis.com \
  secretmanager.googleapis.com firebaserules.googleapis.com firebasestorage.googleapis.com \
  storage.googleapis.com firestore.googleapis.com generativelanguage.googleapis.com
echo "== Deploy account"
gcloud iam service-accounts describe $SA >/dev/null 2>&1 || \
  gcloud iam service-accounts create github-deployer --display-name="GitHub deployer (KNOWBALL)"
for r in cloudfunctions.admin run.admin iam.serviceAccountUser secretmanager.admin firebaserules.admin \
         artifactregistry.admin cloudbuild.builds.editor serviceusage.serviceUsageConsumer firebase.admin \
         storage.admin datastore.indexAdmin; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA --role=roles/$r --condition=None -q >/dev/null && echo "  role $r"
done
echo "== GitHub trust (only this repository)"
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe knowball-repo --location=global --workload-identity-pool=github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc knowball-repo --location=global --workload-identity-pool=github \
    --display-name="KNOWBALL repo" --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository_id=='$REPO_ID' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID" -q >/dev/null
echo "== DONE - KNOWBALL deploy access is ready"
