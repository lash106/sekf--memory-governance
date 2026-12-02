import { useState, type FormEvent } from 'react'
import {
  DEMO_EXAMPLES,
  POLICY_TRACKS,
  buildDecideRequest,
  inferObjectText,
  postDecide,
  type ClaimFormInput,
  type DemoExample,
  type HealthInfo,
} from '../api'
import type { DecideResponse, PipelineStage } from '../types'
import { PipelineSchematic } from './PipelineSchematic'

interface Props {
  health: HealthInfo | null
}

const EMPTY: ClaimFormInput = {
  claimText: '',
  evidenceText: '',
  subjectKey: '',
  predicateKey: '',
  objectText: '',
  sourceId: '',
}

const STAGE_ORDER: PipelineStage[] = [
  'submitting',
  'memory',
  'historian',
  'judge',
  'synthesizer',
  'policy',
  'done',
]

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function DecideTab({ health }: Props) {
  const [form, setForm] = useState<ClaimFormInput>(EMPTY)
  const [activeExample, setActiveExample] = useState<DemoExample | null>(null)
  const [stage, setStage] = useState<PipelineStage>('idle')
  const [response, setResponse] = useState<DecideResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = stage !== 'idle' && stage !== 'done' && stage !== 'error'

  function update<K extends keyof ClaimFormInput>(key: K, value: ClaimFormInput[K]) {
    setActiveExample(null)
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function loadExample(ex: DemoExample) {
    setForm(ex.form)
    setActiveExample(ex)
    setError(null)
    setResponse(null)
    setStage('idle')
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!form.claimText.trim()) {
      setError('Type a claim before submitting.')
      return
    }
    setError(null)
    setResponse(null)
    setStage('submitting')

    try {
      const body = buildDecideRequest(form)
      const animate = (async () => {
        for (const s of STAGE_ORDER.slice(0, -1)) {
          setStage(s)
          await sleep(180)
        }
      })()
      const [result] = await Promise.all([postDecide(body), animate])
      setResponse(result)
      setStage('done')
    } catch (err) {
      setStage('error')
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const match =
    activeExample ??
    DEMO_EXAMPLES.find(
      (ex) =>
        ex.form.claimText === form.claimText && ex.form.evidenceText === form.evidenceText,
    )

  const actual = response?.decision.final_action
  const expectOk =
    match && actual ? actual === match.expectAction || match.expectAction === actual : null

  return (
    <div className="grid-2">
      <div className="panel">
        <h2>Submit a claim</h2>
        <p className="hint">
          Free-text claim + optional evidence (<code>---</code> between snippets). Mode{' '}
          <code>dry_run</code> (no memory writes). Current API:{' '}
          <code>{health?.provider ?? '…'}</code> / <code>{health?.model ?? '…'}</code>
          {health?.live ? ' (live Judge)' : ' (offline Judge)'}. Policy rules are unchanged.
        </p>
        <p className="hint">
          <strong>Clear live demo:</strong> Promote path → <em>Promote</em> → Run SEKF. Expect
          Judge SUPPORTED → final <code>PROMOTE</code> / <code>R10</code>, with Judge provider
          matching the live pill above.
        </p>

        {POLICY_TRACKS.map((track) => {
          const items = DEMO_EXAMPLES.filter((ex) => ex.track === track.id)
          if (!items.length) return null
          return (
            <div key={track.id} className="track-block">
              <div className="track-title">
                {track.title}
                <span>{track.hint}</span>
              </div>
              <div className="btn-row">
                {items.map((ex) => (
                  <button
                    key={ex.id}
                    className={`ghost${activeExample?.id === ex.id ? ' selected' : ''}`}
                    type="button"
                    disabled={busy}
                    title={ex.blurb}
                    onClick={() => loadExample(ex)}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>
          )
        })}

        <p className="hint">{match?.blurb ?? 'Pick a policy-track example or type your own.'}</p>
        {match ? (
          <p className="hint">
            Expect <code>{match.expectAction}</code> / <code>{match.expectRule}</code>
            {actual ? (
              <>
                {' '}
                · got <code>{actual}</code>
                {expectOk === false ? ' (mismatch — check SEKF_JUDGE=fixture)' : null}
                {expectOk === true ? ' ✓' : null}
              </>
            ) : null}
          </p>
        ) : null}

        <form onSubmit={onSubmit}>
          <label className="field">
            Claim
            <textarea
              value={form.claimText}
              onChange={(e) => update('claimText', e.target.value)}
              placeholder="e.g. The laboratory closes at 18:00 on Fridays."
              required
            />
          </label>
          <label className="field">
            Evidence (optional)
            <textarea
              value={form.evidenceText}
              onChange={(e) => update('evidenceText', e.target.value)}
              placeholder={'Paste evidence…\n---\nSecond snippet for MIXED cases'}
            />
          </label>

          <details className="advanced">
            <summary>Advanced claim keys (optional)</summary>
            <label className="field">
              Subject key
              <input
                value={form.subjectKey}
                onChange={(e) => update('subjectKey', e.target.value)}
                placeholder="auto from claim if empty"
              />
            </label>
            <label className="field">
              Predicate key
              <input
                value={form.predicateKey}
                onChange={(e) => update('predicateKey', e.target.value)}
                placeholder="auto from claim if empty"
              />
            </label>
            <label className="field">
              Object text
              <input
                value={form.objectText}
                onChange={(e) => update('objectText', e.target.value)}
                placeholder="auto-inferred from claim if empty"
              />
            </label>
            <div className="btn-row" style={{ marginBottom: '0.75rem' }}>
              <button
                className="ghost"
                type="button"
                disabled={busy || !form.claimText.trim()}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    objectText: inferObjectText(prev.claimText),
                  }))
                }
              >
                Infer object from claim
              </button>
            </div>
            <label className="field">
              Source id
              <input
                value={form.sourceId}
                onChange={(e) => update('sourceId', e.target.value)}
                placeholder="demo-user"
              />
            </label>
          </details>

          <div className="btn-row">
            <button className="primary" type="submit" disabled={busy}>
              {busy ? 'Running…' : 'Run SEKF'}
            </button>
            <button
              className="ghost"
              type="button"
              disabled={busy}
              onClick={() => {
                setForm(EMPTY)
                setActiveExample(null)
                setError(null)
                setResponse(null)
                setStage('idle')
              }}
            >
              Clear
            </button>
          </div>
        </form>
        {error ? <div className="error-banner" style={{ marginTop: '0.85rem' }}>{error}</div> : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <PipelineSchematic stage={stage} response={response} />
        <div className="panel">
          <h2>Trace</h2>
          {!response && stage === 'idle' ? (
            <p className="hint">Submit a claim to see Historian → Judge → Synthesizer → policy.</p>
          ) : null}
          {response?.historian ? (
            <div className="role-card">
              <div className="role-title">
                <span>Historian</span>
                <span>{(response.historian.confidence * 100).toFixed(0)}% conf</span>
              </div>
              <p className="meta">
                provenance {response.historian.provenance_quality} · temporal{' '}
                {response.historian.temporal_relation} · conflict {response.historian.conflict_type} ·
                reliability {response.historian.source_reliability_score.toFixed(2)}
              </p>
              <p>{response.historian.rationale}</p>
            </div>
          ) : null}
          {response?.judge ? (
            <div className="role-card">
              <div className="role-title">
                <span>Judge</span>
                <span>{response.judge.label}</span>
              </div>
              <p className="meta">
                confidence {response.judge.confidence.toFixed(2)} · {response.judge.provider}/
                {response.judge.model}
              </p>
              <p>{response.judge.rationale}</p>
            </div>
          ) : null}
          {response?.synthesizer ? (
            <div className="role-card">
              <div className="role-title">
                <span>Synthesizer</span>
                <span>{response.synthesizer.recommended_action}</span>
              </div>
              <p className="meta">confidence {response.synthesizer.confidence.toFixed(2)}</p>
              <p>{response.synthesizer.rationale}</p>
            </div>
          ) : null}
          {response?.decision ? (
            <div className="role-card">
              <div className="role-title">
                <span>Policy</span>
                <span>{response.decision.policy_version}</span>
              </div>
              <p className="meta">
                rules fired: {response.decision.rule_ids_fired.join(', ') || '(none)'} · rule_action{' '}
                {response.decision.rule_action} → final{' '}
                <strong className="final-action">{response.decision.final_action}</strong>
              </p>
              <p>{response.decision.explanation}</p>
              <p className="meta">
                wall {response.wall_latency_ms} ms · calls{' '}
                {response.decision.cost?.llm_calls ?? 0} · cost $
                {(response.decision.cost?.estimated_cost_usd ?? 0).toFixed(4)} · mode {response.mode}
              </p>
            </div>
          ) : null}
          {response?.role_errors?.length ? (
            <div className="error-banner">
              Role errors:{' '}
              {response.role_errors.map((r) => `${r.role}: ${r.error_type}`).join('; ')}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
