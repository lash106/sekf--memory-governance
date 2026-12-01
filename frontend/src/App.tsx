import { useEffect, useState } from 'react'
import { fetchHealth, type HealthInfo } from './api'
import { CoverageTab } from './components/CoverageTab'
import { DecideTab } from './components/DecideTab'
import { ResultsTab } from './components/ResultsTab'
import { TesterKeyField } from './components/TesterKeyField'
import {
  livePilotAvailable,
  loadAgreement,
  loadCoverage,
  loadPerCase,
  loadSummary,
  PILOT_SOURCE_LABELS,
  type PilotSource,
} from './pilot'
import type { AgreementData, CoverageData, PerCaseRow, PilotSummary } from './types'

type TabId = 'decide' | 'results' | 'coverage'

const TABS: { id: TabId; label: string }[] = [
  { id: 'decide', label: 'Decide' },
  { id: 'results', label: 'Pilot Results' },
  { id: 'coverage', label: 'Coverage & Limits' },
]

const SOURCES: PilotSource[] = ['dev', 'test', 'live']

export default function App() {
  const [tab, setTab] = useState<TabId>('results')
  const [pilotSource, setPilotSource] = useState<PilotSource>(() => {
    try {
      const saved = sessionStorage.getItem('sekf_pilot_source')
      if (saved === 'dev' || saved === 'test' || saved === 'live') return saved
    } catch {
      /* ignore */
    }
    return 'dev'
  })
  const [liveAvailable, setLiveAvailable] = useState(false)
  const [summary, setSummary] = useState<PilotSummary | null>(null)
  const [perCase, setPerCase] = useState<PerCaseRow[]>([])
  const [coverage, setCoverage] = useState<CoverageData | null>(null)
  const [agreement, setAgreement] = useState<AgreementData | null>(null)
  const [dataError, setDataError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState<HealthInfo | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const available = await livePilotAvailable()
      if (!cancelled) setLiveAvailable(available)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setDataError(null)
      try {
        const [s, rows, cov, agr] = await Promise.all([
          loadSummary(pilotSource),
          loadPerCase(pilotSource),
          loadCoverage(),
          loadAgreement(),
        ])
        if (!cancelled) {
          setSummary(s)
          setPerCase(rows)
          setCoverage(cov)
          setAgreement(agr)
        }
      } catch (err) {
        if (!cancelled) {
          setDataError(err instanceof Error ? err.message : String(err))
          setSummary(null)
          setPerCase([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [pilotSource])

  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      const h = await fetchHealth()
      if (cancelled) return
      setHealth(h)
    }
    void tick()
    const id = window.setInterval(tick, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  const apiUp = health?.status === 'ok'
  const pill = !apiUp
    ? 'API down — start uvicorn'
    : health?.live
      ? `LIVE · ${health.model ?? 'llm'} · v${health.version}`
      : `offline Judge · ${health?.judge ?? 'fake'} · v${health?.version}`

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>SEKF</h1>
          <span>Memory governance console</span>
        </div>
        <nav className="tabs" aria-label="Dashboard tabs">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab${tab === t.id ? ' active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="pilot-toggle" role="group" aria-label="Pilot dataset">
          {SOURCES.map((src) => {
            const disabled = src === 'live' && !liveAvailable
            return (
              <button
                key={src}
                type="button"
                className={pilotSource === src ? 'active' : ''}
                disabled={disabled}
                title={
                  disabled
                    ? 'Live probe artifacts not ready'
                    : PILOT_SOURCE_LABELS[src]
                }
                onClick={() => {
                  setPilotSource(src)
                  try {
                    sessionStorage.setItem('sekf_pilot_source', src)
                  } catch {
                    /* ignore */
                  }
                }}
              >
                {PILOT_SOURCE_LABELS[src]}
              </button>
            )
          })}
        </div>
        <TesterKeyField />
        <div className={`api-pill ${apiUp ? 'up' : 'down'}`} title={health?.provider ?? ''}>
          {pill}
        </div>
      </header>

      <main className="main">
        {tab === 'decide' ? <DecideTab health={health} /> : null}
        {tab === 'results' ? (
          <ResultsTab
            summary={summary}
            perCase={perCase}
            loading={loading}
            error={dataError}
            pilotSource={pilotSource}
          />
        ) : null}
        {tab === 'coverage' ? (
          <CoverageTab
            coverage={coverage}
            agreement={agreement}
            summary={summary}
            health={health}
            pilotSource={pilotSource}
            loading={loading}
            error={dataError}
          />
        ) : null}
      </main>
    </div>
  )
}
