import { useMemo } from 'react'
import {
  buildHeatmap,
  cellAt,
  isLiveUnpromising,
  sourceDescription,
  type PilotSource,
} from '../pilot'
import type { PerCaseRow, PilotSummary } from '../types'
import { SYSTEM_LABELS, SYSTEM_ORDER } from '../types'

const ACTION_COLORS: Record<string, string> = {
  PROMOTE: '#5ecf7a',
  ATTACH_EVIDENCE: '#3dd6c6',
  KEEP_EPISODIC: '#5b8def',
  QUARANTINE: '#e8a54b',
  REVISE: '#c084fc',
  REJECT: '#e05a6a',
  ESCALATE_FOR_REVIEW: '#8494b0',
}

interface Props {
  summary: PilotSummary | null
  perCase: PerCaseRow[]
  loading: boolean
  error: string | null
  pilotSource: PilotSource
}

function fmtMetric(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) return '—'
  return value.toFixed(digits)
}

export function ResultsTab({ summary, perCase, loading, error, pilotSource }: Props) {
  const heatmap = useMemo(() => buildHeatmap(perCase), [perCase])
  const unpromising = isLiveUnpromising(summary)

  if (loading) return <div className="panel">Loading pilot results…</div>
  if (error) return <div className="error-banner">{error}</div>
  if (!summary) return <div className="panel">No summary loaded.</div>

  const council = summary.systems.proposed_council
  const maxF1 = Math.max(
    ...SYSTEM_ORDER.map((s) => summary.systems[s]?.final_action_macro_f1 ?? 0),
    0.01,
  )
  const sourceLabel = sourceDescription(pilotSource, summary)
  const caseHint =
    pilotSource === 'live'
      ? unpromising
        ? 'Action mix over the live probe cases that completed before early stop.'
        : 'Action mix over the live Groq probe cases (single_judge + council).'
      : pilotSource === 'test'
        ? summary.live
          ? 'Action mix over the 60 test-split cases (live Judge where filled).'
          : 'Action mix over the 60 test-split cases (FakeJudge offline).'
        : summary.live
          ? 'Action mix over the 63 dev cases (live Judge).'
          : 'Action mix over the same 63 dev cases. Direct storage promotes all; static RAG keeps all episodic.'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {unpromising ? (
        <div className="warn-banner" role="status">
          <strong>NOT PROMISING</strong> — live probe stopped early
          {summary.stop_reason ? ` (${summary.stop_reason})` : ''}. Model{' '}
          <code>{summary.model}</code>
          {summary.n_requested != null
            ? ` · completed ${summary.n_cases}/${summary.n_requested}`
            : ` · n=${summary.n_cases}`}
          {council?.error_rate != null ? ` · error_rate=${council.error_rate}` : ''}. This is a
          provider failure signal, not a SEKF quality result.
        </div>
      ) : null}

      {summary.single_judge_fill?.startsWith("offline") ? (
        <div className="warn-banner" role="status">
          <strong>Single judge</strong> was filled offline (
          <code>{summary.single_judge_fill}</code>). Not a live LLM baseline.
        </div>
      ) : null}
      {summary.live && summary.honest ? (
        <div className="panel" style={{ padding: "0.65rem 0.8rem" }}>
          <p className="hint" style={{ margin: 0 }}>
            Live provider results · model <code>{summary.model}</code>
            {summary.llm_base_url ? (
              <>
                {" "}
                · <code>{summary.llm_base_url}</code>
              </>
            ) : null}
            {summary.single_judge_fill?.startsWith("live") ? " · single_judge live" : ""}
            {summary.council_fill?.startsWith("live") ? " · council live" : ""}
            . Refresh if charts look stale.
          </p>
        </div>
      ) : null}

      <div className="grid-2">
        <div className="panel">
          <h2>SEKF vs baselines — macro-F1</h2>
          <p className="hint">
            {sourceLabel}. Council {fmtMetric(council?.final_action_macro_f1)}; best baseline
            latest-write-wins {fmtMetric(summary.systems.latest_write_wins?.final_action_macro_f1)}.
          </p>
          <div className="bar-chart">
            {SYSTEM_ORDER.map((sys) => {
              const row = summary.systems[sys]
              if (row == null) {
                return (
                  <div className="bar-row" key={sys}>
                    <div className="name">{SYSTEM_LABELS[sys]}</div>
                    <div className="bar-track" />
                    <div className="num">n/a</div>
                  </div>
                )
              }
              const pct = (row.final_action_macro_f1 / maxF1) * 100
              return (
                <div className="bar-row" key={sys}>
                  <div className="name">{SYSTEM_LABELS[sys]}</div>
                  <div className="bar-track">
                    <div
                      className={`bar-fill${sys === 'proposed_council' ? ' council' : ''}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="num">{fmtMetric(row.final_action_macro_f1)}</div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="panel">
          <h2>Headline tiles</h2>
          <div className="tiles">
            <div className="tile">
              <div className="label">Council F1</div>
              <div className="value">{fmtMetric(council?.final_action_macro_f1)}</div>
            </div>
            <div className="tile">
              <div className="label">Promotion precision</div>
              <div className={`value${council?.promotion_precision == null ? ' muted' : ''}`}>
                {fmtMetric(council?.promotion_precision)}
              </div>
            </div>
            <div className="tile">
              <div className="label">Revision accuracy</div>
              <div className={`value${council?.revision_accuracy == null ? ' muted' : ''}`}>
                {fmtMetric(council?.revision_accuracy)}
              </div>
            </div>
            <div className="tile">
              <div className="label">
                {pilotSource === 'live' ? 'Council errors' : 'Contradiction F1'}
              </div>
              <div className="value muted">
                {pilotSource === 'live'
                  ? `${council?.errors ?? 0}${council?.error_rate != null ? ` (${council.error_rate})` : ''}`
                  : council?.contradiction_f1_refuted == null
                    ? '— (fake Judge)'
                    : fmtMetric(council.contradiction_f1_refuted)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <h2>What each system decides</h2>
        <p className="hint">{caseHint}</p>
        <div className="bar-chart">
          {SYSTEM_ORDER.map((sys) => {
            const row = summary.systems[sys]
            if (row == null) {
              return (
                <div className="bar-row" key={sys}>
                  <div className="name">{SYSTEM_LABELS[sys]}</div>
                  <div className="action-stack" />
                  <div className="num">—</div>
                </div>
              )
            }
            const actions = row.predicted_actions || {}
            const total = Object.values(actions).reduce((a, b) => a + b, 0) || 1
            return (
              <div className="bar-row" key={sys}>
                <div className="name">{SYSTEM_LABELS[sys]}</div>
                <div className="action-stack">
                  {Object.entries(actions).map(([action, count]) => (
                    <div
                      key={action}
                      className="action-seg"
                      title={`${action}: ${count}`}
                      style={{
                        width: `${(count / total) * 100}%`,
                        background: ACTION_COLORS[action] ?? '#8494b0',
                      }}
                    />
                  ))}
                </div>
                <div className="num">{total}</div>
              </div>
            )
          })}
        </div>
        <div className="legend">
          {Object.entries(ACTION_COLORS).map(([action, color]) => (
            <span key={action}>
              <i className="swatch" style={{ background: color }} />
              {action}
            </span>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>Category heatmap — accuracy</h2>
        <p className="hint">
          Cell = fraction of cases where predicted final action matches gold. Darker teal = higher.
        </p>
        <div className="heatmap-wrap">
          <table className="heatmap">
            <thead>
              <tr>
                <th className="cat">Category</th>
                {SYSTEM_ORDER.map((sys) => (
                  <th key={sys}>{SYSTEM_LABELS[sys]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatmap.categories.length === 0 ? (
                <tr>
                  <td colSpan={SYSTEM_ORDER.length + 1} style={{ color: 'var(--text-dim)' }}>
                    No per-case rows for this source.
                  </td>
                </tr>
              ) : (
                heatmap.categories.map((category) => (
                  <tr key={category}>
                    <th className="cat">{category}</th>
                    {SYSTEM_ORDER.map((sys) => {
                      const cell = cellAt(heatmap.cells, category, sys)
                      if (!cell || cell.n === 0 || cell.accuracy == null) {
                        return (
                          <td key={sys} style={{ color: 'var(--text-dim)' }}>
                            —
                          </td>
                        )
                      }
                      const a = cell.accuracy
                      const bg = `rgba(61, 214, 198, ${0.08 + a * 0.55})`
                      return (
                        <td key={sys} style={{ background: bg }} title={`${cell.correct}/${cell.n}`}>
                          {a.toFixed(2)}
                        </td>
                      )
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
