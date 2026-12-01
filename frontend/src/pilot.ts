import type { AgreementData, CoverageData, PerCaseRow, PilotSummary } from './types'
import { SYSTEM_ORDER } from './types'

export type PilotSource = 'dev' | 'test' | 'live'

const SUMMARY_URL: Record<PilotSource, string> = {
  dev: '/data/dev_summary.json',
  test: '/data/test_summary.json',
  live: '/data/live_summary.json',
}

const PER_CASE_URL: Record<PilotSource, string> = {
  dev: '/data/dev_per_case.jsonl',
  test: '/data/test_per_case.jsonl',
  live: '/data/live_per_case.jsonl',
}

export const PILOT_SOURCE_LABELS: Record<PilotSource, string> = {
  dev: 'Dev (63)',
  test: 'Test (60)',
  live: 'Live probe',
}

async function loadJsonl(url: string): Promise<PerCaseRow[]> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load ${url}`)
  const text = await res.text()
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as PerCaseRow)
}

export async function loadSummary(source: PilotSource = 'test'): Promise<PilotSummary> {
  const url = SUMMARY_URL[source]
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load ${url}`)
  return (await res.json()) as PilotSummary
}

export async function loadPerCase(source: PilotSource = 'test'): Promise<PerCaseRow[]> {
  return loadJsonl(PER_CASE_URL[source])
}

export async function loadCoverage(): Promise<CoverageData> {
  const res = await fetch('/data/coverage.json')
  if (!res.ok) throw new Error('Failed to load coverage.json')
  return (await res.json()) as CoverageData
}

export async function loadAgreement(): Promise<AgreementData | null> {
  try {
    const res = await fetch('/data/agreement.json')
    if (!res.ok) return null
    return (await res.json()) as AgreementData
  } catch {
    return null
  }
}

/** Probe whether live pilot artifacts are present (404 → false). */
export async function livePilotAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/data/live_summary.json', { method: 'GET' })
    return res.ok
  } catch {
    return false
  }
}

export interface HeatCell {
  category: string
  system: string
  accuracy: number | null
  n: number
  correct: number
}

/** Category × system accuracy (final_action == gold_action). */
export function buildHeatmap(rows: PerCaseRow[]): { categories: string[]; cells: HeatCell[] } {
  const catSet = new Set<string>()
  const bucket = new Map<string, { n: number; correct: number }>()

  for (const row of rows) {
    catSet.add(row.category)
    const key = `${row.category}||${row.system}`
    const cur = bucket.get(key) ?? { n: 0, correct: 0 }
    cur.n += 1
    if (row.error == null && row.final_action === row.gold_action) cur.correct += 1
    bucket.set(key, cur)
  }

  const categories = [...catSet].sort()
  const cells: HeatCell[] = []
  for (const category of categories) {
    for (const system of SYSTEM_ORDER) {
      const cur = bucket.get(`${category}||${system}`)
      if (!cur || cur.n === 0) {
        cells.push({ category, system, accuracy: null, n: 0, correct: 0 })
      } else {
        cells.push({
          category,
          system,
          accuracy: cur.correct / cur.n,
          n: cur.n,
          correct: cur.correct,
        })
      }
    }
  }
  return { categories, cells }
}

export function cellAt(
  cells: HeatCell[],
  category: string,
  system: string,
): HeatCell | undefined {
  return cells.find((c) => c.category === category && c.system === system)
}

export function sourceDescription(source: PilotSource, summary: PilotSummary | null): string {
  if (source === 'dev') {
    const n = summary?.n_cases ?? 63
    if (summary?.live) {
      return `Dev live (${summary.model ?? 'llm'}) · ${n} cases`
    }
    return `Dev Oct 29 pilot (FakeJudge) · ${n} cases`
  }
  if (source === 'test') {
    const n = summary?.n_cases ?? 60
    if (summary?.live) {
      return `Test live (${summary.model ?? 'llm'}) · ${n} cases`
    }
    return `Test-split offline (FakeJudge on datasets/test) · ${n} cases`
  }
  const model = summary?.model ?? 'llm'
  const n = summary?.n_cases ?? 0
  if (summary?.promising === false) {
    const req = summary.n_requested
    const span = req != null ? `${n}/${req}` : String(n)
    return `Live probe stopped early (${model}) · ${span} cases`
  }
  return `Live probe (${model}) · ${n} cases`
}

export function isLiveUnpromising(summary: PilotSummary | null): boolean {
  if (!summary?.live) return false
  if (summary.promising === false) return true
  const council = summary.systems?.proposed_council
  if (council && typeof council.error_rate === 'number' && council.error_rate > 0.35) {
    return true
  }
  return false
}
