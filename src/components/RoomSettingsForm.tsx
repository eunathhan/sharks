import type { Settings } from '../lib/types'
import { brlShort } from '../lib/format'

export interface RoomForm { name: string; is_public: boolean; max_players: 4 | 5; settings: Settings }

const CAPITALS = [500000, 1000000, 2000000, 5000000, 10000000]

export function RoomSettingsForm({ value, onChange, disabled }: { value: RoomForm; onChange: (v: RoomForm) => void; disabled?: boolean }) {
  const s = value.settings
  const set = (patch: Partial<RoomForm>) => onChange({ ...value, ...patch })
  const setS = (patch: Partial<Settings>) => onChange({ ...value, settings: { ...s, ...patch } })
  return (
    <fieldset disabled={disabled} className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
      <label className="sm:col-span-2">
        <span className="label">Nome da sala</span>
        <input className="input" maxLength={32} value={value.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div>
        <span className="label">Visibilidade</span>
        <div className="flex">
          <button type="button" className={`btn btn-sm flex-1 ${value.is_public ? '' : 'btn-ghost'}`} onClick={() => set({ is_public: true })}>🌐 Pública</button>
          <button type="button" className={`btn btn-sm flex-1 ${!value.is_public ? 'btn-gold' : 'btn-ghost'}`} onClick={() => set({ is_public: false })}>🔒 Privada</button>
        </div>
      </div>
      <div>
        <span className="label">Máximo de jogadores</span>
        <div className="flex">
          {[4, 5].map((n) => (
            <button key={n} type="button" className={`btn btn-sm flex-1 ${value.max_players === n ? 'btn-blue' : 'btn-ghost'}`} onClick={() => set({ max_players: n as 4 | 5 })}>{n} Sharks</button>
          ))}
        </div>
      </div>
      <label>
        <span className="label">Capital inicial por Shark</span>
        <select className="input" value={s.capital} onChange={(e) => setS({ capital: Number(e.target.value) })}>
          {CAPITALS.map((c) => <option key={c} value={c}>{brlShort(c)}</option>)}
        </select>
      </label>
      <label>
        <span className="label">Empresas na partida: {s.companies}</span>
        <input type="range" min={3} max={12} value={s.companies} onChange={(e) => setS({ companies: Number(e.target.value) })} />
      </label>
      <label>
        <span className="label">Tempo de pitch: {s.pitch_time}s</span>
        <input type="range" min={15} max={120} step={5} value={s.pitch_time} onChange={(e) => setS({ pitch_time: Number(e.target.value) })} />
      </label>
      <label>
        <span className="label">Tempo por pergunta: {s.question_time}s</span>
        <input type="range" min={10} max={60} step={5} value={s.question_time} onChange={(e) => setS({ question_time: Number(e.target.value) })} />
      </label>
      <label>
        <span className="label">Tempo de leilão: {s.auction_time}s</span>
        <input type="range" min={20} max={120} step={5} value={s.auction_time} onChange={(e) => setS({ auction_time: Number(e.target.value) })} />
      </label>
      <label>
        <span className="label">Velocidade da simulação</span>
        <select className="input" value={s.sim_speed} onChange={(e) => setS({ sim_speed: e.target.value as Settings['sim_speed'] })}>
          <option value="lenta">Lenta (48s)</option>
          <option value="normal">Normal (30s)</option>
          <option value="rapida">Rápida (16s)</option>
        </select>
      </label>
      <label className="sm:col-span-2 flex items-center gap-3 cursor-pointer">
        <input type="checkbox" className="w-5 h-5 accent-[#f5c542]" checked={s.secret_bids} onChange={(e) => setS({ secret_bids: e.target.checked })} />
        <span>Propostas secretas (só são reveladas quando o leilão fecha)</span>
      </label>
    </fieldset>
  )
}
