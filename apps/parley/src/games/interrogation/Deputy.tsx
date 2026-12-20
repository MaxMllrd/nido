import { useEffect, useState } from 'react'
import { ai } from '../../lib/ai'
import type { Scenario } from '../../lib/scenarios'
import type { ChatMsg } from '../../lib/types'
import { RichText, SpeakBtn } from '../../components/ui'

export const DEPUTY = { name: 'Sergeant Parker', emoji: '👮' }

export interface DeputyReport {
  intro_en?: string
  suspects: { id: string; name: string; summary_en: string; summary_fr: string; claims_en?: string[] }[]
  contradictions_fr: string[]
  leads_en: string[]
  /** Nombre de questions posées au moment du résumé (pour savoir s'il est à jour) */
  at?: number
}

/**
 * L'adjoint piloté par l'IA : il relit les interrogatoires et résume ce que
 * chaque suspect a dit (en anglais simple + en français), relève les
 * contradictions et propose des pistes. Il ne connaît pas la vérité.
 */
export function useDeputy(scenario: Scenario, messages: ChatMsg[], level: string, initial: DeputyReport | null, onReport: (r: DeputyReport) => void) {
  const [report, setReport] = useState<DeputyReport | null>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const asked = messages.filter((m) => m.role === 'user').length
  const fresh = !!report && report.at === asked

  const ask = async () => {
    if (busy || !asked) return
    setBusy(true); setError('')
    try {
      const suspects = (scenario.suspects ?? []).map((s: any) => ({ id: s.id, name: s.name, role: s.role }))
      const r = await ai<DeputyReport>('deputy_summary', {
        level, case_en: scenario.case_en, suspects,
        history: messages.map((m) => ({ role: m.role, text: m.text, suspectId: m.suspectId })),
      })
      const clean: DeputyReport = { ...r, suspects: r.suspects ?? [], contradictions_fr: r.contradictions_fr ?? [], leads_en: r.leads_en ?? [], at: asked }
      delete (clean as any)._model
      setReport(clean); onReport(clean)
    } catch (e) {
      const msg = (e as Error).message
      setError(/Action inconnue/i.test(msg) ? "L'adjoint n'est pas encore disponible sur le serveur. En attendant, voici les réponses notées." : msg)
    }
    setBusy(false)
  }
  return { report, busy, error, fresh, asked, ask }
}

type Deputy = ReturnType<typeof useDeputy>

/** Rapport de l'adjoint (ou, à défaut, les réponses brutes de chaque suspect). */
export function DeputyPanel({ deputy, scenario, messages, avatars, auto }: { deputy: Deputy; scenario: Scenario; messages: ChatMsg[]; avatars: string[]; auto?: boolean }) {
  const { report, busy, error, fresh, asked, ask } = deputy
  useEffect(() => { if (auto && !fresh && asked) ask() }, [auto])
  const suspects: any[] = scenario.suspects ?? []

  return (
    <div className="card deputy col">
      <div className="row between">
        <div className="row" style={{ gap: 10 }}>
          <span className="deputy-avatar">{DEPUTY.emoji}</span>
          <div><h3>Ton adjoint</h3><p className="tiny muted">{DEPUTY.name} a tout noté</p></div>
        </div>
        {asked > 0 && !busy && <button className="btn sm ghost" onClick={ask}>{report ? (fresh ? 'Refaire' : 'Mettre à jour') : 'Résumer'}</button>}
      </div>

      {!asked && <p className="small muted">Pose d'abord quelques questions aux suspects : je résumerai ce qu'ils ont dit.</p>}
      {busy && <div className="typing">{DEPUTY.name} relit ses notes</div>}
      {error && <p className="small" style={{ color: 'var(--orange-ink)' }}>{error}</p>}

      {report && !busy && (
        <>
          {report.intro_en && <p className="small" lang="en"><RichText text={report.intro_en} /></p>}
          {!fresh && <p className="tiny muted">Résumé fait après {report.at} question{(report.at ?? 0) > 1 ? 's' : ''} : tu en as posé d'autres depuis.</p>}
          {suspects.map((s, i) => {
            const r = report.suspects.find((x) => x.id === s.id || x.name === s.name)
            return (
              <div key={s.id} className="deputy-suspect">
                <div className="row between"><b>{avatars[i % avatars.length]} {s.name}</b>{r?.summary_en && <SpeakBtn text={r.summary_en} />}</div>
                {r ? (<>
                  <p className="small" lang="en">{r.summary_en}</p>
                  <p className="tiny muted" lang="fr">{r.summary_fr}</p>
                  {!!r.claims_en?.length && <ul className="claims">{r.claims_en.map((c, k) => <li key={k} lang="en">{c}</li>)}</ul>}
                </>) : <p className="tiny muted">Pas encore interrogé.</p>}
              </div>
            )
          })}
          {!!report.contradictions_fr.length && (
            <div className="col" style={{ gap: 4 }}>
              <b className="small">⚠️ Ce qui ne colle pas</b>
              <ul className="claims">{report.contradictions_fr.map((c, k) => <li key={k}>{c}</li>)}</ul>
            </div>
          )}
          {!!report.leads_en.length && (
            <div className="col" style={{ gap: 4 }}>
              <b className="small">🔎 Questions à poser</b>
              <ul className="claims">{report.leads_en.map((c, k) => <li key={k} lang="en">{c}</li>)}</ul>
            </div>
          )}
        </>
      )}

      {!report && error && <RawNotes suspects={suspects} messages={messages} avatars={avatars} />}
    </div>
  )
}

/** Repli sans IA : les réponses de chaque suspect, telles quelles. */
function RawNotes({ suspects, messages, avatars }: { suspects: any[]; messages: ChatMsg[]; avatars: string[] }) {
  return (
    <>{suspects.map((s, i) => {
      const said = messages.filter((m) => m.role === 'ai' && m.suspectId === s.id)
      return (
        <div key={s.id} className="deputy-suspect">
          <b>{avatars[i % avatars.length]} {s.name}</b>
          {said.length ? <ul className="claims">{said.map((m, k) => <li key={k} lang="en"><RichText text={m.text} /></li>)}</ul> : <p className="tiny muted">Pas encore interrogé.</p>}
        </div>
      )
    })}</>
  )
}
