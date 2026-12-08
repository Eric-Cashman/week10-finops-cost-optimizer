# FinOps Cost Optimizer

An interactive cost calculator and FinOps dashboard that models the monthly AWS bill for a multi-tier web application, simulates architectural optimizations, and shows before-and-after savings.

- **Live Demo:** https://week10-finops-cost-optimizer.vercel.app/
- **Video Demonstration:** https://youtu.be/your-video-id

## Architecture Overview & Baseline Workload

A web application on AWS (US West, Oregon, us-west-2) with this traffic and resource profile:

| Layer | Baseline configuration |
| --- | --- |
| Compute | 4 x t3.xlarge (4 vCPU, 16 GB), always on, On-Demand, about 18% average CPU |
| Database | 1 x db.m5.large PostgreSQL, Multi-AZ, 500 GB gp3 |
| Networking | One public NAT gateway processing 3 TB/month; 2 TB/month internet egress |
| Storage | 5 TB S3 Standard, 500,000 PUT and 2,000,000 GET requests/month |
| Caching | None |

### Baseline bill of materials

Rates were checked against the AWS Pricing Calculator (US West, Oregon, 730 hours/month).

| Line item | Monthly cost (USD) | Source |
| --- | --- | --- |
| EC2, 4 x t3.xlarge | 485.89 | AWS Pricing Calculator |
| RDS instance, db.m5.large Multi-AZ ($0.356/hr) | 259.88 | AWS Pricing Calculator |
| RDS storage, 500 GB gp3 Multi-AZ ($0.23/GB) | 115.00 | AWS Pricing Calculator |
| NAT gateway hours + 3,072 GB processed | 171.09 | AWS Pricing Calculator |
| Internet egress, 2,048 GB | 184.32 | AWS Pricing Calculator |
| S3 Standard storage (5,120 GB) and requests | 121.06 | AWS Pricing Calculator |
| Public IPv4 address | 3.65 | Rate not yet verified |
| **Total** | **1,340.89** | |

Notes on how the calculator was configured:

- Units are binary (3 TB = 3,072 GB, 2 TB = 2,048 GB, 5 TB = 5,120 GB), matching the calculator.
- The calculator charged all 2,048 GB of egress at $0.09 and did not apply a 100 GB free allowance.
- The RDS estimate excludes the optional RDS Proxy and Database Insights add-ons, which the calculator added by default and which the workload does not call for.
- Cross-AZ data transfer is not modeled.

## Optimization Strategy Table

Savings come from this app at its default workload, one lever at a time against the $1,340.89 baseline. Lever parameters (discount rates, cache price, offload shares) are editable assumptions in the app and are **not yet verified** against the AWS Pricing Calculator.

| Optimization strategy | Trade-off / SLA impact | Est. monthly savings | Est. savings |
| --- | --- | --- | --- |
| Right-size compute from t3.xlarge to t3.large | Less CPU headroom for spikes; fine at about 18% utilization | $242.95 | 18.1% |
| 1-year Compute Savings Plan (assumed 28% discount) | 1-year financial commitment | $136.05 | 10.1% |
| Redis cache (2 nodes) + smaller database | Adds cache cost and stale-data risk; Multi-AZ stays on | $1.46 | 0.1% |
| S3 gateway VPC endpoint (assumed 60% of NAT traffic is S3) | No availability impact | $82.95 | 6.2% |
| CDN for internet egress (assumed 60% offloaded) | Cached content can be briefly stale; extra layer to operate | $93.19 | 6.9% |
| S3 lifecycle to Standard-IA (assumed 70% cold) | Retrieval fees and a minimum storage duration | $35.84 | 2.7% |
| **All six together** | Savings Plan applies on top of right-sizing | **$524.40** | **39.1%** |

The cache lever barely moves the bill at this scale: a 2-node cache costs about as much as the database downsize saves. Its value here is latency and read capacity, not cost.

Rejected on purpose: Spot instances for the database or any stateful tier, and removing Multi-AZ from the production database.

## Setup & Execution Guide

Requirements: Node.js 20 or newer and npm.

```bash
git clone https://github.com/Eric-Cashman/week10-finops-cost-optimizer.git
cd week10-finops-cost-optimizer
npm install
npm run dev
```

Open the local URL printed in the terminal (usually http://localhost:5173).

Other commands:

```bash
npm test          # unit tests for the cost math
npm run build     # production build
npm run preview   # serve the production build
```

All prices and formulas live in `src/pricing.ts`. The interface is in `src/App.tsx`.

## AI Disclosure & Prompt Appendix

**AI tool used:** Claude (Anthropic).

**Prompts submitted:** see [prompt.md](./prompt.md).

### What the AI got right

- EC2: 4 x t3.xlarge at $485.89/month matched the AWS Pricing Calculator exactly.
- Right-sized EC2: four t3.large came to $242.94 in the draft versus $242.96 in the calculator, a rounding difference.
- RDS: the draft's instance rate ($0.356/hr Multi-AZ, $259.88/month) and storage rate ($0.23/GB, $115.00/month) both matched the calculator.
- S3: per-GB and per-request rates matched. The draft total was $118.30 and the calculator showed $121.06, only because the draft used 5,000 GB and the calculator used 5,120 GB.
- NAT gateway: $0.045 per hour and $0.045 per GB matched; one gateway came to $171.09 in both.
- Hidden network fees: the draft listed NAT hours, a public IPv4 address, and cross-AZ transfer as separate lines.
- Availability: the draft kept Multi-AZ on and did not put stateful workloads on Spot.

### What I had to check or correct

- **My first calculator export was wrong, not the draft.** It showed $1,575.67 because of configuration mistakes: five Regional NAT gateways in three AZs (VPC $492.95), outbound data transfer left unselected with "2048 TB" entered (Data Transfer $0.00), and RDS at $415.03.
- **RDS gap of $40.15:** the calculator's RDS line included RDS Proxy ($21.90) and Database Insights ($18.25) by default. Neither is part of the workload. Removing them gives $374.88, the same as the draft.
- **Egress allowance:** the draft assumed a 100 GB free allowance ($175.32); the calculator charged all 2,048 GB ($184.32). I used the calculator's figure.
- **Units:** the draft used decimal units (3,000 / 2,000 / 5,000 GB); the calculator used binary units (3,072 / 2,048 / 5,120 GB).
- **Still unverified:** the public IPv4 rate, the Savings Plan discount, Redis and database downsizing prices, CDN prices, and Standard-IA prices. They are labeled "Unverified" in the app.

## QA Test Summary

Check each box and fill in the result after you test it live.

- [ ] **1. Functional calculation**
  - [ ] Baseline total sums all default line items ($1,340.89). Result: ______
  - [ ] Toggling Savings Plan, CDN, VPC endpoint, cache, and lifecycle levers updates totals without a page refresh. Result: ______
  - [ ] Optimized cost + savings = baseline cost, for at least 3 lever combinations. Result: ______
- [ ] **2. Boundary and edge cases**
  - [ ] Zero traffic gives no NaN and no broken layout. Result: ______
  - [ ] Negative numbers are treated as 0 with a message. Result: ______
  - [ ] 10,000,000 daily active users and very large values do not break the layout. Result: ______
  - [ ] Reset returns the app to baseline defaults. Result: ______
- [ ] **3. UI and responsive design**
  - [ ] Desktop 1920x1080 renders cleanly. Result: ______
  - [ ] Mobile viewport in DevTools device emulation renders cleanly. Result: ______
- [ ] **4. Console and asset health**
  - [ ] DevTools Console shows zero errors and warnings. Result: ______
  - [ ] Network tab shows no 404s. Result: ______
