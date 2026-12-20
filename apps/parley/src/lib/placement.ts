import type { Level } from './types'
import { LEVELS } from './types'

export interface Question { level: Level; skill: 'grammaire' | 'vocabulaire' | 'compréhension'; text: string; context?: string; choices: string[]; answer: number }

// Banque de questions (anglais américain). answer = index de la bonne réponse.
export const BANK: Question[] = [
  // A1
  { level: 'A1', skill: 'grammaire', text: 'She ___ a teacher.', choices: ['are', 'is', 'am', 'be'], answer: 1 },
  { level: 'A1', skill: 'vocabulaire', text: 'What do you use to open a door?', choices: ['a spoon', 'a key', 'a cup', 'a shoe'], answer: 1 },
  { level: 'A1', skill: 'grammaire', text: '___ you like coffee?', choices: ['Does', 'Are', 'Do', 'Is'], answer: 2 },
  { level: 'A1', skill: 'compréhension', context: '"Hi, I\'m Tom. I live in Chicago with my sister. I work in a bank."', text: 'Where does Tom work?', choices: ['In Chicago', 'In a bank', 'With his sister', 'In a store'], answer: 1 },
  { level: 'A1', skill: 'vocabulaire', text: 'The opposite of "hot" is…', choices: ['cold', 'big', 'old', 'slow'], answer: 0 },
  // A2
  { level: 'A2', skill: 'grammaire', text: 'Yesterday I ___ to the movies with friends.', choices: ['go', 'goes', 'went', 'gone'], answer: 2 },
  { level: 'A2', skill: 'vocabulaire', text: 'You buy medicine at a…', choices: ['pharmacy', 'library', 'bakery', 'garage'], answer: 0 },
  { level: 'A2', skill: 'grammaire', text: 'This box is ___ than that one.', choices: ['more heavy', 'heavier', 'heaviest', 'most heavy'], answer: 1 },
  { level: 'A2', skill: 'compréhension', context: '"The 8:15 train to Boston is delayed by 20 minutes. We apologize for the inconvenience."', text: 'When will the train leave?', choices: ['At 8:15', 'At 8:20', 'At 8:35', 'It is canceled'], answer: 2 },
  { level: 'A2', skill: 'grammaire', text: 'How ___ money do you have?', choices: ['many', 'much', 'lot', 'few'], answer: 1 },
  // B1
  { level: 'B1', skill: 'grammaire', text: 'I ___ here since 2020.', choices: ['live', 'am living', 'have lived', 'lived'], answer: 2 },
  { level: 'B1', skill: 'vocabulaire', text: '"Actually" means…', choices: ['actuellement', 'en fait', 'activement', 'bientôt'], answer: 1 },
  { level: 'B1', skill: 'grammaire', text: 'If it rains tomorrow, we ___ the meeting online.', choices: ['would hold', 'will hold', 'held', 'hold would'], answer: 1 },
  { level: 'B1', skill: 'compréhension', context: '"Hey team, the client pushed the deadline back a week, so we have more time to polish the deck."', text: 'What happened?', choices: ['The deadline is earlier', 'The deadline is later', 'The client canceled', 'The deck is finished'], answer: 1 },
  { level: 'B1', skill: 'vocabulaire', text: 'Can you ___ the kids while I\'m at the store?', choices: ['look after', 'look for', 'look up', 'look into'], answer: 0 },
  // B2
  { level: 'B2', skill: 'grammaire', text: 'By the time we arrived, the show ___.', choices: ['already started', 'has already started', 'had already started', 'was already start'], answer: 2 },
  { level: 'B2', skill: 'vocabulaire', text: 'The supplier couldn\'t meet the deadline, so we had to find a ___ solution.', choices: ['workaround', 'workout', 'outwork', 'overwork'], answer: 0 },
  { level: 'B2', skill: 'grammaire', text: 'I wish I ___ more time to finish the project.', choices: ['have', 'had', 'will have', 'am having'], answer: 1 },
  { level: 'B2', skill: 'compréhension', context: '"While the campaign drove plenty of traffic, conversions remained flat, which suggests the landing page, not the ads, is the bottleneck."', text: 'According to the text, what is the problem?', choices: ['The ads', 'Not enough traffic', 'The landing page', 'The budget'], answer: 2 },
  { level: 'B2', skill: 'vocabulaire', text: '"To be on the fence" means…', choices: ['to be in danger', 'to be undecided', 'to be outside', 'to be angry'], answer: 1 },
  // C1
  { level: 'C1', skill: 'grammaire', text: 'Not only ___ late, but he also forgot the slides.', choices: ['he was', 'was he', 'he has been', 'did he was'], answer: 1 },
  { level: 'C1', skill: 'vocabulaire', text: 'Her feedback was ___: short, direct and to the point.', choices: ['verbose', 'terse', 'vague', 'lavish'], answer: 1 },
  { level: 'C1', skill: 'grammaire', text: 'Had we known about the delay, we ___ the client.', choices: ['would warn', 'would have warned', 'had warned', 'will have warned'], answer: 1 },
  { level: 'C1', skill: 'compréhension', context: '"The rebrand was hardly the runaway success the agency touted; if anything, it alienated the brand\'s most loyal customers."', text: 'What is the writer\'s opinion of the rebrand?', choices: ['Very successful', 'Mostly negative', 'Neutral', 'Too early to say'], answer: 1 },
  { level: 'C1', skill: 'vocabulaire', text: 'We need to ___ the risks before signing the contract.', choices: ['weigh up', 'weigh in', 'weigh down', 'weigh out'], answer: 0 },
  // C2
  { level: 'C2', skill: 'vocabulaire', text: 'His apology seemed ___, as if he were reading from a script.', choices: ['perfunctory', 'perpetual', 'pertinent', 'profuse'], answer: 0 },
  { level: 'C2', skill: 'grammaire', text: 'It\'s high time the board ___ a decision.', choices: ['makes', 'made', 'will make', 'has made'], answer: 1 },
  { level: 'C2', skill: 'compréhension', context: '"To call the merger a marriage of equals would be to stretch the definition of equality beyond recognition."', text: 'What does the writer imply?', choices: ['The companies are equal', 'One company clearly dominates', 'The merger failed', 'The merger is romantic'], answer: 1 },
  { level: 'C2', skill: 'vocabulaire', text: 'The proposal was ___ by bureaucratic red tape for months.', choices: ['hamstrung', 'hamstrang', 'hammered', 'heralded'], answer: 0 },
  { level: 'C2', skill: 'grammaire', text: 'Little ___ that the deal was about to collapse.', choices: ['they knew', 'did they know', 'knew they', 'they did know'], answer: 1 },
]

export const TOTAL_QUESTIONS = 12

export const WRITING_PROMPTS = [
  'Describe your job or your studies, and what you like or dislike about it (5-8 sentences).',
  'Tell me about your last vacation or a trip you remember (5-8 sentences).',
  'Write a short message to a colleague to explain that a project will be late and propose a solution (5-8 sentences).',
]

// Test adaptatif : on part de B1, +1 cran si bonne réponse, -1 si mauvaise (pas de 0.5 après 4 questions).
export class Adaptive {
  ability = 2 // index dans LEVELS (B1)
  history: { q: Question; correct: boolean }[] = []
  used = new Set<Question>()

  next(): Question {
    const lvl = LEVELS[Math.round(this.ability)]
    const pool = BANK.filter((q) => q.level === lvl && !this.used.has(q))
    const any = pool.length ? pool : BANK.filter((q) => !this.used.has(q)).sort(
      (a, b) => Math.abs(LEVELS.indexOf(a.level) - this.ability) - Math.abs(LEVELS.indexOf(b.level) - this.ability))
    const q = any[Math.floor(Math.random() * Math.min(any.length, pool.length ? any.length : 2))]
    this.used.add(q)
    return q
  }

  answer(q: Question, choice: number) {
    const correct = choice === q.answer
    this.history.push({ q, correct })
    const step = this.history.length <= 4 ? 1 : 0.5
    this.ability = Math.max(0, Math.min(5, this.ability + (correct ? step : -step)))
    return correct
  }

  // Niveau estimé : niveau le plus haut où l'on réussit au moins 60 % (min 2 questions), sinon capacité finale
  estimate(): Level {
    let best = -1
    for (let i = 0; i < LEVELS.length; i++) {
      const qs = this.history.filter((h) => h.q.level === LEVELS[i])
      if (qs.length >= 2 && qs.filter((h) => h.correct).length / qs.length >= 0.6) best = i
    }
    const byAbility = Math.round(this.ability)
    const idx = best >= 0 ? Math.round((best + byAbility) / 2) : byAbility
    return LEVELS[Math.max(0, Math.min(5, idx))]
  }
}
