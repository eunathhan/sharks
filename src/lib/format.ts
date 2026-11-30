import type { Segment, Settings } from './types'

export const brl = (v: number | null | undefined) =>
  v == null ? '—' : 'R$ ' + Math.round(Number(v)).toLocaleString('pt-BR')

export const brlShort = (v: number) => {
  const n = Number(v)
  const a = Math.abs(n)
  if (a >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`
  if (a >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`
  return brl(n)
}

export const num = (v: number) => Number(v).toLocaleString('pt-BR')

export const SEGMENTS: Record<Segment, { label: string; icon: string; color: string; desc: string }> = {
  varejo: { label: 'Varejo', icon: '🛒', color: '#ff9f43', desc: 'Lojas, mercados e marketplaces.' },
  tecnologia: { label: 'Tecnologia', icon: '💻', color: '#3aa0ff', desc: 'Apps, software e inteligência artificial.' },
  alimentacao: { label: 'Alimentação', icon: '🍔', color: '#ff5d73', desc: 'Restaurantes, bebidas e delivery.' },
  imobiliario: { label: 'Imobiliário', icon: '🏢', color: '#b06bff', desc: 'Construção, aluguel e espaços.' },
  moda: { label: 'Moda', icon: '👗', color: '#f5c542', desc: 'Roupas, calçados e acessórios.' },
  financas: { label: 'Finanças', icon: '💰', color: '#2bd97c', desc: 'Pagamentos, crédito e seguros.' },
}
export const SEGMENT_LIST = Object.keys(SEGMENTS) as Segment[]

export const DEFAULT_SETTINGS: Settings = {
  capital: 1000000, companies: 8, pitch_time: 45, question_time: 25, auction_time: 45, sim_speed: 'normal', secret_bids: true,
}

export const STATUS_LABEL: Record<string, string> = {
  lobby: 'Lobby', specialty: 'Especialidades', pitch: 'Pitch', questions: 'Perguntas', auction: 'Leilão',
  counter: 'Contraproposta', verdict: 'Veredito', portfolio: 'Carteiras', simulation: 'Simulação', results: 'Resultado', closed: 'Encerrada',
}
