#!/bin/bash
set -e

# Configuration — edit these
AWS_REGION="${AWS_REGION:-ap-south-1}"
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REPO="riff-journal-digest"
IMAGE_TAG="latest"
FULL_IMAGE="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}:${IMAGE_TAG}"

echo "==> AWS Account: ${AWS_ACCOUNT_ID}"
echo "==> Region: ${AWS_REGION}"
echo "==> Image: ${FULL_IMAGE}"
echo ""

# 1. Create ECR repository (ignore if it already exists)
echo "==> Creating ECR repository..."
aws ecr create-repository --repository-name "${ECR_REPO}" --region "${AWS_REGION}" 2>/dev/null || echo "    (already exists)"

# 2. Login to ECR
echo "==> Logging in to ECR..."
aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"

# 3. Build the Docker image
echo "==> Building Docker image..."
docker build --platform linux/amd64 -t "${ECR_REPO}" .

# 4. Tag and push
echo "==> Pushing to ECR..."
docker tag "${ECR_REPO}:latest" "${FULL_IMAGE}"
docker push "${FULL_IMAGE}"

# 5. Deploy with SAM
echo "==> Deploying with SAM..."
sam deploy \
  --template-file template.yaml \
  --stack-name riff-journal-digest \
  --capabilities CAPABILITY_IAM \
  --region "${AWS_REGION}" \
  --parameter-overrides \
    SesSenderEmail="${SES_SENDER_EMAIL}" \
    SesRecipientEmail="${SES_RECIPIENT_EMAIL}" \
  --image-repository "${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO}"

echo ""
echo "==> Done! Lambda deployed successfully."
echo "    It will run automatically every Sunday at 10:00 AM IST."
echo "    To test manually: aws lambda invoke --function-name riff-journal-digest-WeeklyDigestFunction --payload '{}' /dev/stdout"
