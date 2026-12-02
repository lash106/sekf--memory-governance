import type { DecideResponse, PipelineStage } from '../types'

interface Props {
  stage: PipelineStage
  response: DecideResponse | null
}

function nodeClass(stage: PipelineStage, id: string, doneAfter: PipelineStage[]): string {
  if (stage === 'error') return 'node error'
  if (stage === id) return 'node active'
  if (stage === 'done' || doneAfter.includes(stage)) return 'node done'
  return 'node'
}

export function PipelineSchematic({ stage, response }: Props) {
  const h = response?.historian
  const j = response?.judge
  const s = response?.synthesizer
  const d = response?.decision

  return (
    <div className="panel">
      <h2>SEKF cognitive architecture</h2>
      <div className="schematic">
        <div className="flow-row">
          <div className={nodeClass(stage, 'submitting', ['memory', 'historian', 'judge', 'synthesizer', 'policy', 'done'])}>
            <div className="name">Candidate</div>
            <div className="detail">claim + evidence</div>
          </div>
          <span className="arrow">→</span>
          <div className={nodeClass(stage, 'memory', ['historian', 'judge', 'synthesizer', 'policy', 'done'])}>
            <div className="name">Memory</div>
            <div className="detail">related lookup</div>
          </div>
        </div>

        <div className="flow-row">
          <div className={nodeClass(stage, 'historian', ['judge', 'synthesizer', 'policy', 'done'])}>
            <div className="name">Historian</div>
            <div className="detail">
              {h ? `${h.temporal_relation} / ${h.conflict_type}` : 'time · provenance'}
            </div>
          </div>
          <span className="arrow">∥</span>
          <div className={nodeClass(stage, 'judge', ['synthesizer', 'policy', 'done'])}>
            <div className="name">Judge</div>
            <div className="detail">{j ? j.label : 'evidence support'}</div>
          </div>
        </div>

        <div className="flow-row">
          <div className={nodeClass(stage, 'synthesizer', ['policy', 'done'])}>
            <div className="name">Synthesizer</div>
            <div className="detail">{s ? s.recommended_action : 'advisory veto'}</div>
          </div>
          <span className="arrow">→</span>
          <div className={nodeClass(stage, 'policy', ['done'])}>
            <div className="name">Policy</div>
            <div className="detail">
              {d ? d.rule_ids_fired.join(', ') || 'rules' : 'deterministic rules'}
            </div>
          </div>
          <span className="arrow">→</span>
          <div className={stage === 'done' ? 'node done' : 'node'}>
            <div className="name">Final action</div>
            <div className="detail final-action">{d?.final_action ?? '—'}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
