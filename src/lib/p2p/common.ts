// Configuração comum do modo P2P (sem Supabase).
// A descoberta de pares usa relays públicos Nostr (Trystero); os dados do jogo
// trafegam direto entre os navegadores via WebRTC, criptografados.
export const APP_ID = 'sharks-game.eunathhan.github.io'

/** Funções que um convidado pode pedir ao navegador do criador (mesmas regras do Supabase). */
export const REMOTE_ALLOWED = new Set([
  'join_room', 'get_state', 'set_ready', 'update_room', 'kick_player', 'leave_room', 'close_room',
  'start_game', 'choose_specialty', 'ack_phase', 'ask_question', 'place_offer', 'respond_counter', 'play_again',
  'add_bot', 'remove_bot',
])
/** Chamadas que não mudam a sala (não precisam avisar os outros). */
export const READ_ONLY = new Set(['get_state', 'list_public_rooms'])

export type RpcRequest = { fn: string; args: Record<string, unknown> }
export type RpcResponse = { ok: true; data: unknown } | { ok: false; error: string }
export type Status = 'connecting' | 'online' | 'lost'
