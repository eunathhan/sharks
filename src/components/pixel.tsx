import { useEffect, useMemo, useState, type ReactNode } from 'react'

// ---------------------------------------------------------------------
// Sprites em pixel art (SVG), desenhados como mapas de caracteres.
// ---------------------------------------------------------------------
function Sprite({ rows, palette, size = 64, className = '' }: { rows: string[]; palette: Record<string, string>; size?: number; className?: string }) {
  const rects = useMemo(() => {
    const out: ReactNode[] = []
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = palette[row[x]]
        if (c) out.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={c} />)
      }
    })
    return out
  }, [rows, palette])
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} className={`pixel ${className}`} aria-hidden>
      {rects}
    </svg>
  )
}

const SHARK_ROWS = [
  '.......oo.......',
  '......obbo......',
  '.....obbbbo.....',
  '...oobbbbbboo...',
  '..obbbbbbbbbbo..',
  '.obbbbbbbbbbbbo.',
  '.obwkbbbbbbkwbo.',
  '.obbbbbbbbbbbbo.',
  '.obllllllllllbo.',
  '.obltltltltltbo.',
  '.odllllllllllldo',
  '..oddddddddddo..',
  '..oossscgcsssoo.',
  '.ossssscgcssssso',
  '.osssssgssssssso',
  '.osssssgssssssso',
]

export const SHARK_SKINS = [
  { b: '#7f97b8', d: '#566d8f', s: '#1d2a52', g: '#f5c542', name: 'Clássico' },
  { b: '#3fb7a8', d: '#2a8378', s: '#2a1f4a', g: '#ff5d73', name: 'Recife' },
  { b: '#5bd16f', d: '#3b9a4b', s: '#122a1d', g: '#f5c542', name: 'Verde Grana' },
  { b: '#f2b740', d: '#b8862a', s: '#1b1b2b', g: '#3aa0ff', name: 'Ouro' },
  { b: '#a07cf0', d: '#7354b8', s: '#1a1a3a', g: '#2bd97c', name: 'Neon' },
  { b: '#ee6a6a', d: '#b04646', s: '#16213e', g: '#e8e8e8', name: 'Martelo' },
  { b: '#4f7df0', d: '#3457b0', s: '#0d1530', g: '#f5c542', name: 'Abissal' },
  { b: '#d8dee9', d: '#9aa6bb', s: '#2b1d1d', g: '#ff5d73', name: 'Branco' },
]

export function SharkAvatar({ skin = 0, size = 64, className = '' }: { skin?: number; size?: number; className?: string }) {
  const s = SHARK_SKINS[((skin % 8) + 8) % 8]
  const palette = useMemo(() => ({
    o: '#0b1020', b: s.b, d: s.d, l: '#e6eefa', w: '#ffffff', k: '#0b1020', t: '#ffffff', s: s.s, c: '#f4f7ff', g: s.g,
  }), [s])
  return <Sprite rows={SHARK_ROWS} palette={palette} size={size} className={className} />
}

const FOUNDER_ROWS = [
  '................',
  '.....hhhhhh.....',
  '....hhhhhhhh....',
  '....hffffffh....',
  '....ffeffeff....',
  '....ffffffff....',
  '....fffmmfff....',
  '.....ffffff.....',
  '......ffff......',
  '...sssccccsss...',
  '..ssssscsssssss.',
  '..ssssscsssssss.',
  '..ff.sssssss.ff.',
  '..ff.sssssss.ff.',
  '.....pp...pp....',
  '.....oo...oo....',
]
const SKIN_TONES = ['#f1c7a4', '#d9a273', '#a8693f', '#6e4126', '#f5d0b5', '#c48a5c', '#8d5a36', '#e8b48c']
const HAIR = ['#2b1a10', '#f5d36b', '#7a3b1c', '#111111', '#c0392b', '#5b3a29', '#dcdcdc', '#3a2a7a']
const SHIRT = ['#3aa0ff', '#ff5d73', '#2bd97c', '#f5c542', '#b06bff', '#ff9f43', '#23d5d5', '#e8e8e8']

export function FounderSprite({ variant = 0, size = 96, className = '' }: { variant?: number; size?: number; className?: string }) {
  const v = ((variant % 8) + 8) % 8
  const palette = useMemo(() => ({
    h: HAIR[v], f: SKIN_TONES[(v * 3) % 8], e: '#0b1020', m: '#8b2b2b', s: SHIRT[(v * 5) % 8], c: '#f4f7ff', p: '#1d2a52', o: '#0b1020',
  }), [v])
  return <Sprite rows={FOUNDER_ROWS} palette={palette} size={size} className={className} />
}

function prng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000) / 1000 }
}

export function CompanyLogo({ seed, color, size = 48 }: { seed: number; color: string; size?: number }) {
  const cells = useMemo(() => {
    const r = prng(seed)
    const out: [number, number][] = []
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (r() > 0.45) { out.push([x, y]); if (x < 2) out.push([4 - x, y]) }
    return out
  }, [seed])
  return (
    <svg viewBox="0 0 7 7" width={size} height={size} className="pixel shrink-0" aria-hidden>
      <rect width="7" height="7" fill="#0b1020" />
      <rect x="0.5" y="0.5" width="6" height="6" fill="#18234a" />
      {cells.map(([x, y]) => <rect key={`${x}${y}`} x={x + 1} y={y + 1} width={1.02} height={1.02} fill={color} />)}
    </svg>
  )
}

// ---------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------
export function Panel({ children, className = '', title, dark }: { children: ReactNode; className?: string; title?: ReactNode; dark?: boolean }) {
  return (
    <section className={`panel ${dark ? 'panel-dark' : ''} p-4 ${className}`}>
      {title && <h2 className="font-pixel text-[11px] text-gold mb-3 uppercase">{title}</h2>}
      {children}
    </section>
  )
}

export function Logo({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <SharkAvatar skin={0} size={size === 'lg' ? 72 : 36} className="anim-bob" />
      <span className={`logo-text ${size === 'lg' ? 'text-4xl sm:text-6xl' : 'text-lg'}`}>SHARKS</span>
    </div>
  )
}

export function Timer({ seconds, total }: { seconds: number; total?: number }) {
  const pct = total ? Math.max(0, Math.min(100, (seconds / total) * 100)) : 100
  const danger = seconds <= 5
  return (
    <div className="flex items-center gap-2 min-w-[110px]">
      <span className={`font-pixel text-xs ${danger ? 'text-danger anim-blink' : 'text-gold'}`}>⏱ {seconds}s</span>
      {total ? (
        <div className="h-2 flex-1 bg-ink">
          <div className={`h-2 ${danger ? 'bg-danger' : 'bg-gold'}`} style={{ width: `${pct}%`, transition: 'width .25s steps(2)' }} />
        </div>
      ) : null}
    </div>
  )
}

export function Typewriter({ text, speed = 18 }: { text: string; speed?: number }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    const t = setInterval(() => setN((x) => { if (x >= text.length) { clearInterval(t); return x } return x + 1 }), speed)
    return () => clearInterval(t)
  }, [text, speed])
  return <span>{text.slice(0, n)}{n < text.length && <span className="anim-blink">▌</span>}</span>
}

export function Badge({ children, color = 'bg-panel2', className = '' }: { children: ReactNode; color?: string; className?: string }) {
  return <span className={`font-pixel text-[8px] px-2 py-1 ${color} ${className} inline-block`}>{children}</span>
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'good' | 'bad' | 'gold' }) {
  const c = tone === 'good' ? 'text-money' : tone === 'bad' ? 'text-danger' : tone === 'gold' ? 'text-gold' : 'text-white'
  return (
    <div className="bg-ink/70 px-3 py-2">
      <div className="label !mb-1">{label}</div>
      <div className={`text-2xl leading-none ${c}`}>{value}</div>
    </div>
  )
}
