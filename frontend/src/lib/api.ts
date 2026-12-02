// API client — all requests go through the Vite /api proxy to FastAPI.

export interface Instrument {
  id: number
  underlying: string
  exchange: string
  instrument_type: string
  expiry_date: string
  strike: number
  option_type: 'CE' | 'PE' | null
  lot_size: number
  tick_size: number
  is_active: boolean
}

export interface InstrumentInput {
  underlying: string
  exchange?: 'NSE' | 'BSE' | 'MCX'
  instrument_type?: 'INDEX_OPTION' | 'STOCK_OPTION' | 'COMMODITY_OPTION' | 'FUTURES'
  expiry_date: string
  strike: number
  option_type?: 'CE' | 'PE' | null
  lot_size?: number
  tick_size?: number
}

export interface InstrumentDeleteResult {
  id: number
  deleted: boolean
  deactivated: boolean
  trade_count: number
}

export interface Playbook {
  id: number
  name: string
  underlying: string | null
  is_default: boolean
  qty_lots: number | null
  risk_per_trade: number | null
  max_daily_loss: number | null
  max_trades_default: number | null
  position_sizing_method: string | null
  square_off_time: string | null
  no_trade_windows: Record<string, unknown>[] | null
  setup_library: Record<string, unknown>[] | null
  pre_trade_checklist: Record<string, unknown>[] | null
  liquidity_filters: Record<string, unknown> | null
  created_at: string
}

export interface PlaybookInput {
  name: string
  underlying?: string | null
  is_default?: boolean
  qty_lots?: number | null
  risk_per_trade?: number | null
  max_daily_loss?: number | null
  max_trades_default?: number | null
  position_sizing_method?: string | null
  square_off_time?: string | null
  no_trade_windows?: Record<string, unknown>[] | null
  setup_library?: Record<string, unknown>[] | null
  pre_trade_checklist?: Record<string, unknown>[] | null
  liquidity_filters?: Record<string, unknown> | null
}

export interface JournalEntry {
  id: number
  trade_id: number
  emotion: number | null
  confidence: number | null
  lesson: string | null
  created_at: string
}

export interface Trade {
  id: number
  trade_date: string
  instrument_id: number
  plan_id: number | null
  entry_side: 'BUY' | 'SELL'
  exit_side: 'BUY' | 'SELL'
  entry_time: string | null
  entry_price: number
  exit_time: string | null
  exit_price: number | null
  qty: number
  planned_sl_price: number | null
  planned_target_price: number | null
  planned_rr: number | null
  max_hold_minutes: number
  exit_reason: string | null
  trade_group_id: number | null
  conviction: number | null
  intended_exit_price: number | null
  r_multiple: number | null
  charges: Record<string, number> | null
  gross_pnl: number | null
  net_pnl: number | null
  is_open: boolean
  notes: string | null
  setup: string | null
  playbook_id: number | null
  instrument: Instrument | null
  journal: JournalEntry | null
}

export interface Plan {
  id: number
  plan_date: string
  playbook_id: number | null
  rules_snapshot: Record<string, unknown> | null
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'NO_TRADE' | null
  key_levels: Record<string, unknown> | null
  event_risk: boolean
  max_loss: number | null
  max_trades: number | null
  qty_lots: number | null
  planned_setups: { setup?: string }[] | null
  created_at: string
}

export interface PlanInput {
  plan_date: string
  playbook_id?: number | null
  bias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'NO_TRADE' | null
  key_levels?: Record<string, unknown> | null
  event_risk?: boolean
  max_loss?: number | null
  max_trades?: number | null
  qty_lots?: number | null
  planned_setups?: { setup?: string }[] | null
}

export type PlanUpdateInput = Partial<Omit<PlanInput, 'plan_date'>>

export interface TradeListResponse {
  items: Trade[]
  total: number
}

export interface TradeInput {
  trade_date: string
  instrument_id: number
  plan_id?: number | null
  entry_side?: 'BUY' | 'SELL'
  exit_side?: 'BUY' | 'SELL'
  entry_time?: string | null
  entry_price: number
  planned_sl_price: number
  planned_target_price?: number | null
  planned_rr?: number | null
  max_hold_minutes?: number
  exit_reason?: string | null
  trade_group_id?: number | null
  conviction?: number | null
  exit_time?: string | null
  exit_price?: number | null
  intended_exit_price?: number | null
  qty: number
  notes?: string | null
  setup?: string | null
  playbook_id?: number | null
}

export interface PartialExitInput {
  exit_qty: number
  exit_time?: string | null
  exit_price: number
  intended_exit_price?: number | null
  exit_reason?: string | null
  notes?: string | null
}

export interface AccountValue {
  capital: number
  as_of_date: string
  updated_at: string
}

export interface CapitalAdjustment {
  id: number
  adj_date: string
  amount: number
  note: string | null
  created_at: string
}

export interface EquityPoint {
  date: string
  capital: number
  realized_pnl: number
  open_mtm: number
  equity: number
}

export interface EquityCurve {
  points: EquityPoint[]
  starting_capital: number | null
  current_equity: number | null
  total_pnl: number | null
  roi_pct: number | null
  max_drawdown: number | null
  max_drawdown_pct: number | null
}

export interface InstrumentProgression {
  id: number
  underlying: string
  current_recommended_lots: number
  current_actual_lots: number
  trades_at_current_lot: number
  progression_pnl: number
  avg_investment_per_trade: number | null
  scale_up_threshold: number | null
  scale_down_threshold: number | null
  last_alert_type: string | null
  last_alert_at: string | null
  alert_acknowledged: boolean
  lookback_days: number
  min_trades_required: number
  updated_at: string
}

export interface ProgressionCalculationResult {
  action: 'scale_up' | 'scale_down' | 'hold'
  current_lots: number
  recommended_lots?: number | null
  threshold?: number | null
  current_pnl?: number | null
  trades_count?: number | null
  reason?: string | null
}

export interface TargetSuggestion {
  suggested_target: number
  risk_points: number
  risk_value: number
  charges_at_target: number
  expected_net_pnl: number | null
  achieved_rr: number | null
}

export interface AnalyticsSummary {
  trade_count: number
  open_trades?: number
  note?: string
  total_net_pnl?: number
  total_gross_pnl?: number
  total_charges?: number
  charges_pct_of_gross_profit?: number | null
  win_rate?: number
  profit_factor?: number | null
  avg_win?: number | null
  avg_loss?: number | null
  payoff_ratio?: number | null
  expectancy_r?: number | null
  r_trade_count?: number
  r_win_rate?: number | null
  r_profit_factor?: number | null
  avg_planned_rr?: number | null
  avg_realized_r?: number | null
  max_drawdown?: number
  max_loss_streak?: number
  scratch_trades?: number
  time_buckets?: Record<string, { trades: number; net_pnl: number; win_rate: number | null }>
  avg_hold_minutes?: number | null
  trades_over_max_hold?: number
  time_stop_exits?: number
  exit_reasons?: Record<string, number>
  by_instrument?: Record<string, { trades: number; net_pnl: number; win_rate: number | null }>
  expiry_split?: Record<string, { trades: number; net_pnl: number; win_rate: number | null }>
  avg_entry_premium?: number | null
  journal?: {
    coverage_pct: number | null
    journaled_trades: number
    avg_emotion_wins: number | null
    avg_emotion_losses: number | null
    avg_confidence_wins: number | null
    avg_confidence_losses: number | null
    lessons_count: number
  }
  theta_drag_estimate?: number | null
  theta_trades?: number
}

export interface Insight {
  id: string
  severity: 'critical' | 'warning' | 'info'
  category: string
  title: string
  detail: string
  evidence: Record<string, unknown>
}

export interface TimeBreach {
  trade_id: number
  instrument: string
  entry_time: string
  entry_price: number
  max_hold_minutes: number
  hold_minutes: number
  over_by_minutes: number
}

export interface InsightsResponse {
  trade_count: number
  insights: Insight[]
  summary: AnalyticsSummary
}

export interface WeeklyReport {
  week: string
  from: string
  to: string
  summary: AnalyticsSummary
  insights: Insight[]
  adherence: {
    trades_linked_pct: number | null
    days_planned: number
    days_traded: number
    unplanned_trade_days: string[]
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`${res.status}: ${body}`)
  }
  if (res.status === 204) return undefined as T
  return res.json()
}

export const api = {
  health: () => request<{ status: string; db: string }>('/health'),

  getSummary: (params?: { from?: string; to?: string }) => {
    const q = new URLSearchParams()
    if (params?.from) q.set('from', params.from)
    if (params?.to) q.set('to', params.to)
    const qs = q.toString()
    return request<AnalyticsSummary>(`/analytics/summary${qs ? `?${qs}` : ''}`)
  },

  getWeeklyReport: (params?: { year?: number; week?: number }) => {
    const q = new URLSearchParams()
    if (params?.year) q.set('year', String(params.year))
    if (params?.week) q.set('week', String(params.week))
    const qs = q.toString()
    return request<WeeklyReport>(`/reports/weekly${qs ? `?${qs}` : ''}`)
  },

  getTimeBreaches: () => {
    return request<{ breaches: TimeBreach[] }>('/alerts/time-breaches')
  },

  getInsights: (params?: { from?: string; to?: string }) => {
    const q = new URLSearchParams()
    if (params?.from) q.set('from', params.from)
    if (params?.to) q.set('to', params.to)
    const qs = q.toString()
    return request<InsightsResponse>(`/insights${qs ? `?${qs}` : ''}`)
  },

  listTrades: (params?: { from?: string; to?: string }) => {
    const q = new URLSearchParams()
    if (params?.from) q.set('from', params.from)
    if (params?.to) q.set('to', params.to)
    const qs = q.toString()
    return request<TradeListResponse>(`/trades${qs ? `?${qs}` : ''}`)
  },

  createTrade: (input: TradeInput) =>
    request<Trade>('/trades', { method: 'POST', body: JSON.stringify(input) }),

  updateTrade: (id: number, input: Partial<TradeInput>) =>
    request<Trade>(`/trades/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  partialExit: (id: number, input: PartialExitInput) =>
    request<Trade>(`/trades/${id}/partial-exit`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  getTrade: (id: number) => request<Trade>(`/trades/${id}`),

  suggestTarget: (params: {
    entry_price: number
    sl_price: number
    rr?: number
    qty?: number
    instrument_id: number
    entry_side?: string
  }) => {
    const q = new URLSearchParams({
      entry_price: String(params.entry_price),
      sl_price: String(params.sl_price),
      rr: String(params.rr ?? 3),
      qty: String(params.qty ?? 1),
      instrument_id: String(params.instrument_id),
      entry_side: params.entry_side ?? 'BUY',
    })
    return request<TargetSuggestion>(`/trades/suggest-target?${q}`)
  },

  getJournal: (tradeId: number) =>
    request<JournalEntry>(`/trades/${tradeId}/journal`),

  upsertJournal: (tradeId: number, input: {
    emotion?: number | null
    confidence?: number | null
    lesson?: string | null
  }) =>
    request<JournalEntry>(`/trades/${tradeId}/journal`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  deleteTrade: (id: number) =>
    request<void>(`/trades/${id}`, { method: 'DELETE' }),

  listInstruments: (params?: { search?: string; active_only?: boolean }) => {
    const q = new URLSearchParams()
    if (params?.search) q.set('search', params.search)
    if (params?.active_only !== undefined) q.set('active_only', String(params.active_only))
    const qs = q.toString()
    return request<Instrument[]>(`/instruments${qs ? `?${qs}` : ''}`)
  },

  createInstrument: (input: InstrumentInput) =>
    request<Instrument>('/instruments', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateInstrument: (id: number, input: InstrumentInput & { is_active?: boolean }) =>
    request<Instrument>(`/instruments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  deleteInstrument: (id: number) =>
    request<InstrumentDeleteResult>(`/instruments/${id}`, { method: 'DELETE' }),

  listPlans: () => request<Plan[]>('/plans'),

  getPlanByDate: (date: string) =>
    request<Plan>(`/plans/by-date/${date}`),

  createPlan: (input: PlanInput) =>
    request<Plan>('/plans', { method: 'POST', body: JSON.stringify(input) }),

  updatePlan: (id: number, input: PlanUpdateInput) =>
    request<Plan>(`/plans/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  deletePlan: (id: number) =>
    request<void>(`/plans/${id}`, { method: 'DELETE' }),

  listPlaybooks: () => request<Playbook[]>('/playbooks'),

  createPlaybook: (input: PlaybookInput) =>
    request<Playbook>('/playbooks', { method: 'POST', body: JSON.stringify(input) }),

  updatePlaybook: (id: number, input: Partial<PlaybookInput>) =>
    request<Playbook>(`/playbooks/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  deletePlaybook: (id: number) =>
    request<void>(`/playbooks/${id}`, { method: 'DELETE' }),

  getAccount: () => request<AccountValue | null>('/account'),

  upsertAccount: (input: { capital: number; as_of_date: string }) =>
    request<AccountValue>('/account', { method: 'PUT', body: JSON.stringify(input) }),

  listAdjustments: () => request<CapitalAdjustment[]>('/account/adjustments'),

  createAdjustment: (input: { adj_date: string; amount: number; note?: string | null }) =>
    request<CapitalAdjustment>('/account/adjustments', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  deleteAdjustment: (id: number) =>
    request<void>(`/account/adjustments/${id}`, { method: 'DELETE' }),

  getEquityCurve: (params?: { from_date?: string; to_date?: string }) => {
    const q = new URLSearchParams()
    if (params?.from_date) q.set('from_date', params.from_date)
    if (params?.to_date) q.set('to_date', params.to_date)
    const qs = q.toString()
    return request<EquityCurve>(`/account/equity${qs ? `?${qs}` : ''}`)
  },

  listProgression: () =>
    request<InstrumentProgression[]>('/progression'),

  getProgression: (underlying: string) =>
    request<InstrumentProgression>(`/progression/${underlying}`),

  calculateProgression: (underlying: string) =>
    request<ProgressionCalculationResult>(`/progression/calculate/${underlying}`),

  acknowledgeProgression: (input: { underlying: string; new_lots: number }) =>
    request<{ status: string; new_lots: number }>('/progression/acknowledge', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
}
