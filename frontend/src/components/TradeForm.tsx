import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { api, type Instrument } from '@/lib/api'

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function instrumentLabel(i: Instrument): string {
  const d = new Date(i.expiry_date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  })
  return `${i.underlying} ${i.strike} ${i.option_type ?? ''} ${d}`.replace(/\s+/g, ' ').trim()
}

const RR_PRESETS = ['1', '1.5', '2', '3', '4', '5', 'custom']
const EXIT_REASONS = ['target', 'stop_loss', 'time_stop', 'manual', 'expiry'] as const

interface Props {
  onDone?: () => void
}

export function TradeForm({ onDone }: Props) {
  const queryClient = useQueryClient()
  const { data: instruments = [] } = useQuery({
    queryKey: ['instruments'],
    queryFn: () => api.listInstruments(),
  })
  const { data: plans = [] } = useQuery({
    queryKey: ['plans'],
    queryFn: api.listPlans,
  })
  const { data: playbooks = [] } = useQuery({
    queryKey: ['playbooks'],
    queryFn: api.listPlaybooks,
  })
  const { data: tradesData } = useQuery({
    queryKey: ['trades'],
    queryFn: () => api.listTrades(),
  })

  const [tradeDate, setTradeDate] = useState(todayISO())
  const [planId, setPlanId] = useState('')
  const [playbookId, setPlaybookId] = useState('')
  const [setup, setSetup] = useState('')
  const [instrumentId, setInstrumentId] = useState('')
  const [entryTime, setEntryTime] = useState('')
  const [entryPrice, setEntryPrice] = useState('')
  const [slPrice, setSlPrice] = useState('')
  const [rrPreset, setRrPreset] = useState('3')
  const [rrCustom, setRrCustom] = useState('')
  const [maxHold, setMaxHold] = useState('25')
  const [exitReason, setExitReason] = useState<string>('manual')
  const [exitTime, setExitTime] = useState('')
  const [exitPrice, setExitPrice] = useState('')
  const [qty, setQty] = useState('1')
  const [conviction, setConviction] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirmedItems, setConfirmedItems] = useState<Record<string, boolean>>({})

  const [showNewInst, setShowNewInst] = useState(false)
  const [newUnderlying, setNewUnderlying] = useState('NIFTY')
  const [newExpiry, setNewExpiry] = useState('')
  const [newStrike, setNewStrike] = useState('')
  const [newOptType, setNewOptType] = useState<'CE' | 'PE'>('CE')

  const [showNewPlan, setShowNewPlan] = useState(false)
  const [newPlanMaxLoss, setNewPlanMaxLoss] = useState('')
  const [newPlanMaxTrades, setNewPlanMaxTrades] = useState('')
  const [newPlanSetups, setNewPlanSetups] = useState('')
  const [planFormError, setPlanFormError] = useState<string | null>(null)

  const createInstrument = useMutation({
    mutationFn: api.createInstrument,
    onSuccess: (inst) => {
      queryClient.invalidateQueries({ queryKey: ['instruments'] })
      setInstrumentId(String(inst.id))
      setShowNewInst(false)
    },
  })

  const createPlan = useMutation({
    mutationFn: api.createPlan,
    onSuccess: (plan) => {
      queryClient.invalidateQueries({ queryKey: ['plans'] })
      setPlanId(String(plan.id))
      setShowNewPlan(false)
      setNewPlanMaxLoss('')
      setNewPlanMaxTrades('')
      setNewPlanSetups('')
      setPlanFormError(null)
    },
    onError: (e) => setPlanFormError(e.message),
  })

  const dayPlans = plans.filter((p) => p.plan_date === tradeDate)
  const defaultPlaybook = playbooks.find((p) => p.is_default) ?? playbooks[0] ?? null
  const selected = instruments.find((i) => i.id === Number(instrumentId))

  const rrValue = rrPreset === 'custom' ? Number(rrCustom) : Number(rrPreset)
  const entryNum = Number(entryPrice)
  const slNum = Number(slPrice)
  const qtyNum = Number(qty) || 1

  const canSuggest =
    instrumentId && entryPrice && slPrice &&
    Number.isFinite(entryNum) && Number.isFinite(slNum) &&
    entryNum > 0 && slNum > 0 && slNum < entryNum &&
    Number.isFinite(rrValue) && rrValue > 0

  const { data: suggestion } = useQuery({
    queryKey: ['suggest-target', instrumentId, entryPrice, slPrice, rrValue, qtyNum],
    queryFn: () =>
      api.suggestTarget({
        entry_price: entryNum,
        sl_price: slNum,
        rr: rrValue,
        qty: qtyNum,
        instrument_id: Number(instrumentId),
      }),
    enabled: Boolean(canSuggest),
    staleTime: 10_000,
  })

  const riskPoints = canSuggest ? Math.abs(entryNum - slNum) : null
  const riskValue =
    riskPoints != null && selected ? riskPoints * selected.lot_size * qtyNum : null

  // Pre-trade risk gate vs selected daily plan (plan overrides playbook defaults)
  const selectedPlan = dayPlans.find((p) => String(p.id) === planId)
  const selectedPlaybook = playbooks.find((p) => String(p.id) === playbookId) ?? null
  const dayTrades = (tradesData?.items ?? []).filter((t) => t.trade_date === tradeDate)
  const tradesUsed = dayTrades.length
  const dayNet = dayTrades.reduce((s, t) => s + (t.net_pnl ?? 0), 0)
  const lossUsed = Math.max(0, -dayNet)
  const maxTradesAllowed = selectedPlan?.max_trades ?? selectedPlaybook?.max_trades_default ?? null
  const maxLossAllowed = selectedPlan?.max_loss ?? selectedPlaybook?.max_daily_loss ?? null
  const riskGateErrors: string[] = []
  if (maxTradesAllowed != null && tradesUsed >= maxTradesAllowed) {
    riskGateErrors.push(
      `Max ${maxTradesAllowed} trades allowed — ${tradesUsed} already logged`
    )
  }
  if (
    maxLossAllowed != null &&
    riskValue != null &&
    lossUsed + riskValue > maxLossAllowed
  ) {
    riskGateErrors.push(
      `Risk ₹${Math.round(riskValue).toLocaleString('en-IN')} + day loss ₹${Math.round(lossUsed).toLocaleString('en-IN')} exceeds max loss ₹${Math.round(maxLossAllowed).toLocaleString('en-IN')}`
    )
  }

  // Rules source: plan snapshot wins; otherwise fall back to the playbook directly
  const snapshot = selectedPlan?.rules_snapshot ?? null
  const effectiveChecklist =
    (snapshot?.pre_trade_checklist as Record<string, unknown>[] | undefined) ??
    (selectedPlaybook?.pre_trade_checklist as Record<string, unknown>[] | null) ??
    []
  const checklistItems = effectiveChecklist
    .map((item) => {
      const value = item.item ?? item.label ?? item.check ?? item.setup
      return typeof value === 'string' ? value : ''
    })
    .filter(Boolean)
  const plannedSetups = (
    selectedPlan?.planned_setups ??
    (selectedPlaybook?.setup_library as { setup?: string }[] | null) ??
    []
  )
    .map((s) => s.setup ?? '')
    .filter(Boolean)
  const checklistStatus = (text: string): boolean | null => {
    const t = text.toLowerCase()
    if (/sl|stop/.test(t)) return Boolean(slPrice)
    if (/target/.test(t)) return Boolean(canSuggest && suggestion)
    if (/loss|risk/.test(t)) return riskGateErrors.length === 0 && riskValue != null
    if (/trade/.test(t))
      return !(maxTradesAllowed != null && tradesUsed >= maxTradesAllowed)
    return null
  }
  const manualChecklistItems = checklistItems.filter((item) => checklistStatus(item) === null)
  const checklistIncomplete = manualChecklistItems.some((item) => !confirmedItems[item])
  const planBias = selectedPlan?.bias ?? null
  const planEventRisk = selectedPlan?.event_risk ?? false
  const planLevels = (selectedPlan?.key_levels ?? {}) as Record<string, unknown>
  const levelList = (value: unknown): string[] => {
    if (Array.isArray(value)) return value.map((v) => String(v)).filter(Boolean)
    return typeof value === 'string' && value ? [value] : []
  }
  const supportLevels = levelList(planLevels.support)
  const resistanceLevels = levelList(planLevels.resistance)
  const squareOff =
    (typeof snapshot?.square_off_time === 'string' ? snapshot.square_off_time : null) ??
    (selectedPlaybook?.square_off_time
      ? String(selectedPlaybook.square_off_time).slice(0, 5)
      : null)

  // Auto-select playbook matching the instrument's underlying; qty prefill from plan/playbook
  useEffect(() => {
    if (!selected) return
    const match = playbooks.find((p) => p.underlying === selected.underlying)
    const fallback = playbooks.find((p) => p.is_default) ?? playbooks[0] ?? null
    setPlaybookId(String((match ?? fallback)?.id ?? ''))
  }, [instrumentId])

  useEffect(() => {
    const lots = selectedPlan?.qty_lots ?? selectedPlaybook?.qty_lots
    if (lots != null) setQty(String(lots))
  }, [selectedPlan?.id, selectedPlaybook?.id])

  useEffect(() => {
    setConfirmedItems({})
  }, [selectedPlan?.id])

  const createTrade = useMutation({
    mutationFn: api.createTrade,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trades'] })
      onDone?.()
    },
    onError: (e) => setError(e.message),
  })

  function submitPlan() {
    setPlanFormError(null)
    const maxLoss = newPlanMaxLoss ? Number(newPlanMaxLoss) : null
    const maxTrades = newPlanMaxTrades ? Number(newPlanMaxTrades) : null
    if (maxLoss != null && !(maxLoss >= 0)) return setPlanFormError('Max loss must be 0 or more')
    if (maxTrades != null && !(Number.isInteger(maxTrades) && maxTrades > 0))
      return setPlanFormError('Max trades must be a positive whole number')
    const setups = newPlanSetups
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((setup) => ({ setup }))
    createPlan.mutate({
      plan_date: tradeDate,
      playbook_id: defaultPlaybook?.id ?? null,
      max_loss: maxLoss,
      max_trades: maxTrades,
      planned_setups: setups.length ? setups : null,
    })
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!instrumentId) return setError('Select an instrument')
    if (!entryPrice) return setError('Entry price required')
    if (!slPrice || !(slNum > 0)) return setError('Stop-loss price is required')
    if (slNum >= entryNum) return setError('SL must be below entry price (BUY)')
    if (!Number.isFinite(rrValue) || rrValue <= 0) return setError('Pick a valid R:R')
    const hasExit = Boolean(exitTime || exitPrice)
    if (hasExit && !(exitTime && exitPrice))
      return setError('Exit needs both time and price (or leave both empty)')
    if (hasExit && entryTime && exitTime < entryTime)
      return setError('Exit time cannot be before entry time')
    if (riskGateErrors.length) return setError(riskGateErrors[0])
    if (checklistIncomplete) return setError('Confirm remaining checklist items')

    createTrade.mutate({
      trade_date: tradeDate,
      instrument_id: Number(instrumentId),
      plan_id: planId ? Number(planId) : null,
      playbook_id: playbookId ? Number(playbookId) : null,
      entry_time: entryTime || null,
      entry_price: entryNum,
      planned_sl_price: slNum,
      planned_rr: rrValue,
      max_hold_minutes: Number(maxHold) || 25,
      exit_reason: hasExit ? exitReason : null,
      exit_time: hasExit ? exitTime : null,
      exit_price: hasExit ? Number(exitPrice) : null,
      qty: qtyNum,
      conviction: conviction ? Number(conviction) : null,
      notes: notes || null,
      setup: setup || null,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="tf-date">Date</Label>
          <Input
            id="tf-date"
            type="date"
            value={tradeDate}
            onChange={(e) => {
              setTradeDate(e.target.value)
              setPlanId('')
              setSetup('')
              setShowNewPlan(false)
              setPlanFormError(null)
            }}
          />
        </div>
        <div className="space-y-1">
          <Label>Instrument</Label>
          <Select value={instrumentId} onValueChange={setInstrumentId}>
            <SelectTrigger>
              <SelectValue placeholder="Select contract" />
            </SelectTrigger>
            <SelectContent>
              {instruments.map((i) => (
                <SelectItem key={i.id} value={String(i.id)} className="truncate">
                  {instrumentLabel(i)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="button"
            className="text-xs text-blue-400 hover:underline"
            onClick={() => setShowNewInst((v) => !v)}
          >
            {showNewInst ? 'Cancel new contract' : '+ New contract'}
          </button>
        </div>
      </div>

      {showNewInst && (
        <div className="rounded-md border border-neutral-800 p-3 grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Underlying</Label>
            <Input value={newUnderlying} onChange={(e) => setNewUnderlying(e.target.value.toUpperCase())} />
          </div>
          <div className="space-y-1">
            <Label>Expiry</Label>
            <Input type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Strike</Label>
            <Input type="number" step="50" value={newStrike} onChange={(e) => setNewStrike(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Type</Label>
            <Select value={newOptType} onValueChange={(v) => setNewOptType(v as 'CE' | 'PE')}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="CE">CE</SelectItem>
                <SelectItem value="PE">PE</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!newExpiry || !newStrike || createInstrument.isPending}
              onClick={() =>
                createInstrument.mutate({
                  underlying: newUnderlying,
                  exchange: newUnderlying === 'CRUDEOIL' ? 'MCX' : 'NSE',
                  instrument_type: newUnderlying === 'CRUDEOIL' ? 'COMMODITY_OPTION' : 'INDEX_OPTION',
                  expiry_date: newExpiry,
                  strike: Number(newStrike),
                  option_type: newOptType,
                  lot_size: newUnderlying === 'CRUDEOIL' ? 100 : 65,
                  tick_size: newUnderlying === 'CRUDEOIL' ? 0.10 : 0.05,
                })
              }
            >
              Create contract
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-1">
        <Label>Plan for {tradeDate}</Label>
        <Select value={planId} onValueChange={setPlanId}>
          <SelectTrigger>
            <SelectValue placeholder={dayPlans.length ? 'Link to plan (optional)' : 'No plan for this date'} />
          </SelectTrigger>
          <SelectContent>
            {dayPlans.map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>
                Plan #{p.id}
                {p.max_trades ? ` · max ${p.max_trades} trades` : ''}
                {p.max_loss ? ` · max loss ₹${p.max_loss}` : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {playbooks.length > 0 && (
          <div className="space-y-1 pt-1">
            <Label className="text-xs">Playbook (rules & checklist)</Label>
            <Select value={playbookId} onValueChange={setPlaybookId}>
              <SelectTrigger>
                <SelectValue placeholder="Select playbook" />
              </SelectTrigger>
              <SelectContent>
                {playbooks.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}{p.underlying ? ` · ${p.underlying}` : ''}
                    {p.qty_lots ? ` · ${p.qty_lots} lot${p.qty_lots > 1 ? 's' : ''}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {plannedSetups.length > 0 && (
          <div className="space-y-1 pt-1">
            <Label className="text-xs">Setup {selectedPlan ? '(from plan)' : '(from playbook)'}</Label>
            <Select value={setup} onValueChange={setSetup}>
              <SelectTrigger>
                <SelectValue placeholder="Tag the setup you traded" />
              </SelectTrigger>
              <SelectContent>
                {plannedSetups.map((s) => (
                  <SelectItem key={s} value={s} className="truncate">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {dayPlans.length === 0 && (
          <div className="rounded-md border border-neutral-800 p-3 space-y-2">
            <p className="text-xs text-neutral-500">
              No plan for this date — the trade will be logged as unplanned.
            </p>
            <button
              type="button"
              className="text-xs text-blue-400 hover:underline"
              onClick={() => setShowNewPlan((v) => !v)}
            >
              {showNewPlan ? 'Cancel plan' : '+ Create plan for this date'}
            </button>
            {showNewPlan && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Max loss (₹)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={newPlanMaxLoss}
                      onChange={(e) => setNewPlanMaxLoss(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max trades</Label>
                    <Input
                      type="number"
                      min="1"
                      value={newPlanMaxTrades}
                      onChange={(e) => setNewPlanMaxTrades(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Planned setups (one per line)</Label>
                  <Textarea
                    rows={3}
                    value={newPlanSetups}
                    onChange={(e) => setNewPlanSetups(e.target.value)}
                    placeholder="ORB breakout above VWAP"
                  />
                </div>
                {planFormError && <p className="text-xs text-red-400">{planFormError}</p>}
                <Button type="button" size="sm" disabled={createPlan.isPending} onClick={submitPlan}>
                  {createPlan.isPending ? 'Creating…' : 'Create plan'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {selectedPlan && (
        <div className="rounded-md border border-neutral-800 bg-neutral-900/40 p-3 space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {planBias && (
              <span className="rounded bg-neutral-800 px-2 py-0.5 text-neutral-300">
                Bias: {planBias}
              </span>
            )}
            {planEventRisk && (
              <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                Event risk
              </span>
            )}
            {supportLevels.map((level) => (
              <span key={`s-${level}`} className="rounded bg-neutral-800 px-2 py-0.5 text-neutral-300">
                S {level}
              </span>
            ))}
            {resistanceLevels.map((level) => (
              <span key={`r-${level}`} className="rounded bg-neutral-800 px-2 py-0.5 text-neutral-300">
                R {level}
              </span>
            ))}
            {squareOff && (
              <span className="rounded bg-neutral-800 px-2 py-0.5 text-neutral-300">
                Square-off {squareOff.slice(0, 5)}
              </span>
            )}
          </div>
          {plannedSetups.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {plannedSetups.map((setup) => (
                <span
                  key={setup}
                  className="rounded bg-neutral-800 px-2 py-0.5 text-xs text-neutral-300"
                >
                  {setup}
                </span>
              ))}
            </div>
          )}
          {checklistItems.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs text-neutral-500">Pre-trade checklist</p>
              {checklistItems.map((item) => {
                const status = checklistStatus(item)
                const confirmed = Boolean(confirmedItems[item])
                return (
                  <div key={item} className="flex items-center gap-2 text-xs">
                    {status === null ? (
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) =>
                          setConfirmedItems({ ...confirmedItems, [item]: e.target.checked })
                        }
                        className="h-3.5 w-3.5"
                      />
                    ) : (
                      <span className={status ? 'text-emerald-400' : 'text-red-400'}>
                        {status ? '✓' : '✗'}
                      </span>
                    )}
                    <span className={status === false ? 'text-red-300' : 'text-neutral-300'}>
                      {item}
                    </span>
                    <span className="ml-auto text-[10px] font-medium uppercase tracking-wide text-neutral-500">
                      {status === true
                        ? 'auto-passed'
                        : status === false
                          ? 'auto-failed'
                          : confirmed
                            ? 'confirmed'
                            : 'confirm'}
                    </span>
                  </div>
                )
              })}
              {checklistIncomplete && (
                <p className="text-[11px] text-amber-300">
                  Confirm {manualChecklistItems.filter((i) => !confirmedItems[i]).length} manual
                  item(s) to save.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="tf-et">Entry time <span className="text-neutral-500">(optional)</span></Label>
          <div className="flex gap-2">
            <Input id="tf-et" type="time" value={entryTime} onChange={(e) => setEntryTime(e.target.value)} className="flex-1" />
            {entryTime && (
              <button type="button" onClick={() => setEntryTime('')} className="text-xs text-neutral-400 hover:text-neutral-200 px-2">Clear</button>
            )}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tf-ep">Entry price (₹)</Label>
          <Input id="tf-ep" type="number" step="0.05" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tf-sl">Stop-loss price (₹) *</Label>
          <Input id="tf-sl" type="number" step="0.05" value={slPrice} onChange={(e) => setSlPrice(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Risk : Reward</Label>
          <div className="flex gap-2">
            <Select value={rrPreset} onValueChange={setRrPreset}>
              <SelectTrigger className="flex-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RR_PRESETS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r === 'custom' ? 'Custom' : `1 : ${r}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {rrPreset === 'custom' && (
              <Input
                type="number"
                step="0.5"
                min="0.5"
                className="w-24"
                placeholder="R"
                value={rrCustom}
                onChange={(e) => setRrCustom(e.target.value)}
              />
            )}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tf-hold">Max hold (min)</Label>
          <Input id="tf-hold" type="number" min="1" value={maxHold} onChange={(e) => setMaxHold(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Qty (lots)</Label>
          <Input type="number" min="1" max="100" value={qty} onChange={(e) => setQty(e.target.value)} />
          <p className="text-xs text-neutral-500">
            Lot size: <span className="text-neutral-300 font-medium">{selected ? selected.lot_size : '—'}</span>
            {selected ? ` · ${selected.underlying}` : ''}
          </p>
        </div>
        <div className="space-y-1">
          <Label>Conviction <span className="text-neutral-500">(1–5)</span></Label>
          <div className="flex gap-1">
            {['1', '2', '3', '4', '5'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setConviction(conviction === c ? '' : c)}
                className={`h-9 flex-1 rounded-md border text-sm transition-colors ${
                  conviction === c
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-neutral-700 text-neutral-400 hover:border-neutral-500'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      {canSuggest && suggestion && (
        <div className="rounded-md border border-neutral-800 bg-neutral-900/50 p-3 text-sm space-y-1">
          <div className="flex justify-between">
            <span className="text-neutral-400">Risk</span>
            <span className="text-red-400">
              {riskPoints?.toFixed(2)} pts · ₹{riskValue?.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-400">Target (1:{rrValue}, net of charges)</span>
            <span className="text-emerald-400 font-medium">₹{suggestion.suggested_target.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-xs text-neutral-500">
            <span>Est. charges at target</span>
            <span>₹{suggestion.charges_at_target.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-xs text-neutral-500">
            <span>Expected net P&L</span>
            <span>₹{suggestion.expected_net_pnl?.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="tf-xt">Exit time <span className="text-neutral-500">(optional)</span></Label>
          <div className="flex gap-2">
            <Input id="tf-xt" type="time" value={exitTime} onChange={(e) => setExitTime(e.target.value)} className="flex-1" />
            {exitTime && (
              <button type="button" onClick={() => setExitTime('')} className="text-xs text-neutral-400 hover:text-neutral-200 px-2">Clear</button>
            )}
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tf-xp">Exit price (₹)</Label>
          <Input id="tf-xp" type="number" step="0.05" value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Exit reason</Label>
          <Select value={exitReason} onValueChange={setExitReason}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {EXIT_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {r.replace('_', ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tf-notes">Notes</Label>
          <Input id="tf-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="optional" />
        </div>
      </div>

      {riskGateErrors.length > 0 && (
        <div className="rounded-md border border-red-900/50 bg-red-950/20 p-2 text-xs text-red-300 space-y-0.5">
          {riskGateErrors.map((e) => (
            <p key={e}>⛔ {e}</p>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="flex justify-end gap-2">
        <Button
          type="submit"
          disabled={createTrade.isPending || riskGateErrors.length > 0 || checklistIncomplete}
        >
          {createTrade.isPending ? 'Saving…' : 'Save trade'}
        </Button>
      </div>
    </form>
  )
}
