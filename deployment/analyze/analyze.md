# AWS Architecture Analysis — Student Management Portal

## 1. Application Profile

### What the app is

The Student Management Portal is a server-side rendered MVC web application built on Node.js (Express 4) that provides full CRUD operations for student records. It renders HTML via Mustache templates and exposes both a browser UI and form-submission endpoints. There is no client-side SPA framework, no WebSocket usage, and no background job processing.

### Runtime characteristics

| Dimension | Detail |
|---|---|
| Language / runtime | Node.js (CommonJS), single process |
| Framework | Express 4 with mustache-express |
| State | Stateless — all state lives in MySQL |
| Database access | Per-request `mysql2` connections (no pooling, no ORM) |
| Async model | Node-style callbacks throughout |
| Port | 3000 (configurable via `APP_PORT`) |
| Config source | AWS Secrets Manager (`Mydbsecret`), falls back to hardcoded defaults |
| Static assets | Served by Express from `public/` (Bootstrap 4, jQuery 3.6) |

### Data model

A single table — `students` — with fields: `id`, `name`, `address`, `city`, `state`, `email`, `phone`. No foreign keys, no joins, no transactions. Query volume is low; all queries are simple point reads, full-table scans, or parameterised LIKE searches.

### Security posture (as-shipped)

- Input validation via `express-validator` on all write paths (create / update)
- HTML escaping applied in `findAll` before rendering
- `findById` uses string interpolation in SQL (`WHERE id = ${supplierId}`) — **SQL injection risk** on that one query; all others use parameterised `?` placeholders
- Secrets Manager integration keeps credentials out of source code
- No HTTPS termination in the app itself — must be handled upstream

---

## 2. Existing Deployment Architecture (Current State)

The four CloudFormation templates already implement a well-structured, phased deployment:

```
Internet
    │  HTTP :80
    ▼
ALB (internet-facing, 2 public subnets)
    │  HTTP :3000
    ▼
EC2 t3.small  (public subnet 1, systemd service)
    │  MySQL :3306
    ▼
RDS MySQL 8.0  (private subnets, encrypted gp3)
    │
Secrets Manager  ◄── EC2 IAM instance profile (LabInstanceProfile)
```

**Network topology** — VPC `10.0.0.0/16` with 2 public + 2 private subnets across two AZs. Security groups enforce: internet → ALB (80), ALB → EC2 (3000), EC2 → RDS (3306) only.

**What is working well:**
- Clean phase separation makes each stack independently testable and rollback-safe
- Storage encryption on RDS, 7-day automated backups
- Secrets Manager integration already wired in application code
- `AppSecurityGroup` restricts inbound to ALB only (port 3000 not exposed to internet)
- RDS placed in private subnets with no public accessibility

**Estimated monthly cost (dev):** ~$48/month (EC2 t3.small + RDS db.t3.micro + ALB)

---

## 3. Current Gaps and Risks

### High priority

| # | Issue | Location | Impact |
|---|---|---|---|
| H1 | SQL injection in `findById` | `supplier.model.js:39` | Full DB read/write exposure |
| H2 | Single EC2 instance — no redundancy | Phase 3 template | Any instance failure = full outage |
| H3 | App runs in public subnet | Phase 3 template | Instance reachable from internet directly on port 3000 if SG is misconfigured |
| H4 | No HTTPS — traffic is plain HTTP end-to-end | Phase 4 template | Credentials and data in transit are unencrypted |
| H5 | Hardcoded DB credentials as fallback | `config.js:8-11` | `student12` will be used if Secrets Manager is unreachable |

### Medium priority

| # | Issue | Location | Impact |
|---|---|---|---|
| M1 | Per-request DB connections with no pooling | `supplier.model.js` | Connection exhaustion under moderate load |
| M2 | No CloudWatch alarms or monitoring | All templates | No visibility into errors, latency, or resource utilisation |
| M3 | RDS `MultiAZ: false` | Phase 2 template | DB failure = outage (no automatic failover) |
| M4 | EC2 app code deployed from S3 zip — no versioning | Phase 3 template | Rolling back to a prior release requires manual S3 management |
| M5 | No NAT Gateway — private subnets have no outbound internet | Phase 1 template | RDS instances cannot reach AWS endpoints (not needed now, but limits future options) |
| M6 | `DeletionProtection: false` on RDS | Phase 2 template | Accidental stack deletion removes all data |

### Low priority

| # | Issue | |
|---|---|---|
| L1 | `cors()` allows all origins | Acceptable for a lab/internal app, not for production |
| L2 | No application-level request logging | Makes debugging production issues harder |
| L3 | `500.html` rendered for most errors without log correlation | Users see a generic error with no trace ID |

---

## 4. Recommended Architecture

### Target state

The recommended architecture extends the existing 4-phase design with high availability, HTTPS, and observability without replacing what already works. It is scoped to match the application's actual traffic profile (low-to-moderate, no real-time requirements).

```
Internet
    │  HTTPS :443
    ▼
Route 53 (optional, for custom domain)
    │
ACM Certificate (TLS termination at ALB)
    │
ALB (internet-facing, 2 public subnets)
    │  HTTP :3000
    ▼
Auto Scaling Group  ─────────────────────────────────┐
│  EC2 t3.small × 2 (min)   │  EC2 t3.small × N (max) │
│  Private Subnet 1          │  Private Subnet 2        │
└─────────────────────────────────────────────────────┘
    │  MySQL :3306
    ▼
RDS MySQL 8.0  (Multi-AZ, private subnets)
    │
Secrets Manager  ◄── EC2 IAM instance profile

Supporting services:
  S3              — app code artefacts (versioned)
  CloudWatch      — metrics, logs, alarms
  SSM Parameter Store / Session Manager — no bastion needed
  NAT Gateway (×1) — outbound internet from private subnets
```

### Component decisions

#### Compute: EC2 Auto Scaling Group (keep EC2, add ASG)

The app has no blocking reason to move to containers or serverless. It uses `process.env`, a local filesystem for nothing persistent, and a systemd service pattern — all straightforward on EC2. The right change is wrapping the single instance in an **Auto Scaling Group** with a Launch Template.

- Min 2 instances across the two private subnets for HA
- Max 4 instances; scale on CPU > 60% over 5 minutes
- ALB target group health check on `GET /` with 2xx expected
- Move instances from the public subnet to **private subnets** — outbound internet via NAT Gateway, inbound only from ALB

#### Database: RDS MySQL with Multi-AZ

Turn on `MultiAZ: true` in the Phase 2 template. This doubles RDS cost (~$15 → ~$30/month) but provides automatic failover in 60-120 seconds with no application change required. Also:

- Set `DeletionProtection: true` in production
- Enable `BackupRetentionPeriod: 14` for production (currently 7)

#### Connection pooling: fix in application code

Replace per-request `mysql.createConnection()` in `supplier.model.js` with a module-level `mysql.createPool()`. This is a one-file change that eliminates connection exhaustion under concurrent load and removes the overhead of a TCP handshake on every request.

```js
// supplier.model.js — replace dbConnect() with a module-level pool
const pool = mysql.createPool({
  host: dbConfig.APP_DB_HOST,
  user: dbConfig.APP_DB_USER,
  password: dbConfig.APP_DB_PASSWORD,
  database: dbConfig.APP_DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});
```

Then replace `Supplier.dbConnect().query(...)` with `pool.query(...)` in each model method.

#### HTTPS: ACM + ALB HTTPS listener

Add an ACM certificate and an HTTPS listener (port 443) to the Phase 4 template. HTTP listener should redirect to HTTPS (301), not forward. The ALB already terminates TLS so the app code requires no change.

#### Fix SQL injection in findById

Change the interpolated query to a parameterised one:

```js
// Before (vulnerable)
dbConn.query(`SELECT * FROM students WHERE id = ${supplierId}`, ...)

// After (safe)
dbConn.query('SELECT * FROM students WHERE id = ?', [supplierId], ...)
```

#### Observability: CloudWatch

Add to Phase 3 / Launch Template userdata:
- CloudWatch Agent for memory + disk metrics (EC2 does not emit these by default)
- Application logs via `journald → CloudWatch Logs` (log group `/studentportal/app`)

Recommended alarms:
- ALB `5XXCount > 5` over 1 minute → SNS notification
- RDS `FreeStorageSpace < 2GB` → SNS notification
- EC2 `CPUUtilization > 80%` sustained 10 min → SNS notification

---

## 5. Phased Improvement Roadmap

Ordered by impact-to-effort ratio:

### Phase A — Code fixes (zero AWS cost, high impact)

1. Fix SQL injection in `findById` (30 min)
2. Replace per-request connections with `mysql2` connection pool (1 hour)
3. Remove hardcoded credential fallback or rotate the defaults (15 min)

### Phase B — Infrastructure hardening (low cost, high reliability)

4. Enable `MultiAZ: true` on RDS (+~$15/month)
5. Set `DeletionProtection: true` on RDS (no cost)
6. Add ACM certificate and HTTPS listener to Phase 4 ALB template
7. Add HTTP → HTTPS redirect rule to ALB

### Phase C — High availability (moderate cost)

8. Add NAT Gateway to Phase 1 template (~$32/month per AZ; use one for cost)
9. Move EC2 instances to private subnets
10. Replace single EC2 with Auto Scaling Group in Phase 3 template (Launch Template + ASG + scaling policies)
11. Update Phase 4 target group to use ASG instance registration (not static instance ID)

### Phase D — Observability

12. Add CloudWatch Agent to Launch Template userdata
13. Forward application logs (journald) to CloudWatch Logs
14. Create CloudWatch alarms for 5XX rate, RDS storage, and CPU

---

## 6. Revised Cost Estimate

| Service | Current | After Phase B+C+D |
|---|---|---|
| EC2 t3.small × 2 (ASG min) | $15 (×1) | ~$30 |
| RDS db.t3.micro Multi-AZ | $15 (single) | ~$30 |
| ALB + LCU | ~$18 | ~$18 |
| NAT Gateway (1 AZ) | $0 | ~$32 |
| Secrets Manager | ~$0.40 | ~$0.40 |
| CloudWatch Logs + metrics | $0 | ~$5 |
| ACM certificate | $0 | $0 (free with ALB) |
| S3 (versioned artefacts) | ~$0.01 | ~$0.10 |
| **Total** | **~$48/month** | **~$115/month** |

The cost jump is primarily the NAT Gateway (~$32). If budget is the primary constraint, skip Phase C and keep instances in public subnets with strict security groups — the existing architecture already does this safely. Phase B alone (Multi-AZ + HTTPS) costs ~$15 extra per month and delivers the most risk reduction per dollar.

---

## 7. What to Keep As-Is

The existing architecture makes several good choices that should not be changed:

- **4-stack phased CloudFormation approach** — clean separation of concerns, safe rollbacks
- **Secrets Manager integration** — already wired in `config.js`, just remove the hardcoded fallback
- **Security group model** — ALB → App → DB chain is correct; do not loosen it
- **RDS storage encryption** — already on, keep it
- **`express-validator` on all write paths** — input validation is solid, extend it to cover email format
- **S3 for code distribution** — better than pulling from GitHub at boot time; add versioning

---

*Analysis based on source code review of `index.js`, `app/config/config.js`, `app/controller/supplier.controller.js`, `app/models/supplier.model.js`, and CloudFormation templates `phase1-network.yaml` through `phase4-loadbalancer.yaml`. Cost estimates use us-east-1 on-demand pricing, August 2026.*
