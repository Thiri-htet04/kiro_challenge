# Deployment Guide — Student Management Portal

## Overview

This guide deploys the Student Management Portal to AWS using **4 independent CloudFormation stacks** (phases). Each phase can be deployed, verified, and rolled back independently without affecting the others.

### Architecture

```
Internet → ALB (port 80) → EC2 Instance (port 3000) → RDS MySQL (port 3306)
                                    ↓
                           Secrets Manager (Mydbsecret)
```

### Deployment Phases

| Phase | Stack Name | What It Creates | Rollback Impact |
|-------|-----------|-----------------|-----------------|
| 1 | `student-portal-network` | VPC, subnets, security groups | Safe — no data, no cost |
| 2 | `student-portal-database` | RDS MySQL, Secrets Manager | DB deletion (no data yet) |
| 3 | `student-portal-app` | EC2 instance, IAM role, app deployment | Instance termination |
| 4 | `student-portal-loadbalancer` | ALB, target group, listener | ALB removal only |

### Prerequisites

- AWS CLI configured with appropriate credentials
- S3 bucket `coffee-partners-app-code` accessible in your account
- Application code packaged as `code.zip` and uploaded to the S3 bucket
- (Optional) An EC2 Key Pair if you need SSH access

---

## Pre-Deployment: Upload Code to S3

Before starting the deployment phases, package and upload your application code.

```bash
# From the project root directory (codebase_partner/)
zip -r code.zip . -x "node_modules/*" -x ".git/*" -x "aws-credentials/*" -x "deployment/*"

# Upload to S3
aws s3 cp code.zip s3://coffee-partners-app-code/code.zip
```

### Verify the upload:
```bash
aws s3 ls s3://coffee-partners-app-code/code.zip
```

---

## Phase 1: Network Infrastructure

### What gets created:
- VPC (10.0.0.0/16)
- 2 public subnets (10.0.1.0/24, 10.0.2.0/24) in us-east-1a and us-east-1b
- 2 private subnets (10.0.3.0/24, 10.0.4.0/24) in us-east-1a and us-east-1b
- Internet Gateway + route tables
- Security groups (ALB, App, DB) with least-privilege rules

### Deploy:
```bash
aws cloudformation create-stack \
  --stack-name student-portal-network \
  --template-body file://deployment/template/phase1-network.yaml \
  --parameters ParameterKey=EnvironmentName,ParameterValue=student-portal \
  --region us-east-1
```

### Wait for completion:
```bash
aws cloudformation wait stack-create-complete \
  --stack-name student-portal-network \
  --region us-east-1
```

### Verify:
```bash
# Check stack status
aws cloudformation describe-stacks \
  --stack-name student-portal-network \
  --query 'Stacks[0].StackStatus' \
  --output text \
  --region us-east-1

# Expected: CREATE_COMPLETE
```

### Rollback (if needed):
```bash
aws cloudformation delete-stack \
  --stack-name student-portal-network \
  --region us-east-1
```

> **Safe to rollback**: No data, no running services, no cost impact.

---

## Phase 2: Database Layer

### What gets created:
- RDS MySQL 8.0 instance (db.t3.micro, 20GB gp3, encrypted)
- DB Subnet Group (private subnets)
- Secrets Manager secret (`Mydbsecret`) with DB credentials

### Deploy:
```bash
aws cloudformation create-stack \
  --stack-name student-portal-database \
  --template-body file://deployment/template/phase2-database.yaml \
  --parameters \
    ParameterKey=EnvironmentName,ParameterValue=student-portal \
    ParameterKey=DBMasterUsername,ParameterValue=nodeapp \
    ParameterKey=DBMasterPassword,ParameterValue=student12 \
  --region us-east-1
```

### Wait for completion (~10-15 minutes for RDS):
```bash
aws cloudformation wait stack-create-complete \
  --stack-name student-portal-database \
  --region us-east-1
```

### Verify:
```bash
# Check RDS endpoint
aws cloudformation describe-stacks \
  --stack-name student-portal-database \
  --query 'Stacks[0].Outputs[?OutputKey==`DBEndpoint`].OutputValue' \
  --output text \
  --region us-east-1

# Verify Secrets Manager
aws secretsmanager get-secret-value \
  --secret-id Mydbsecret \
  --query 'SecretString' \
  --output text \
  --region us-east-1
```

### Create the students table:

Once RDS is running, connect from an EC2 instance in the same VPC (or use a bastion) to create the schema:

```sql
CREATE TABLE IF NOT EXISTS students (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(255) NOT NULL,
  state VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(100) NOT NULL,
  PRIMARY KEY (id)
);
```

> **Note**: You can also do this after Phase 3 by connecting from the app instance.

### Rollback (if needed):
```bash
aws cloudformation delete-stack \
  --stack-name student-portal-database \
  --region us-east-1
```

> **Impact**: Destroys the RDS instance and any data in it. Safe if no production data has been loaded yet.

---

## Phase 3: Application Layer

### What gets created:
- IAM Role with Secrets Manager + S3 access
- EC2 Instance Profile
- EC2 instance (t3.small) with userdata that:
  - Downloads code from `s3://coffee-partners-app-code/code.zip`
  - Installs to `/opt/myapp`
  - Creates systemd service
  - Starts the application on port 3000

### Deploy:
```bash
aws cloudformation create-stack \
  --stack-name student-portal-app \
  --template-body file://deployment/template/phase3-app.yaml \
  --parameters \
    ParameterKey=EnvironmentName,ParameterValue=student-portal \
    ParameterKey=S3BucketName,ParameterValue=coffee-partners-app-code \
    ParameterKey=S3ObjectKey,ParameterValue=code.zip \
    ParameterKey=AppDirectory,ParameterValue=/opt/myapp \
  --capabilities CAPABILITY_NAMED_IAM \
  --region us-east-1
```

> **Note**: `CAPABILITY_NAMED_IAM` is required because the template creates named IAM roles.

### Wait for completion:
```bash
aws cloudformation wait stack-create-complete \
  --stack-name student-portal-app \
  --region us-east-1
```

### Verify:
```bash
# Get the instance public IP
APP_IP=$(aws cloudformation describe-stacks \
  --stack-name student-portal-app \
  --query 'Stacks[0].Outputs[?OutputKey==`AppInstancePublicIP`].OutputValue' \
  --output text \
  --region us-east-1)

echo "App instance IP: $APP_IP"

# Test direct connection (may take 1-2 min for app to start)
curl -s http://$APP_IP:3000/ | head -20
```

### Create database table from the app instance:

```bash
# Get instance ID
INSTANCE_ID=$(aws cloudformation describe-stacks \
  --stack-name student-portal-app \
  --query 'Stacks[0].Outputs[?OutputKey==`AppInstanceId`].OutputValue' \
  --output text \
  --region us-east-1)

# Get DB endpoint
DB_HOST=$(aws cloudformation describe-stacks \
  --stack-name student-portal-database \
  --query 'Stacks[0].Outputs[?OutputKey==`DBEndpoint`].OutputValue' \
  --output text \
  --region us-east-1)

# Connect via SSM Session Manager and create table
aws ssm send-command \
  --instance-ids $INSTANCE_ID \
  --document-name "AWS-RunShellScript" \
  --parameters "commands=[
    \"mysql -h $DB_HOST -u nodeapp -pstudent12 STUDENTS -e \\\"CREATE TABLE IF NOT EXISTS students (id INT NOT NULL AUTO_INCREMENT, name VARCHAR(255) NOT NULL, address VARCHAR(255) NOT NULL, city VARCHAR(255) NOT NULL, state VARCHAR(255) NOT NULL, email VARCHAR(255) NOT NULL, phone VARCHAR(100) NOT NULL, PRIMARY KEY (id));\\\"\"
  ]" \
  --region us-east-1
```

### Rollback (if needed):
```bash
aws cloudformation delete-stack \
  --stack-name student-portal-app \
  --region us-east-1
```

> **Impact**: Terminates the EC2 instance. No data loss (code is in S3, data is in RDS).

---

## Phase 4: Load Balancer

### What gets created:
- Application Load Balancer (internet-facing)
- Target Group (HTTP, port 3000, health check on `/`)
- HTTP Listener (port 80 → target group)

### Deploy:
```bash
aws cloudformation create-stack \
  --stack-name student-portal-loadbalancer \
  --template-body file://deployment/template/phase4-loadbalancer.yaml \
  --parameters ParameterKey=EnvironmentName,ParameterValue=student-portal \
  --region us-east-1
```

### Wait for completion:
```bash
aws cloudformation wait stack-create-complete \
  --stack-name student-portal-loadbalancer \
  --region us-east-1
```

### Verify:
```bash
# Get the ALB URL
ALB_URL=$(aws cloudformation describe-stacks \
  --stack-name student-portal-loadbalancer \
  --query 'Stacks[0].Outputs[?OutputKey==`ALBUrl`].OutputValue' \
  --output text \
  --region us-east-1)

echo "Application URL: $ALB_URL"

# Test the application (wait 30s for health checks to pass)
sleep 30
curl -s $ALB_URL | head -20
```

### Rollback (if needed):
```bash
aws cloudformation delete-stack \
  --stack-name student-portal-loadbalancer \
  --region us-east-1
```

> **Impact**: Removes ALB only. App and DB remain running. Users lose the load balancer URL.

---

## Post-Deployment Verification

### Full stack verification checklist:

```bash
# 1. All stacks healthy
aws cloudformation describe-stacks \
  --query 'Stacks[?starts_with(StackName, `student-portal`)].{Name:StackName,Status:StackStatus}' \
  --output table \
  --region us-east-1

# 2. Application responding via ALB
ALB_URL=$(aws cloudformation describe-stacks \
  --stack-name student-portal-loadbalancer \
  --query 'Stacks[0].Outputs[?OutputKey==`ALBUrl`].OutputValue' \
  --output text \
  --region us-east-1)
curl -I $ALB_URL

# 3. Target group health
TG_ARN=$(aws cloudformation describe-stacks \
  --stack-name student-portal-loadbalancer \
  --query 'Stacks[0].Outputs[?OutputKey==`TargetGroupArn`].OutputValue' \
  --output text \
  --region us-east-1)
aws elbv2 describe-target-health --target-group-arn $TG_ARN --region us-east-1

# 4. Database connectivity (via app - try adding a student)
curl -X POST $ALB_URL/supplier-add \
  -d "name=Test+Student&address=123+Main+St&city=Seattle&state=WA&email=test@test.com&phone=2065551234"
```

---

## Full Teardown (Reverse Order)

If you need to completely remove everything, delete stacks in reverse order:

```bash
# Phase 4 - Load Balancer
aws cloudformation delete-stack --stack-name student-portal-loadbalancer --region us-east-1
aws cloudformation wait stack-delete-complete --stack-name student-portal-loadbalancer --region us-east-1

# Phase 3 - Application
aws cloudformation delete-stack --stack-name student-portal-app --region us-east-1
aws cloudformation wait stack-delete-complete --stack-name student-portal-app --region us-east-1

# Phase 2 - Database
aws cloudformation delete-stack --stack-name student-portal-database --region us-east-1
aws cloudformation wait stack-delete-complete --stack-name student-portal-database --region us-east-1

# Phase 1 - Network
aws cloudformation delete-stack --stack-name student-portal-network --region us-east-1
aws cloudformation wait stack-delete-complete --stack-name student-portal-network --region us-east-1
```

> **Important**: Always delete in reverse order (4 → 3 → 2 → 1) because of cross-stack references.

---

## Troubleshooting

### Stack creation failed

```bash
# View failure events
aws cloudformation describe-stack-events \
  --stack-name <stack-name> \
  --query 'StackEvents[?ResourceStatus==`CREATE_FAILED`].{Resource:LogicalResourceId,Reason:ResourceStatusReason}' \
  --output table \
  --region us-east-1
```

### App not starting on EC2

```bash
# Check userdata log via SSM
aws ssm send-command \
  --instance-ids <instance-id> \
  --document-name "AWS-RunShellScript" \
  --parameters 'commands=["cat /var/log/userdata.log"]' \
  --region us-east-1

# Check application service status
aws ssm send-command \
  --instance-ids <instance-id> \
  --document-name "AWS-RunShellScript" \
  --parameters 'commands=["systemctl status studentapp"]' \
  --region us-east-1
```

### Target unhealthy in ALB

- Check security group allows ALB → EC2 on port 3000
- Check app is running: `systemctl status studentapp`
- Check health check path returns 200: `curl http://localhost:3000/`

### Cannot connect to RDS

- Verify security group allows EC2 (AppSecurityGroup) → RDS on port 3306
- Verify RDS is in the same VPC private subnets
- Check Secrets Manager has the correct endpoint

---

## Cost Summary (Dev Environment)

| Service | Monthly Estimate |
|---------|-----------------|
| EC2 t3.small (24/7) | ~$15 |
| RDS db.t3.micro (24/7) | ~$15 |
| ALB + LCU | ~$18 |
| Secrets Manager (1 secret) | ~$0.40 |
| S3 (code storage) | ~$0.01 |
| **Total** | **~$48/month** |

> This is cheaper than the Fargate architecture (~$85/month) because it avoids NAT Gateway costs by placing the EC2 instance in a public subnet.

---

*Generated by the deploy-on-aws skill. Templates are in `deployment/template/`.*
