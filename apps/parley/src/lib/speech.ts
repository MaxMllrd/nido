// Synthèse vocale gratuite intégrée au navigateur / iPhone, en anglais américain.
let voice: SpeechSynthesisVoice | null = null
function pickVoice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang?.replace('_', '-').startsWith('en-US'))
  voice = voices.find((v) => /Samantha|Google US|Ava|Allison|Aria|Jenny/i.test(v.name)) ?? voices[0] ?? null
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  pickVoice()
  speechSynthesis.onvoiceschanged = pickVoice
}
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window
export function speak(text: string) {
  if (!canSpeak) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text.replace(/\*[^*]+\*/g, ''))
  u.lang = 'en-US'
  if (voice) u.voice = voice
  u.rate = 0.95
  speechSynthesis.speak(u)
}
