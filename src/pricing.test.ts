import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ASSUMPTIONS,
  DEFAULT_LEVERS,
  DEFAULT_WORKLOAD,
  HOURS_PER_MONTH,
  RATES,
  calculate,
  sanitize,
  type Levers,
} from './pricing'

const run = (levers: Partial<Levers> = {}, workload = DEFAULT_WORKLOAD) =>
  calculate(workload, { ...DEFAULT_LEVERS, ...levers }, DEFAULT_ASSUMPTIONS)

const line = (result: ReturnType<typeof run>, id: string) => {
  const found = result.lines.find((l) => l.id === id)
  if (!found) throw new Error(`missing line ${id}`)
  return found
}

describe('baseline matches the AWS Pricing Calculator export', () => {
  const r = run()

  it('EC2: 4 x t3.xlarge', () => {
    expect(line(r, 'ec2').baseline).toBeCloseTo(485.89, 2)
  })
  it('RDS: instance + storage, no Proxy or Database Insights', () => {
    expect(line(r, 'rds-instance').baseline).toBeCloseTo(259.88, 2)
    expect(line(r, 'rds-storage').baseline).toBeCloseTo(115.0, 2)
  })
  it('NAT gateway: hours + 3,072 GB', () => {
    const nat = line(r, 'nat-hours').baseline + line(r, 'nat-data').baseline
    expect(nat).toBeCloseTo(171.09, 2)
  })
  it('Data transfer out: 2,048 GB with no free allowance', () => {
    expect(line(r, 'egress').baseline).toBeCloseTo(184.32, 2)
  })
  it('S3: 5,120 GB + requests', () => {
    const s3 = line(r, 's3-storage').baseline + line(r, 's3-requests').baseline
    expect(s3).toBeCloseTo(121.06, 2)
  })
  it('total', () => {
    expect(r.baseline).toBeCloseTo(1340.89, 2)
  })
})

describe('levers', () => {
  it('no levers means no savings', () => {
    const r = run()
    expect(r.optimized).toBe(r.baseline)
    expect(r.savings).toBe(0)
    expect(r.savingsPct).toBe(0)
  })

  it('right-sizing alone uses the t3.large rate', () => {
    const r = run({ rightSize: true })
    expect(line(r, 'ec2').optimized).toBeCloseTo(4 * RATES.ec2T3LargeHourly * HOURS_PER_MONTH, 6)
  })

  it('savings plan alone discounts the t3.xlarge rate', () => {
    const r = run({ savingsPlan: true })
    expect(line(r, 'ec2').optimized).toBeCloseTo(485.888 * 0.72, 3)
  })

  it('right-size + savings plan compound multiplicatively, not additively', () => {
    const r = run({ rightSize: true, savingsPlan: true })
    expect(line(r, 'ec2').optimized).toBeCloseTo(4 * 0.0832 * 0.72 * 730, 3)
  })

  it('cache lever adds cache cost and keeps Multi-AZ DB pricing', () => {
    const r = run({ cacheDownsize: true })
    expect(line(r, 'cache').optimized).toBeCloseTo(2 * 0.032 * 730, 3)
    expect(line(r, 'rds-instance').optimized).toBeCloseTo(0.29 * 730, 3)
  })

  it('S3 endpoint removes the S3 share of NAT data processing', () => {
    const r = run({ s3Endpoint: true })
    expect(line(r, 'nat-data').optimized).toBeCloseTo(138.24 * 0.4, 2)
    expect(line(r, 'nat-hours').optimized).toBeCloseTo(32.85, 2)
  })

  it('CDN prices offloaded traffic at the CDN rate after the free amount', () => {
    const r = run({ cdn: true })
    const offloaded = 2048 * 0.6
    const expected = (2048 - offloaded) * 0.09 + (offloaded - 1024) * 0.085
    expect(line(r, 'egress').optimized).toBeCloseTo(expected, 6)
  })

  it('lifecycle moves cold data to Standard-IA and charges retrieval', () => {
    const r = run({ lifecycle: true })
    const cold = 5120 * 0.7
    const expected = (5120 - cold) * 0.023 + cold * 0.0125 + cold * 0.05 * 0.01
    expect(line(r, 's3-storage').optimized).toBeCloseTo(expected, 6)
  })

  it('optimized + savings = baseline for all 64 lever combinations', () => {
    const keys = Object.keys(DEFAULT_LEVERS) as (keyof Levers)[]
    for (let mask = 0; mask < 1 << keys.length; mask++) {
      const levers = { ...DEFAULT_LEVERS }
      keys.forEach((k, i) => {
        levers[k] = Boolean(mask & (1 << i))
      })
      const r = calculate(DEFAULT_WORKLOAD, levers, DEFAULT_ASSUMPTIONS)
      expect(r.optimizedCents + r.savingsCents).toBe(r.baselineCents)
    }
  })

  it('all levers on gives a positive saving at the default workload', () => {
    const all = { rightSize: true, savingsPlan: true, cacheDownsize: true, s3Endpoint: true, cdn: true, lifecycle: true }
    const r = run(all)
    expect(r.savings).toBeGreaterThan(0)
    expect(r.savingsPct).toBeGreaterThan(0)
    expect(r.savingsPct).toBeLessThan(100)
  })
})

describe('edge cases', () => {
  const allFinite = (r: ReturnType<typeof run>) => {
    const numbers = [
      r.baseline, r.optimized, r.savings, r.savingsPct,
      ...r.lines.flatMap((l) => [l.baseline, l.optimized]),
      ...r.byCategory.flatMap((c) => [c.baseline, c.optimized]),
    ]
    return numbers.every((n) => Number.isFinite(n))
  }

  const zero = {
    instances: 0, dbStorageGb: 0, natGb: 0, egressGb: 0, s3Gb: 0,
    s3PutRequests: 0, s3GetRequests: 0, dailyActiveUsers: 0, monthlyRequests: 0,
  }

  it('zero traffic produces no NaN and null unit costs', () => {
    const r = run({}, zero)
    expect(allFinite(r)).toBe(true)
    expect(r.baselineUnit.per10kRequests).toBeNull()
    expect(r.baselineUnit.perUser).toBeNull()
  })

  it('zero baseline never divides by zero when all levers are on', () => {
    const all = { rightSize: true, savingsPlan: true, cacheDownsize: true, s3Endpoint: true, cdn: true, lifecycle: true }
    const r = calculate(zero, { ...DEFAULT_LEVERS, ...all }, DEFAULT_ASSUMPTIONS)
    expect(allFinite(r)).toBe(true)
  })

  it('negative, NaN and Infinity inputs are treated as 0', () => {
    expect(sanitize(-5)).toBe(0)
    expect(sanitize(Number.NaN)).toBe(0)
    expect(sanitize(Number.POSITIVE_INFINITY)).toBe(0)
    const r = run({}, { ...DEFAULT_WORKLOAD, natGb: -100, egressGb: Number.NaN })
    expect(line(r, 'nat-data').baseline).toBe(0)
    expect(line(r, 'egress').baseline).toBe(0)
    expect(allFinite(r)).toBe(true)
  })

  it('10,000,000 users stays finite and gives a per-user cost', () => {
    const r = run({}, { ...DEFAULT_WORKLOAD, dailyActiveUsers: 10_000_000 })
    expect(allFinite(r)).toBe(true)
    expect(r.baselineUnit.perUser).toBeCloseTo(r.baseline / 10_000_000, 6)
  })

  it('absurdly large values are capped', () => {
    expect(sanitize(1e30)).toBe(1_000_000_000)
    const r = run({}, { ...DEFAULT_WORKLOAD, egressGb: 1e30 })
    expect(allFinite(r)).toBe(true)
  })

  it('percent assumptions above 100 are capped so costs never go negative', () => {
    const r = calculate(
      DEFAULT_WORKLOAD,
      { ...DEFAULT_LEVERS, savingsPlan: true, s3Endpoint: true, cdn: true, lifecycle: true },
      { ...DEFAULT_ASSUMPTIONS, savingsPlanDiscountPct: 500, s3EndpointSharePct: 500, cdnOffloadPct: 500, lifecycleColdPct: 500 },
    )
    expect(r.lines.every((l) => l.optimized >= 0)).toBe(true)
  })
})
