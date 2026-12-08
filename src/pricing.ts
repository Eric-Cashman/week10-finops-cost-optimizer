// All prices and cost math live here so audit corrections are one-file changes.
// Region: AWS US West (Oregon), us-west-2. A month is 730 hours.

export const HOURS_PER_MONTH = 730
export const MAX_INPUT = 1_000_000_000

export type Category = 'Compute' | 'Database' | 'Networking' | 'Storage'

export type Source = 'calculator' | 'aws-page' | 'unverified'

/** Workload inputs (what the application consumes each month). */
export interface Workload {
  instances: number
  dbStorageGb: number
  natGb: number
  egressGb: number
  s3Gb: number
  s3PutRequests: number
  s3GetRequests: number
  dailyActiveUsers: number
  monthlyRequests: number
}

export const DEFAULT_WORKLOAD: Workload = {
  instances: 4,
  dbStorageGb: 500,
  natGb: 3072, // 3 TB
  egressGb: 2048, // 2 TB
  s3Gb: 5120, // 5 TB
  s3PutRequests: 500_000,
  s3GetRequests: 2_000_000,
  dailyActiveUsers: 50_000,
  monthlyRequests: 15_000_000,
}

/** The optimization levers a user can switch on. */
export interface Levers {
  rightSize: boolean
  savingsPlan: boolean
  cacheDownsize: boolean
  s3Endpoint: boolean
  cdn: boolean
  lifecycle: boolean
}

export const DEFAULT_LEVERS: Levers = {
  rightSize: false,
  savingsPlan: false,
  cacheDownsize: false,
  s3Endpoint: false,
  cdn: false,
  lifecycle: false,
}

export interface Rate {
  key: string
  label: string
  value: number
  unit: string
  source: Source
}

/** Unit prices behind the baseline bill. */
export const RATES = {
  ec2T3XlargeHourly: 0.1664,
  ec2T3LargeHourly: 0.0832,
  rdsM5LargeMultiAzHourly: 0.356,
  rdsGp3MultiAzPerGb: 0.23,
  natGatewayHourly: 0.045,
  natPerGb: 0.045,
  egressPerGb: 0.09,
  s3StandardPerGb: 0.023,
  s3PutPer1000: 0.005,
  s3GetPer1000: 0.0004,
  publicIpv4Hourly: 0.005,
} as const

export const RATE_TABLE: Rate[] = [
  { key: 'ec2T3XlargeHourly', label: 'EC2 t3.xlarge, Linux, On-Demand', value: RATES.ec2T3XlargeHourly, unit: '$/hr', source: 'calculator' },
  { key: 'ec2T3LargeHourly', label: 'EC2 t3.large, Linux, On-Demand', value: RATES.ec2T3LargeHourly, unit: '$/hr', source: 'calculator' },
  { key: 'rdsM5LargeMultiAzHourly', label: 'RDS PostgreSQL db.m5.large, Multi-AZ', value: RATES.rdsM5LargeMultiAzHourly, unit: '$/hr', source: 'calculator' },
  { key: 'rdsGp3MultiAzPerGb', label: 'RDS gp3 storage, Multi-AZ', value: RATES.rdsGp3MultiAzPerGb, unit: '$/GB-month', source: 'calculator' },
  { key: 'natGatewayHourly', label: 'NAT gateway, per gateway-hour', value: RATES.natGatewayHourly, unit: '$/hr', source: 'calculator' },
  { key: 'natPerGb', label: 'NAT gateway data processed', value: RATES.natPerGb, unit: '$/GB', source: 'calculator' },
  { key: 'egressPerGb', label: 'Data transfer out to internet', value: RATES.egressPerGb, unit: '$/GB', source: 'calculator' },
  { key: 's3StandardPerGb', label: 'S3 Standard storage', value: RATES.s3StandardPerGb, unit: '$/GB-month', source: 'calculator' },
  { key: 's3PutPer1000', label: 'S3 PUT/COPY/POST/LIST requests', value: RATES.s3PutPer1000, unit: '$/1,000', source: 'calculator' },
  { key: 's3GetPer1000', label: 'S3 GET requests', value: RATES.s3GetPer1000, unit: '$/1,000', source: 'calculator' },
  { key: 'publicIpv4Hourly', label: 'Public IPv4 address', value: RATES.publicIpv4Hourly, unit: '$/hr', source: 'unverified' },
]

/** Lever parameters. Change these in the UI; none are verified yet. */
export interface Assumptions {
  savingsPlanDiscountPct: number
  cacheNodes: number
  cacheNodeHourly: number
  dbDownsizedMultiAzHourly: number
  s3EndpointSharePct: number
  cdnOffloadPct: number
  cdnPerGb: number
  cdnFreeGb: number
  lifecycleColdPct: number
  s3IaPerGb: number
  iaRetrievalPct: number
  iaRetrievalPerGb: number
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  savingsPlanDiscountPct: 28,
  cacheNodes: 2,
  cacheNodeHourly: 0.032,
  dbDownsizedMultiAzHourly: 0.29,
  s3EndpointSharePct: 60,
  cdnOffloadPct: 60,
  cdnPerGb: 0.085,
  cdnFreeGb: 1024,
  lifecycleColdPct: 70,
  s3IaPerGb: 0.0125,
  iaRetrievalPct: 5,
  iaRetrievalPerGb: 0.01,
}

export interface LineItem {
  id: string
  label: string
  category: Category
  baseline: number
  optimized: number
}

export interface UnitCosts {
  per10kRequests: number | null
  perUser: number | null
}

export interface Result {
  lines: LineItem[]
  baseline: number
  optimized: number
  savings: number
  savingsPct: number
  baselineCents: number
  optimizedCents: number
  savingsCents: number
  baselineUnit: UnitCosts
  optimizedUnit: UnitCosts
  byCategory: { category: Category; baseline: number; optimized: number }[]
}

/** Turns anything (NaN, Infinity, negatives, absurd values) into a safe number. */
export function sanitize(value: number, max: number = MAX_INPUT): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(value, 0), max)
}

export function sanitizePct(value: number): number {
  return sanitize(value, 100)
}

function toCents(dollars: number): number {
  return Math.round(dollars * 100)
}

function unitCosts(total: number, w: Workload): UnitCosts {
  return {
    per10kRequests: w.monthlyRequests > 0 ? total / (w.monthlyRequests / 10_000) : null,
    perUser: w.dailyActiveUsers > 0 ? total / w.dailyActiveUsers : null,
  }
}

const CATEGORIES: Category[] = ['Compute', 'Database', 'Networking', 'Storage']

export function calculate(
  workloadIn: Workload,
  levers: Levers,
  assumptionsIn: Assumptions,
): Result {
  const w: Workload = {
    instances: sanitize(workloadIn.instances),
    dbStorageGb: sanitize(workloadIn.dbStorageGb),
    natGb: sanitize(workloadIn.natGb),
    egressGb: sanitize(workloadIn.egressGb),
    s3Gb: sanitize(workloadIn.s3Gb),
    s3PutRequests: sanitize(workloadIn.s3PutRequests),
    s3GetRequests: sanitize(workloadIn.s3GetRequests),
    dailyActiveUsers: sanitize(workloadIn.dailyActiveUsers),
    monthlyRequests: sanitize(workloadIn.monthlyRequests),
  }
  const a: Assumptions = {
    savingsPlanDiscountPct: sanitizePct(assumptionsIn.savingsPlanDiscountPct),
    cacheNodes: sanitize(assumptionsIn.cacheNodes, 100),
    cacheNodeHourly: sanitize(assumptionsIn.cacheNodeHourly, 1000),
    dbDownsizedMultiAzHourly: sanitize(assumptionsIn.dbDownsizedMultiAzHourly, 1000),
    s3EndpointSharePct: sanitizePct(assumptionsIn.s3EndpointSharePct),
    cdnOffloadPct: sanitizePct(assumptionsIn.cdnOffloadPct),
    cdnPerGb: sanitize(assumptionsIn.cdnPerGb, 1000),
    cdnFreeGb: sanitize(assumptionsIn.cdnFreeGb),
    lifecycleColdPct: sanitizePct(assumptionsIn.lifecycleColdPct),
    s3IaPerGb: sanitize(assumptionsIn.s3IaPerGb, 1000),
    iaRetrievalPct: sanitizePct(assumptionsIn.iaRetrievalPct),
    iaRetrievalPerGb: sanitize(assumptionsIn.iaRetrievalPerGb, 1000),
  }
  const H = HOURS_PER_MONTH

  // Compute: right-size first, then apply the savings plan to the new rate (discounts compound).
  const ec2Base = w.instances * RATES.ec2T3XlargeHourly * H
  const ec2Rate = levers.rightSize ? RATES.ec2T3LargeHourly : RATES.ec2T3XlargeHourly
  const ec2Discount = levers.savingsPlan ? 1 - a.savingsPlanDiscountPct / 100 : 1
  const ec2Opt = w.instances * ec2Rate * ec2Discount * H

  // Database: the cache lets the DB drop one size, but Multi-AZ always stays on.
  const dbBase = RATES.rdsM5LargeMultiAzHourly * H
  const dbOpt = levers.cacheDownsize ? a.dbDownsizedMultiAzHourly * H : dbBase
  const cacheOpt = levers.cacheDownsize ? a.cacheNodes * a.cacheNodeHourly * H : 0
  const dbStorage = w.dbStorageGb * RATES.rdsGp3MultiAzPerGb

  // Networking
  const natHours = RATES.natGatewayHourly * H
  const natDataBase = w.natGb * RATES.natPerGb
  const natDataOpt = levers.s3Endpoint
    ? w.natGb * (1 - a.s3EndpointSharePct / 100) * RATES.natPerGb
    : natDataBase
  const ipv4 = RATES.publicIpv4Hourly * H

  const egressBase = w.egressGb * RATES.egressPerGb
  const offloaded = w.egressGb * (a.cdnOffloadPct / 100)
  const egressOpt = levers.cdn
    ? (w.egressGb - offloaded) * RATES.egressPerGb +
      Math.max(0, offloaded - a.cdnFreeGb) * a.cdnPerGb
    : egressBase

  // Storage
  const s3StorageBase = w.s3Gb * RATES.s3StandardPerGb
  const coldGb = w.s3Gb * (a.lifecycleColdPct / 100)
  const hotGb = w.s3Gb - coldGb
  const s3StorageOpt = levers.lifecycle
    ? hotGb * RATES.s3StandardPerGb +
      coldGb * a.s3IaPerGb +
      coldGb * (a.iaRetrievalPct / 100) * a.iaRetrievalPerGb
    : s3StorageBase
  const s3Requests =
    (w.s3PutRequests / 1000) * RATES.s3PutPer1000 +
    (w.s3GetRequests / 1000) * RATES.s3GetPer1000

  const lines: LineItem[] = [
    { id: 'ec2', label: 'EC2 compute', category: 'Compute', baseline: ec2Base, optimized: ec2Opt },
    { id: 'rds-instance', label: 'RDS instance (Multi-AZ)', category: 'Database', baseline: dbBase, optimized: dbOpt },
    { id: 'cache', label: 'Redis cache (ElastiCache)', category: 'Database', baseline: 0, optimized: cacheOpt },
    { id: 'rds-storage', label: 'RDS storage (gp3)', category: 'Database', baseline: dbStorage, optimized: dbStorage },
    { id: 'nat-hours', label: 'NAT gateway hours', category: 'Networking', baseline: natHours, optimized: natHours },
    { id: 'nat-data', label: 'NAT gateway data processed', category: 'Networking', baseline: natDataBase, optimized: natDataOpt },
    { id: 'ipv4', label: 'Public IPv4 address', category: 'Networking', baseline: ipv4, optimized: ipv4 },
    { id: 'egress', label: 'Internet egress / CDN', category: 'Networking', baseline: egressBase, optimized: egressOpt },
    { id: 's3-storage', label: 'S3 storage', category: 'Storage', baseline: s3StorageBase, optimized: s3StorageOpt },
    { id: 's3-requests', label: 'S3 requests', category: 'Storage', baseline: s3Requests, optimized: s3Requests },
  ]

  const baselineSum = lines.reduce((sum, l) => sum + l.baseline, 0)
  const optimizedSum = lines.reduce((sum, l) => sum + l.optimized, 0)

  // Integer cents make "optimized + savings = baseline" hold exactly on screen.
  const baselineCents = toCents(baselineSum)
  const optimizedCents = toCents(optimizedSum)
  const savingsCents = baselineCents - optimizedCents

  const byCategory = CATEGORIES.map((category) => {
    const inCat = lines.filter((l) => l.category === category)
    return {
      category,
      baseline: inCat.reduce((s, l) => s + l.baseline, 0),
      optimized: inCat.reduce((s, l) => s + l.optimized, 0),
    }
  })

  return {
    lines,
    baseline: baselineCents / 100,
    optimized: optimizedCents / 100,
    savings: savingsCents / 100,
    savingsPct: baselineCents > 0 ? (savingsCents / baselineCents) * 100 : 0,
    baselineCents,
    optimizedCents,
    savingsCents,
    baselineUnit: unitCosts(baselineSum, w),
    optimizedUnit: unitCosts(optimizedSum, w),
    byCategory,
  }
}
