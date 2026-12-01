import type { HealthInfo } from '../api'
import { sourceDescription, type PilotSource } from '../pilot'
import type { PilotSummary } from '../types'

interface Props {
  summary: PilotSummary | null
  health: HealthInfo | null
  pilotSource: PilotSource
}

function Grid({ items }: { items: { k: string; v: string }[] }) {
  return (
    <div className="honesty">
      {items.map((item) => (
        <div className="item" key={item.k}>
          <div className="k">{item.k}</div>
          <div className="v">{item.v}</div>
        </div>
      ))}
    </div>
  )
}

function pilotCost(summary: PilotSummary | null): string {
  if (!summary?.systems) return '—'
  let total = 0
  for (const block of Object.values(summary.systems)) {
    if (block && typeof block.estimated_cost_usd === 'number') {
      total += block.estimated_cost_usd
    }
  }
  return `$${total.toFixed(4)}`
}

export function HonestyStrip({ summary, health, pilotSource }: Props) {
  const liveItems = [
    {
      k: 'This process',
      v: health?.status === 'ok' ? (health.live ? 'LIVE LLM Judge' : 'offline Judge') : 'API down',
    },
    { k: 'Provider', v: health?.provider ?? '—' },
    { k: 'Model', v: health?.model ?? '—' },
    { k: 'Judge', v: health?.judge ?? '—' },
    { k: 'Historian', v: health?.historian ?? '—' },
    { k: 'Synthesizer', v: health?.synthesizer ?? '—' },
    { k: 'Memory', v: health?.memory ?? '—' },
    { k: 'Policy', v: health?.policy ?? '—' },
    { k: 'API version', v: health?.version ?? 'offline' },
  ]

  const pilotItems = [
    { k: 'Git SHA', v: summary?.git_sha?.slice(0, 12) ?? '—' },
    { k: 'Mode', v: summary?.mode ?? 'dry_run' },
    { k: 'Live API (pilot)', v: summary?.live ? 'yes' : 'no' },
    { k: 'Provider (pilot)', v: summary?.provider ?? '—' },
    { k: 'Model (pilot)', v: summary?.model ?? '—' },
    { k: 'Cost (pilot)', v: pilotCost(summary) },
    { k: 'Single judge', v: summary?.systems?.single_judge == null ? 'not run' : 'run' },
    { k: 'Historian (pilot)', v: summary?.historian ?? '—' },
    { k: 'Synthesizer (pilot)', v: summary?.synthesizer ?? '—' },
    { k: 'Policy (pilot)', v: summary?.policy ?? '—' },
    { k: 'Split / n', v: summary ? `${summary.split} / ${summary.n_cases}` : '—' },
    ...(summary?.promising != null
      ? [{ k: 'Promising', v: String(summary.promising) }]
      : []),
    ...(summary?.stop_reason
      ? [{ k: 'Stop reason', v: summary.stop_reason }]
      : []),
  ]

  const titles: Record<PilotSource, string> = {
    dev: summary?.live
      ? 'Selected pilot honesty (dev live)'
      : 'Selected pilot honesty (dev offline FakeJudge)',
    test: summary?.live
      ? 'Selected pilot honesty (test live)'
      : 'Selected pilot honesty (test-split FakeJudge)',
    live: summary?.promising === false
      ? 'Selected pilot honesty (live probe — stopped early)'
      : 'Selected pilot honesty (live Groq probe)',
  }

  const hints: Record<PilotSource, string> = {
    dev: 'Metrics from dev_summary.json. Toggle Dev / Test / Live probe in the header.',
    test: 'Metrics from test_summary.json. Toggle Dev / Test / Live probe in the header.',
    live:
      summary?.promising === false
        ? 'Metrics from live_summary.json. Provider failure probe — not a SEKF quality result.'
        : 'Metrics from live_summary.json (Groq live single_judge + council on datasets/test).',
  }

  return (
    <>
      <div className="panel">
        <h2>Live runtime (this API process)</h2>
        <p className="hint">
          What the server is wired with <em>right now</em>. Keys are never shown. If Provider is{' '}
          <code>openai</code>, Decide uses a live OpenAI-compatible Judge.
        </p>
        <Grid items={liveItems} />
      </div>
      <div className="panel">
        <h2>{titles[pilotSource]}</h2>
        <p className="hint">
          {hints[pilotSource]} Selected: {sourceDescription(pilotSource, summary)}.
        </p>
        <Grid items={pilotItems} />
      </div>
    </>
  )
}
