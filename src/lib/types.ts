export type Segment = 'varejo' | 'tecnologia' | 'alimentacao' | 'imobiliario' | 'moda' | 'financas'
export type Status =
  | 'lobby' | 'specialty' | 'pitch' | 'questions' | 'auction' | 'counter'
  | 'verdict' | 'portfolio' | 'simulation' | 'results' | 'closed'

export interface Settings {
  capital: number
  companies: number
  pitch_time: number
  question_time: number
  auction_time: number
  sim_speed: 'lenta' | 'normal' | 'rapida'
  secret_bids: boolean
}

export interface Room {
  id: string
  code: string
  name: string
  is_public: boolean
  max_players: 4 | 5
  settings: Settings
  status: Status
  leader_id: string
  current_idx: number
  question_turn: number
  question_order: string[]
  counter: null | { player_id: string; nickname: string; offer_amount: number; offer_percent: number; amount: number; percent: number }
  verdict: null | { result: 'deal' | 'none'; player_id?: string; nickname?: string; amount?: number; percent?: number; note: string }
  phase_seq: number
  phase_started_at: string | null
  phase_deadline: string | null
  total_companies: number
}

export interface Player {
  id: string
  nickname: string
  avatar: number
  seat: number
  is_ready: boolean
  specialty: Segment | null
  cash: number
  online: boolean
  acked: boolean
  left: boolean
  is_bot?: boolean
  bot_style?: 'cauteloso' | 'equilibrado' | 'agressivo'
}

export interface SimPoint { q: number; value: number; event: string | null; text: string | null; change: number }
export interface Company {
  idx: number
  name: string
  segment: Segment
  segment_label: string
  founder: string
  founder_avatar: number
  city: string
  product: string
  story: string
  revenue: number
  profit: number
  customers: number
  growth: number
  debt: number
  risks: string[]
  market_potential: string
  ask_amount: number
  ask_percent: number
  valuation: number
  logo_color: string
  logo_seed: number
  status: 'pending' | 'sold' | 'unsold'
  winner_id: string | null
  deal_amount: number | null
  deal_percent: number | null
  sim: null | {
    start_value: number; final_value: number; timeline: SimPoint[]; outcome: 'normal' | 'falencia' | 'aquisicao'
    specialist: boolean; stake_value: number | null; profit: number | null
  }
}

export interface Question {
  company_idx: number
  player_id: string
  turn: number
  question: string | null
  answer: string | null
  options: { key: string; text: string }[] | null
}

export interface Offer { player_id: string; company_idx: number; submitted: boolean; amount: number | null; percent: number | null }
export interface FeedItem { id: number; kind: string; text: string; at: string }

export interface GameState {
  server_now: string
  kicked?: boolean
  room: Room
  me: string
  players: Player[]
  companies: Company[]
  questions: Question[]
  offers: Offer[]
  feed: FeedItem[]
}

export interface PublicRoom { code: string; name: string; max_players: number; players: number; leader: string; capital: number }
export interface Session { roomId: string; token: string; playerId: string; code: string; nickname?: string; /** só no navegador que criou a sala no modo P2P */ hostDb?: string }
