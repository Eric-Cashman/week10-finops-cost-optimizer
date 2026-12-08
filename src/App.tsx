import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  DEFAULT_ASSUMPTIONS,
  DEFAULT_LEVERS,
  DEFAULT_WORKLOAD,
  MAX_INPUT,
  RATE_TABLE,
  calculate,
  sanitize,
  type Assumptions,
  type Levers,
  type Workload,
} from './pricing'
import './App.css'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const compactMoney = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

function fmtMoney(value: number): string {
  return money.format(value)
}

function fmtSigned(value: number): string {
  if (value === 0) return fmtMoney(0)
  return `${value < 0 ? '−' : '+'}${fmtMoney(Math.abs(value))}`
}

function fmtUnit(value: number | null): string {
  if (value === null) return '—'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 1 ? 4 : 2,
  }).format(value)
}

const LEVER_INFO: { key: keyof Levers; title: string; detail: string; tradeoff: string }[] = [
  {
    key: 'rightSize',
    title: 'Right-size compute',
    detail: 'Move from t3.xlarge to t3.large. Today the fleet averages about 18% CPU.',
    tradeoff: 'Less CPU headroom for traffic spikes.',
  },
  {
    key: 'savingsPlan',
    title: '1-year Compute Savings Plan',
    detail: 'Commit to steady usage for a discount. Applies on top of right-sizing.',
    tradeoff: '1-year financial commitment.',
  },
  {
    key: 'cacheDownsize',
    title: 'Redis cache + smaller database',
    detail: 'A 2-node Redis cache lets the database drop one instance size.',
    tradeoff: 'Adds cache cost and stale-data risk. Multi-AZ stays on.',
  },
  {
    key: 's3Endpoint',
    title: 'S3 gateway VPC endpoint',
    detail: 'Sends S3 traffic around the NAT gateway so it is not billed per GB.',
    tradeoff: 'No availability impact. The S3 share of NAT traffic is an assumption.',
  },
  {
    key: 'cdn',
    title: 'CDN in front of internet egress',
    detail: 'Serves cacheable responses from the edge at the CDN rate.',
    tradeoff: 'Cached content can be briefly stale; adds a layer to operate.',
  },
  {
    key: 'lifecycle',
    title: 'S3 lifecycle to Standard-IA',
    detail: 'Moves cold objects to a cheaper storage class.',
    tradeoff: 'Retrieval fees and a minimum storage duration for cold data.',
  },
]

const WORKLOAD_FIELDS: { key: keyof Workload; label: string; unit: string }[] = [
  { key: 'instances', label: 'Compute instances', unit: 'instances' },
  { key: 'dbStorageGb', label: 'Database storage', unit: 'GB' },
  { key: 'natGb', label: 'Data through NAT gateway', unit: 'GB / month' },
  { key: 'egressGb', label: 'Internet egress', unit: 'GB / month' },
  { key: 's3Gb', label: 'S3 Standard storage', unit: 'GB' },
  { key: 's3PutRequests', label: 'S3 PUT requests', unit: 'per month' },
  { key: 's3GetRequests', label: 'S3 GET requests', unit: 'per month' },
  { key: 'dailyActiveUsers', label: 'Daily active users', unit: 'users' },
  { key: 'monthlyRequests', label: 'API requests', unit: 'per month' },
]

const ASSUMPTION_FIELDS: { key: keyof Assumptions; label: string; unit: string; max?: number }[] = [
  { key: 'savingsPlanDiscountPct', label: 'Savings Plan discount', unit: '%', max: 100 },
  { key: 'cacheNodes', label: 'Redis cache nodes', unit: 'nodes', max: 100 },
  { key: 'cacheNodeHourly', label: 'Redis node price', unit: '$/hr', max: 1000 },
  { key: 'dbDownsizedMultiAzHourly', label: 'Smaller DB, Multi-AZ price', unit: '$/hr', max: 1000 },
  { key: 's3EndpointSharePct', label: 'NAT traffic that is S3', unit: '%', max: 100 },
  { key: 'cdnOffloadPct', label: 'Egress served by CDN', unit: '%', max: 100 },
  { key: 'cdnPerGb', label: 'CDN data transfer price', unit: '$/GB', max: 1000 },
  { key: 'cdnFreeGb', label: 'CDN free allowance', unit: 'GB / month' },
  { key: 'lifecycleColdPct', label: 'S3 data that is cold', unit: '%', max: 100 },
  { key: 's3IaPerGb', label: 'Standard-IA storage price', unit: '$/GB-month', max: 1000 },
  { key: 'iaRetrievalPct', label: 'Cold data retrieved per month', unit: '%', max: 100 },
  { key: 'iaRetrievalPerGb', label: 'IA retrieval price', unit: '$/GB', max: 1000 },
]

interface NumberFieldProps {
  id: string
  label: string
  unit: string
  value: number
  max?: number
  onChange: (value: number) => void
}

function NumberField({ id, label, unit, value, max = MAX_INPUT, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value))
  const typed = draft.trim() === '' ? 0 : Number(draft)
  let note = ''
  if (typed < 0) note = 'Negative values count as 0.'
  else if (typed > max) note = `Capped at ${max.toLocaleString('en-US')}.`

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={draft}
          onChange={(e) => {
            const raw = e.target.value
            setDraft(raw)
            const n = raw.trim() === '' ? 0 : Number(raw)
            onChange(sanitize(n === Number.POSITIVE_INFINITY ? max : n, max))
          }}
          onBlur={() => setDraft(String(value))}
        />
        <span className="unit">{unit}</span>
      </div>
      {note && (
        <p className="field-note" role="status">
          {note}
        </p>
      )}
    </div>
  )
}

function App() {
  const [workload, setWorkload] = useState<Workload>(DEFAULT_WORKLOAD)
  const [levers, setLevers] = useState<Levers>(DEFAULT_LEVERS)
  const [assumptions, setAssumptions] = useState<Assumptions>(DEFAULT_ASSUMPTIONS)
  const [resetCount, setResetCount] = useState(0)

  const result = useMemo(
    () => calculate(workload, levers, assumptions),
    [workload, levers, assumptions],
  )

  const chartData = result.byCategory.map((c) => ({
    category: c.category,
    Baseline: Math.round(c.baseline * 100) / 100,
    Optimized: Math.round(c.optimized * 100) / 100,
  }))

  const setAllLevers = (on: boolean) =>
    setLevers({
      rightSize: on,
      savingsPlan: on,
      cacheDownsize: on,
      s3Endpoint: on,
      cdn: on,
      lifecycle: on,
    })

  const reset = () => {
    setWorkload(DEFAULT_WORKLOAD)
    setLevers(DEFAULT_LEVERS)
    setAssumptions(DEFAULT_ASSUMPTIONS)
    setResetCount((n) => n + 1)
  }

  const savingsClass = result.savingsCents < 0 ? 'neg' : result.savingsCents > 0 ? 'pos' : ''

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>FinOps Cost Optimizer</h1>
          <p className="sub">
            Monthly AWS cost for a multi-tier web app in US West (Oregon). Toggle optimizations
            and watch the bill change.
          </p>
        </div>
        <button type="button" className="btn" onClick={reset}>
          Reset to baseline
        </button>
      </header>

      <section aria-label="Cost summary" aria-live="polite" className="summary">
        <div className="card">
          <span className="card-label">Monthly baseline</span>
          <span className="card-value">{fmtMoney(result.baseline)}</span>
        </div>
        <div className="card">
          <span className="card-label">Monthly optimized</span>
          <span className="card-value">{fmtMoney(result.optimized)}</span>
        </div>
        <div className="card">
          <span className="card-label">Total savings</span>
          <span className={`card-value ${savingsClass}`}>{fmtSigned(result.savings)}</span>
        </div>
        <div className="card">
          <span className="card-label">Percent saved</span>
          <span className={`card-value ${savingsClass}`}>{result.savingsPct.toFixed(1)}%</span>
        </div>
      </section>
      <p className="check" data-testid="invariant">
        Check: optimized {fmtMoney(result.optimized)} + savings {fmtMoney(result.savings)} ={' '}
        baseline {fmtMoney(result.baseline)}{' '}
        {result.optimizedCents + result.savingsCents === result.baselineCents ? '✓' : '✗'}
      </p>

      <div className="layout">
        <div className="controls">
          <section className="panel" aria-labelledby="levers-h">
            <div className="panel-head">
              <h2 id="levers-h">Optimization levers</h2>
              <div className="mini-actions">
                <button type="button" className="link" onClick={() => setAllLevers(true)}>
                  All on
                </button>
                <button type="button" className="link" onClick={() => setAllLevers(false)}>
                  All off
                </button>
              </div>
            </div>
            <ul className="levers">
              {LEVER_INFO.map((l) => (
                <li key={l.key}>
                  <label className="lever">
                    <input
                      type="checkbox"
                      checked={levers[l.key]}
                      onChange={(e) => setLevers({ ...levers, [l.key]: e.target.checked })}
                    />
                    <span className="lever-text">
                      <span className="lever-title">{l.title}</span>
                      <span className="lever-detail">{l.detail}</span>
                      <span className="lever-trade">Trade-off: {l.tradeoff}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="safe">
              Not modeled on purpose: Spot instances for stateful tiers and a single-AZ production
              database. Both would cut cost by risking availability.
            </p>
          </section>

          <section className="panel" aria-labelledby="workload-h">
            <h2 id="workload-h">Workload</h2>
            <div className="fields" key={`w-${resetCount}`}>
              {WORKLOAD_FIELDS.map((f) => (
                <NumberField
                  key={f.key}
                  id={`w-${f.key}`}
                  label={f.label}
                  unit={f.unit}
                  value={workload[f.key]}
                  onChange={(v) => setWorkload((w) => ({ ...w, [f.key]: v }))}
                />
              ))}
            </div>
          </section>
        </div>

        <div className="results">
          <section className="panel" aria-labelledby="chart-h">
            <h2 id="chart-h">Baseline vs optimized by category</h2>
            <div
              className="chart"
              role="img"
              aria-label={`Bar chart comparing baseline and optimized monthly cost by category. Baseline ${fmtMoney(result.baseline)}, optimized ${fmtMoney(result.optimized)}.`}
            >
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="category" tick={{ fill: 'var(--text)', fontSize: 12 }} />
                  <YAxis
                    width={64}
                    tick={{ fill: 'var(--text)', fontSize: 12 }}
                    tickFormatter={(v: number) => compactMoney.format(v)}
                  />
                  <Tooltip
                    formatter={(v) => fmtMoney(Number(v))}
                    contentStyle={{
                      background: 'var(--panel)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      color: 'var(--text-h)',
                    }}
                    cursor={{ fill: 'var(--hover)' }}
                  />
                  <Legend />
                  <Bar dataKey="Baseline" fill="var(--c-baseline)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Optimized" fill="var(--c-optimized)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="panel" aria-labelledby="lines-h">
            <h2 id="lines-h">Line items</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="num">Baseline</th>
                    <th scope="col" className="num">Optimized</th>
                    <th scope="col" className="num col-change">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {result.lines.map((l) => {
                    const diff = l.optimized - l.baseline
                    return (
                      <tr key={l.id}>
                        <th scope="row">
                          {l.label}
                          <span className="cat">{l.category}</span>
                        </th>
                        <td className="num">{fmtMoney(l.baseline)}</td>
                        <td className="num">{fmtMoney(l.optimized)}</td>
                        <td className={`num col-change ${diff < -0.005 ? 'pos' : diff > 0.005 ? 'neg' : ''}`}>
                          {Math.abs(diff) < 0.005 ? '—' : fmtSigned(diff)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className="num">{fmtMoney(result.baseline)}</td>
                    <td className="num">{fmtMoney(result.optimized)}</td>
                    <td className={`num col-change ${savingsClass}`}>{fmtSigned(-result.savings)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="panel" aria-labelledby="unit-h">
            <h2 id="unit-h">Unit economics</h2>
            <div className="unit-grid">
              <div className="unit">
                <span className="card-label">Cost per 10,000 requests</span>
                <span className="unit-value">{fmtUnit(result.baselineUnit.per10kRequests)}</span>
                <span className="unit-arrow">→ {fmtUnit(result.optimizedUnit.per10kRequests)}</span>
              </div>
              <div className="unit">
                <span className="card-label">Cost per daily active user</span>
                <span className="unit-value">{fmtUnit(result.baselineUnit.perUser)}</span>
                <span className="unit-arrow">→ {fmtUnit(result.optimizedUnit.perUser)}</span>
              </div>
            </div>
          </section>

          <details className="panel">
            <summary>
              <h2>Pricing assumptions and sources</h2>
            </summary>
            <p className="note">
              Baseline rates match the AWS Pricing Calculator export for US West (Oregon). A month
              is 730 hours. The 100 GB free egress allowance is not applied, matching the
              calculator. The RDS estimate excludes the optional RDS Proxy and Database Insights
              add-ons.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Rate</th>
                    <th scope="col" className="num">Price</th>
                    <th scope="col">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {RATE_TABLE.map((r) => (
                    <tr key={r.key}>
                      <th scope="row">{r.label}</th>
                      <td className="num">
                        ${r.value} {r.unit}
                      </td>
                      <td>
                        <span className={`badge ${r.source === 'unverified' ? 'warn' : ''}`}>
                          {r.source === 'unverified' ? 'Unverified' : 'AWS calculator'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3>Lever assumptions</h3>
            <p className="note">
              <span className="badge warn">Unverified</span> Editable. Check these against the AWS
              Pricing Calculator before relying on the savings.
            </p>
            <div className="fields two" key={`a-${resetCount}`}>
              {ASSUMPTION_FIELDS.map((f) => (
                <NumberField
                  key={f.key}
                  id={`a-${f.key}`}
                  label={f.label}
                  unit={f.unit}
                  max={f.max}
                  value={assumptions[f.key]}
                  onChange={(v) => setAssumptions((a) => ({ ...a, [f.key]: v }))}
                />
              ))}
            </div>
          </details>
        </div>
      </div>
    </div>
  )
}

export default App
