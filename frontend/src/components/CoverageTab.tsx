import type { HealthInfo } from '../api'
import type { PilotSource } from '../pilot'
import type { AgreementData, CoverageData, PilotSummary } from '../types'
import { HonestyStrip } from './HonestyStrip'

interface Props {
  coverage: CoverageData | null
  agreement: AgreementData | null
  summary: PilotSummary | null
  health: HealthInfo | null
  pilotSource: PilotSource
  loading: boolean
  error: string | null
}

function CountBars({
  title,
  counts,
}: {
  title: string
  counts: Record<string, number>
}) {
  const entries = Object.entries(counts)
  const max = Math.max(...entries.map(([, n]) => n), 1)
  return (
    <div className="panel">
      <h2>{title}</h2>
      <div className="count-list">
        {entries.map(([name, n]) => (
          <div className="count-row" key={name}>
            <div>{name}</div>
            <div style={{ textAlign: 'right', fontFamily: 'var(--mono)' }}>{n}</div>
            <div className="bar">
              <div className="fill" style={{ width: `${(n / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function CoverageTab({
  coverage,
  agreement,
  summary,
  health,
  pilotSource,
  loading,
  error,
}: Props) {
  if (loading) return <div className="panel">Loading coverage…</div>
  if (error) return <div className="error-banner">{error}</div>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <HonestyStrip summary={summary} health={health} pilotSource={pilotSource} />

      <div className="tiles">
        <div className="tile">
          <div className="label">Dataset cases</div>
          <div className="value">{coverage?.n_cases_dataset ?? '—'}</div>
        </div>
        <div className="tile">
          <div className="label">Selected pilot n</div>
          <div className="value">{summary?.n_cases ?? coverage?.n_cases_pilot ?? '—'}</div>
        </div>
        <div className="tile">
          <div className="label">Dev / test</div>
          <div className="value">
            {coverage?.n_cases_dev ?? '—'} / {coverage?.n_cases_test ?? '—'}
          </div>
        </div>
        <div className="tile">
          <div className="label">Agreement slice</div>
          <div className="value">{agreement?.n_cases ?? '—'}</div>
        </div>
      </div>

      {agreement ? (
        <div className="panel">
          <h2>Inter-annotator agreement</h2>
          <p className="hint">
            {agreement.n_cases}-case double-label slice
            {agreement.min_kappa_threshold != null
              ? ` (min κ ${agreement.min_kappa_threshold})`
              : ''}
            . {agreement.notes ?? ''}
          </p>
          <table className="heatmap" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th className="cat">Field</th>
                <th>n</th>
                <th>Agree %</th>
                <th>κ</th>
              </tr>
            </thead>
            <tbody>
              {agreement.fields.map((row) => (
                <tr key={row.field}>
                  <th className="cat">{row.field}</th>
                  <td>{row.n}</td>
                  <td>{row.agree_pct.toFixed(1)}</td>
                  <td>{row.kappa.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="grid-2">
        {coverage ? (
          <CountBars title="Cases by category" counts={coverage.by_category} />
        ) : (
          <div className="panel">No coverage data.</div>
        )}
        {coverage ? (
          <CountBars title="Cases by annotator" counts={coverage.by_annotator} />
        ) : null}
      </div>
    </div>
  )
}
