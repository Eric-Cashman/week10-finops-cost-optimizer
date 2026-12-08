# AI Prompt Log

AI tool used: Claude (Anthropic), in a single chat session on Dec 5-6, 2026.

The messages below are the ones I sent that produced the cost draft, the audit, and the documentation. Questions about git setup, repo naming, and terminal errors are left out because they did not affect the cost analysis.

## Prompt 1: Starting the assignment

The assignment page (FinOps Architecture: Cost Modeling, Waste Analysis, and Optimization Modeling) was attached as a text file.

```text
Could you please help me with this assignment step-by-step?
```

Claude replied with a plan. It proposed AWS, React + TypeScript + Vite, the assignment's sample workload, and us-west-2 pricing, and it asked me to confirm.

## Prompt 2: Confirming and generating the draft

```text
yes
```

Claude generated the unverified draft: a baseline cost breakdown, an optimization plan with five levers, the calculator formulas, and an audit checklist. It used web search to look up AWS rates. The draft is based on the workload profile in the assignment's sample prompt (4 x t3.xlarge, Multi-AZ db.m5.large PostgreSQL with 500 GB gp3, 3 TB NAT processing, 2 TB egress, 5 TB S3).

## Prompt 3: Learning how to run the audit

```text
teach me how to open for 2 and give me the draft to use
```

Claude explained how to use the AWS Pricing Calculator and gave a table of the draft numbers to compare against.

## Prompt 4: Calculator export for the audit

I attached the PDF export from the AWS Pricing Calculator with no accompanying text.

Claude compared it to the draft: EC2 and S3 matched; the VPC, Data Transfer, and RDS rows were misconfigured or differed from the draft.

## Prompt 5: Documentation files

```text
Create a Claude Doc from your last answer.
```

```text
ok give me the prompt.md and the readme.md
```

## Reference: the assignment's sample prompt

This is the sample prompt from the assignment. I did not paste it into the AI unchanged; the draft was built from the same workload profile in the conversation above.

```text
Act as a senior Cloud Solutions Architect and FinOps specialist. I need to model and optimize the monthly cloud infrastructure costs for a web application hosted on [AWS/GCP/Azure].

The Baseline Application Profile:

- Compute: 4x always-on VMs (e.g., t3.xlarge / 4 vCPU, 16GB RAM) running On-Demand at ~18% average CPU utilization.

- Database: 1x Multi-AZ Managed PostgreSQL instance (e.g., db.m5.large, 2 vCPU, 8GB RAM, 500GB GP3 SSD, 2000 provisioned IOPS).

- Networking & Egress: Public NAT Gateway processing 3 TB/month of outbound traffic, plus 2 TB/month internet egress.

- Storage: 5 TB of S3 Standard object storage receiving 500,000 PUT requests and 2,000,000 GET requests monthly.

- Caching: None currently implemented.
```

## Add later

When I ask the AI for the calculator code, paste that exact message here as Prompt 6.