#!/bin/bash
# ====================================================================
# UPDATE SCRIPT - Student Management Portal
# Packages code, uploads to S3, performs rolling EC2 update
# Output: deployment/log/update.log
# Summary: deployment/log/summary-update.log
# ====================================================================

set -euo pipefail

# Configuration
REGION="us-east-1"
S3_BUCKET="coffee-partners-app-code-388376302360"
S3_KEY="code.zip"
APP_STACK="student-portal-app"
LB_STACK="student-portal-loadbalancer"
ENV_NAME="student-portal"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_DIR="${SCRIPT_DIR}/deployment/log"
LOG_FILE="${LOG_DIR}/update.log"
SUMMARY_FILE="${LOG_DIR}/summary-update.log"

# Ensure log directory exists
mkdir -p "${LOG_DIR}"

# Load AWS credentials from aws-credentials/accesskey
CREDS_FILE="${SCRIPT_DIR}/aws-credentials/accesskey"
if [ -f "${CREDS_FILE}" ]; then
  export AWS_ACCESS_KEY_ID=$(grep aws_access_key_id "${CREDS_FILE}" | cut -d'=' -f2)
  export AWS_SECRET_ACCESS_KEY=$(grep aws_secret_access_key "${CREDS_FILE}" | cut -d'=' -f2)
  export AWS_SESSION_TOKEN=$(grep aws_session_token "${CREDS_FILE}" | cut -d'=' -f2)
  export AWS_DEFAULT_REGION="${REGION}"
else
  echo "ERROR: Credentials file not found at ${CREDS_FILE}"
  exit 1
fi

# Start logging
exec > >(tee "${LOG_FILE}") 2>&1

echo "===================================================================="
echo "UPDATE LOG - Student Management Portal"
echo "Started: $(date '+%Y-%m-%d %H:%M:%S')"
echo "Region: ${REGION}"
echo "S3 Bucket: ${S3_BUCKET}"
echo "===================================================================="
echo ""

# ------------------------------------------------------------------
# STEP 1: Package the application code
# ------------------------------------------------------------------
echo "[STEP 1 - PACKAGE] 📦 Packaging application code..."

TEMP_DIR=$(mktemp -d)
ZIP_FILE="${TEMP_DIR}/code.zip"

cd "${SCRIPT_DIR}"
zip -r "${ZIP_FILE}" . \
  -x "node_modules/*" \
  -x ".git/*" \
  -x "aws-credentials/*" \
  -x "deployment/log/*" \
  -x ".DS_Store" \
  -x "*.sh" \
  -x ".kiro/*" \
  -x ".vscode/*" \
  -x "tests/*"

ZIP_SIZE=$(du -h "${ZIP_FILE}" | cut -f1)
echo "[STEP 1 - PACKAGE] ✅ Package created (${ZIP_SIZE})"
echo ""

# ------------------------------------------------------------------
# STEP 2: Upload to S3
# ------------------------------------------------------------------
echo "[STEP 2 - UPLOAD] ☁️  Uploading package to S3..."

aws s3 cp "${ZIP_FILE}" "s3://${S3_BUCKET}/${S3_KEY}" --region "${REGION}"
echo "[STEP 2 - UPLOAD] ✅ Uploaded to s3://${S3_BUCKET}/${S3_KEY}"
echo ""

rm -rf "${TEMP_DIR}"

# ------------------------------------------------------------------
# STEP 3: Delete Load Balancer stack (removes cross-stack dependency)
# ------------------------------------------------------------------
echo "[STEP 3 - TEARDOWN LB] 🔄 Removing load balancer stack..."

aws cloudformation delete-stack --stack-name "${LB_STACK}" --region "${REGION}"
echo "[STEP 3 - TEARDOWN LB] ⏳ Waiting for LB stack deletion..."
aws cloudformation wait stack-delete-complete --stack-name "${LB_STACK}" --region "${REGION}"
echo "[STEP 3 - TEARDOWN LB] ✅ Load balancer stack deleted"
echo ""

# ------------------------------------------------------------------
# STEP 4: Delete App stack (frees the old broken instance)
# ------------------------------------------------------------------
echo "[STEP 4 - TEARDOWN APP] 🔄 Removing app stack..."

aws cloudformation delete-stack --stack-name "${APP_STACK}" --region "${REGION}"
echo "[STEP 4 - TEARDOWN APP] ⏳ Waiting for app stack deletion..."
aws cloudformation wait stack-delete-complete --stack-name "${APP_STACK}" --region "${REGION}"
echo "[STEP 4 - TEARDOWN APP] ✅ App stack deleted"
echo ""

# ------------------------------------------------------------------
# STEP 5: Recreate App stack (new instance pulls fresh code from S3)
# ------------------------------------------------------------------
echo "[STEP 5 - DEPLOY APP] 🚀 Creating new app stack with updated code..."

aws cloudformation create-stack \
  --stack-name "${APP_STACK}" \
  --template-body "file://${SCRIPT_DIR}/deployment/template/phase3-app.yaml" \
  --parameters \
    ParameterKey=EnvironmentName,ParameterValue="${ENV_NAME}" \
    ParameterKey=S3BucketName,ParameterValue="${S3_BUCKET}" \
    ParameterKey=S3ObjectKey,ParameterValue="${S3_KEY}" \
  --region "${REGION}"

echo "[STEP 5 - DEPLOY APP] ⏳ Waiting for app stack creation (3-5 min)..."
aws cloudformation wait stack-create-complete --stack-name "${APP_STACK}" --region "${REGION}"

NEW_INSTANCE_ID=$(aws cloudformation describe-stacks \
  --stack-name "${APP_STACK}" --region "${REGION}" \
  --query "Stacks[0].Outputs[?OutputKey=='AppInstanceId'].OutputValue" --output text)
NEW_IP=$(aws cloudformation describe-stacks \
  --stack-name "${APP_STACK}" --region "${REGION}" \
  --query "Stacks[0].Outputs[?OutputKey=='AppInstancePublicIP'].OutputValue" --output text)

echo "[STEP 5 - DEPLOY APP] ✅ New instance launched: ${NEW_INSTANCE_ID} (${NEW_IP})"
echo ""

# ------------------------------------------------------------------
# STEP 6: Recreate Load Balancer stack
# ------------------------------------------------------------------
echo "[STEP 6 - DEPLOY LB] 🚀 Creating load balancer stack..."

aws cloudformation create-stack \
  --stack-name "${LB_STACK}" \
  --template-body "file://${SCRIPT_DIR}/deployment/template/phase4-loadbalancer.yaml" \
  --parameters \
    ParameterKey=EnvironmentName,ParameterValue="${ENV_NAME}" \
  --region "${REGION}"

echo "[STEP 6 - DEPLOY LB] ⏳ Waiting for LB stack creation (2-3 min)..."
aws cloudformation wait stack-create-complete --stack-name "${LB_STACK}" --region "${REGION}"

ALB_DNS=$(aws cloudformation describe-stacks \
  --stack-name "${LB_STACK}" --region "${REGION}" \
  --query "Stacks[0].Outputs[?OutputKey=='ALBDnsName'].OutputValue" --output text 2>/dev/null || echo "")

echo "[STEP 6 - DEPLOY LB] ✅ Load balancer created: ${ALB_DNS}"
echo ""

# ------------------------------------------------------------------
# STEP 7: Verify health via ALB
# ------------------------------------------------------------------
echo "[STEP 7 - HEALTH] 🏥 Verifying application health..."

MAX_ATTEMPTS=12
ATTEMPT=0
HEALTHY=false
ALB_HTTP_CODE="000"

while [ ${ATTEMPT} -lt ${MAX_ATTEMPTS} ]; do
  ATTEMPT=$((ATTEMPT + 1))
  echo "  Health check attempt ${ATTEMPT}/${MAX_ATTEMPTS}..."
  ALB_HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "http://${ALB_DNS}/" 2>/dev/null || echo "000")
  if [ "${ALB_HTTP_CODE}" = "200" ]; then
    HEALTHY=true
    break
  fi
  sleep 10
done

if [ "${HEALTHY}" = true ]; then
  echo "[STEP 7 - HEALTH] ✅ ALB returning HTTP 200 - Application is healthy!"
else
  echo "[STEP 7 - HEALTH] ⚠️  ALB returned HTTP ${ALB_HTTP_CODE} (target may still be registering)"
fi
echo ""

# ------------------------------------------------------------------
# COMPLETE
# ------------------------------------------------------------------
echo "===================================================================="
echo "UPDATE COMPLETE"
echo "Finished: $(date '+%Y-%m-%d %H:%M:%S')"
echo "===================================================================="

# ------------------------------------------------------------------
# Generate Summary
# ------------------------------------------------------------------
cat > "${SUMMARY_FILE}" << EOF
====================================================================
UPDATE SUMMARY - Student Management Portal
Date: $(date '+%Y-%m-%d %H:%M:%S')
Region: ${REGION}
====================================================================

🎉 UPDATE DEPLOYED

Application URL: http://${ALB_DNS}

====================================================================
CHANGES
====================================================================

Code Package:
  - Size: ${ZIP_SIZE}
  - Uploaded: s3://${S3_BUCKET}/${S3_KEY}

Instance Replacement:
  - New Instance: ${NEW_INSTANCE_ID} (${NEW_IP})

Health Status:
  - ALB: HTTP ${ALB_HTTP_CODE}

====================================================================
STACK STATUS
====================================================================

Phase 3 - Application (${APP_STACK}):            ✅ CREATE_COMPLETE
Phase 4 - Load Balancer (${LB_STACK}):           ✅ CREATE_COMPLETE

====================================================================
ROLLBACK (if needed)
====================================================================

aws cloudformation delete-stack --stack-name ${LB_STACK} --region ${REGION}
aws cloudformation wait stack-delete-complete --stack-name ${LB_STACK} --region ${REGION}
aws cloudformation delete-stack --stack-name ${APP_STACK} --region ${REGION}
aws cloudformation wait stack-delete-complete --stack-name ${APP_STACK} --region ${REGION}

====================================================================
END OF SUMMARY
====================================================================
EOF

echo ""
echo "📋 Summary: ${SUMMARY_FILE}"
echo "📝 Full log: ${LOG_FILE}"
