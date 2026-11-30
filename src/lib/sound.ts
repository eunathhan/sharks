// Efeitos sonoros 8-bit gerados com WebAudio (sem arquivos).
let ctx: AudioContext | null = null
let muted = localStorage.getItem('sharks:muted') === '1'

export const isMuted = () => muted
export function setMuted(m: boolean) { muted = m; localStorage.setItem('sharks:muted', m ? '1' : '0') }

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.05) {
  if (!ctx) return
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(vol, ctx.currentTime + start)
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur)
  o.connect(g).connect(ctx.destination)
  o.start(ctx.currentTime + start)
  o.stop(ctx.currentTime + start + dur + 0.02)
}

const SOUNDS: Record<string, [number, number, number][]> = {
  click: [[660, 0, 0.05]],
  coin: [[988, 0, 0.08], [1319, 0.08, 0.2]],
  deal: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1], [1047, 0.3, 0.3]],
  fail: [[330, 0, 0.15], [262, 0.15, 0.3]],
  tick: [[880, 0, 0.03]],
  phase: [[440, 0, 0.08], [880, 0.08, 0.12]],
}

export function play(name: keyof typeof SOUNDS) {
  if (muted) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    for (const [f, s, d] of SOUNDS[name]) tone(f, s, d)
  } catch { /* sem áudio */ }
}
