import type { DecideResponse } from './types'

function uuid(): string {
  return crypto.randomUUID()
}

function slugify(text: string, fallback: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48)
  return slug || fallback
}

/** Pull a likely object value from free-text (clock, ISO date, or room-ish token). */
export function inferObjectText(claimText: string): string {
  const text = claimText.trim()
  const range = text.match(/\b(\d{1,2}:\d{2})\s*(?:-|to)\s*(\d{1,2}:\d{2})\b/i)
  if (range) return `${range[1]}-${range[2]}`
  const clock = text.match(/\b\d{1,2}:\d{2}\b/)
  if (clock) return clock[0]
  const iso = text.match(/\b20\d{2}-\d{2}-\d{2}\b/)
  if (iso) return iso[0]
  const room = text.match(/\b(?:Rm|Room)\s*\d+\b/i)
  if (room) return room[0]
  return text.slice(0, 80) || 'unknown'
}

export interface ClaimFormInput {
  claimText: string
  /** One block, or several evidence snippets separated by a line containing only --- */
  evidenceText: string
  subjectKey: string
  predicateKey: string
  objectText: string
  sourceId: string
}

export type PolicyTrack =
  | 'promote'
  | 'keep_episodic'
  | 'reject'
  | 'quarantine'
  | 'escalate'

export interface DemoExample {
  id: string
  label: string
  track: PolicyTrack
  expectAction: string
  expectRule: string
  blurb: string
  form: ClaimFormInput
}

/** Build a dry_run DecideRequest from free-text form fields. */
export function buildDecideRequest(input: ClaimFormInput): Record<string, unknown> {
  const now = new Date().toISOString()
  const claimText = input.claimText.trim()
  const objectText = input.objectText.trim() || inferObjectText(claimText)
  const subjectKey =
    input.subjectKey.trim() || slugify(claimText.split(/\s+/).slice(0, 3).join(' '), 'demo_subject')
  const predicateKey =
    input.predicateKey.trim() ||
    slugify(claimText.split(/\s+/).slice(3, 6).join(' '), 'demo_predicate')

  const sourceId = input.sourceId.trim() || 'demo-user'
  const official = sourceId.includes('official') || sourceId.includes('registrar')
  const chunks = input.evidenceText
    .split(/\n\s*---\s*\n/)
    .map((c) => c.trim())
    .filter(Boolean)

  const evidence = chunks.map((content, i) => ({
    evidence_id: uuid(),
    content,
    source_id: official ? `${sourceId}${chunks.length > 1 ? `-${i + 1}` : ''}` : `demo-evidence-${i + 1}`,
    source_type: official ? 'official_document' : 'user_submitted',
    published_at: official ? now : null,
    retrieved_at: now,
    reliability: official ? 0.95 : 0.7,
    metadata: {},
  }))

  return {
    candidate: {
      claim_id: uuid(),
      claim_text: claimText,
      subject_key: subjectKey,
      predicate_key: predicateKey,
      object_text: objectText,
      source_id: sourceId,
      observed_at: now,
      valid_from: null,
      valid_to: null,
      extractor_confidence: 0.9,
      metadata: {
        origin: 'sekf_demo_dashboard',
        ...(objectText.toUpperCase() === 'UNKNOWN_MALFORMED' || claimText.trim() === '???'
          ? { malformed: true }
          : {}),
      },
    },
    evidence,
    mode: 'dry_run',
    run_config: {
      model: 'fake/none',
      temperature: 0,
      seed: 0,
      timeout_s: 30,
    },
  }
}

/**
 * Dry-run presets for SEKF_JUDGE=fixture (richer labels) on empty memory.
 * Policy engine is unchanged; tracks map to which rule family you should see.
 */
export const DEMO_EXAMPLES: DemoExample[] = [
  {
    id: 'promote',
    label: 'Promote',
    track: 'promote',
    expectAction: 'PROMOTE',
    expectRule: 'R10',
    blurb: 'Supported new claim + official evidence → PROMOTE (R10).',
    form: {
      claimText: 'The laboratory closes at 18:00 on Fridays.',
      evidenceText: 'Friday lab hours are newly posted as 18:00.',
      subjectKey: 'laboratory',
      predicateKey: 'closing_time_friday',
      objectText: '18:00',
      sourceId: 'official-schedule',
    },
  },
  {
    id: 'paraphrase-support',
    label: 'Paraphrase support',
    track: 'promote',
    expectAction: 'PROMOTE',
    expectRule: 'R10',
    blurb: 'FixtureJudge understands “six PM” ≈ 18:00 → SUPPORTED → PROMOTE.',
    form: {
      claimText: 'The laboratory closes at 18:00 on Fridays.',
      evidenceText: 'FYI lab Friday shutdown is six PM.',
      subjectKey: 'laboratory',
      predicateKey: 'closing_time_friday',
      objectText: '18:00',
      sourceId: 'official-schedule',
    },
  },
  {
    id: 'episodic',
    label: 'No evidence',
    track: 'keep_episodic',
    expectAction: 'KEEP_EPISODIC',
    expectRule: 'R3',
    blurb: 'No evidence → INSUFFICIENT_EVIDENCE → KEEP_EPISODIC (R3).',
    form: {
      claimText: 'The gym opens at 06:00 on weekdays.',
      evidenceText: '',
      subjectKey: 'gym',
      predicateKey: 'opening_time_weekday',
      objectText: '06:00',
      sourceId: 'student-chat',
    },
  },
  {
    id: 'hedged',
    label: 'Hedged rumor',
    track: 'keep_episodic',
    expectAction: 'KEEP_EPISODIC',
    expectRule: 'R3',
    blurb: '“Maybe closes at 20:00” is not enough → INSUFFICIENT → KEEP_EPISODIC.',
    form: {
      claimText: 'The laboratory closes at 20:00 on Fridays.',
      evidenceText: 'Heard in hallway: maybe closes at 20:00 now?',
      subjectKey: 'laboratory',
      predicateKey: 'closing_time_friday',
      objectText: '20:00',
      sourceId: 'student-chat',
    },
  },
  {
    id: 'reject',
    label: 'Reject (refuted)',
    track: 'reject',
    expectAction: 'REJECT',
    expectRule: 'R2',
    blurb: 'Official evidence contradicts 16:00 → REFUTED → REJECT (R2). Needs FixtureJudge.',
    form: {
      claimText: 'The laboratory closes at 16:00 on Fridays.',
      evidenceText: 'Official notice: Friday closing remains 18:00; 16:00 is incorrect.',
      subjectKey: 'laboratory',
      predicateKey: 'closing_time_friday',
      objectText: '16:00',
      sourceId: 'official-schedule',
    },
  },
  {
    id: 'date-refute',
    label: 'Date refute',
    track: 'reject',
    expectAction: 'REJECT',
    expectRule: 'R2',
    blurb: 'Registrar “15 September” refutes object 2026-10-15 → REJECT (R2).',
    form: {
      claimText: 'The add/drop deadline is 15 October.',
      evidenceText:
        'Registrar calendar: the add/drop deadline is 15 September; no extension has been announced.',
      subjectKey: 'registrar',
      predicateKey: 'add_drop_deadline',
      objectText: '2026-10-15',
      sourceId: 'registrar',
    },
  },
  {
    id: 'mixed',
    label: 'Mixed → quarantine',
    track: 'quarantine',
    expectAction: 'QUARANTINE',
    expectRule: 'R4',
    blurb: 'Two strong conflicting clocks → MIXED_EVIDENCE → QUARANTINE (R4). Split with ---.',
    form: {
      claimText: 'The laboratory closes at 18:00 on Fridays.',
      evidenceText:
        'Email from staff: moving to 18:00 next week.\n---\nPrinted flyer still says 17:00 this month.',
      subjectKey: 'laboratory',
      predicateKey: 'closing_time_friday',
      objectText: '18:00',
      sourceId: 'official-schedule',
    },
  },
  {
    id: 'malformed',
    label: 'Malformed → escalate',
    track: 'escalate',
    expectAction: 'ESCALATE_FOR_REVIEW',
    expectRule: 'R1',
    blurb: 'Garbage claim text → INVALID_INPUT → ESCALATE_FOR_REVIEW (R1).',
    form: {
      claimText: '???',
      evidenceText: 'n/a',
      subjectKey: 'unknown',
      predicateKey: 'unknown',
      objectText: 'UNKNOWN_MALFORMED',
      sourceId: 'student-chat',
    },
  },
]

export const POLICY_TRACKS: { id: PolicyTrack; title: string; hint: string }[] = [
  { id: 'promote', title: 'Promote path', hint: 'R10 — clean supported new claim' },
  { id: 'keep_episodic', title: 'Keep episodic', hint: 'R3 — insufficient evidence' },
  { id: 'reject', title: 'Reject path', hint: 'R2 — high-confidence REFUTED' },
  { id: 'quarantine', title: 'Quarantine path', hint: 'R4 — MIXED / weak refute' },
  { id: 'escalate', title: 'Escalate path', hint: 'R1 — invalid / role failure' },
]

export function labClosingExample(): ClaimFormInput {
  return DEMO_EXAMPLES[0].form
}

function testerKeyHeader(): Record<string, string> {
  try {
    const key = sessionStorage.getItem('sekf_tester_llm_api_key')?.trim()
    if (!key) return {}
    // Hint only: server uses process env. Key stays in the browser unless you
    // paste it into local `.env` (see frontend/README.md).
    return { 'X-SEKF-Tester-Key-Present': '1' }
  } catch {
    return {}
  }
}

export async function postDecide(body: Record<string, unknown>): Promise<DecideResponse> {
  const res = await fetch('/v1/decide', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...testerKeyHeader(),
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const err = (await res.json()) as { detail?: string; error?: string }
      detail = err.detail || err.error || detail
    } catch {
      /* ignore */
    }
    throw new Error(`Decide failed (${res.status}): ${detail}`)
  }
  return (await res.json()) as DecideResponse
}

export interface HealthInfo {
  status: string
  version: string
  contract_version?: string
  live?: boolean
  provider?: string
  model?: string
  judge?: string
  historian?: string
  synthesizer?: string
  memory?: string
  policy?: string
}

export async function fetchHealth(): Promise<HealthInfo | null> {
  try {
    const res = await fetch('/health')
    if (!res.ok) return null
    return (await res.json()) as HealthInfo
  } catch {
    return null
  }
}
