import type { Scenario } from '../../lib/scenarios'
import { SpeakBtn } from '../../components/ui'

/**
 * La mission de l'enquête, en anglais et en français, affichée en permanence
 * pendant l'interrogatoire pour garder le but en tête.
 * Les anciens scénarios n'ont pas de mission courte : on en déduit une.
 */
export function missionOf(s: Scenario) {
  const n = (s.suspects ?? []).length || 3
  return {
    en: (s.mission_en as string) || `Find out who is responsible. Question the ${n} suspects in English, then accuse the culprit.`,
    fr: (s.mission_fr as string) || `Trouve le responsable : interroge les ${n} suspects en anglais, puis accuse le coupable.`,
  }
}

export function MissionCard({ scenario, compact }: { scenario: Scenario; compact?: boolean }) {
  const m = missionOf(scenario)
  return (
    <div className={`card mission ${compact ? 'compact' : ''}`}>
      <div className="mission-head">
        <span className="mission-tag">🎯 Mission</span>
        <SpeakBtn text={m.en} />
      </div>
      <p className="mission-en" lang="en">{m.en}</p>
      <p className="mission-fr" lang="fr">{m.fr}</p>
      <details className="mission-more">
        <summary>Le dossier complet</summary>
        <p className="small" lang="en">{scenario.case_en}</p>
        <p className="small muted" lang="fr">{scenario.pitch_fr}</p>
      </details>
    </div>
  )
}
