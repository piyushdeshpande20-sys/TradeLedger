import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { PlaybookDialog } from '@/components/PlaybookDialog'
import { api, type PlanInput, type PlanUpdateInput, type Playbook } from '@/lib/api'

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function RuleTag({ tone, children }: { tone: string; children: string }) {
  const cls =
    tone === 'override'
      ? 'text-amber-300'
      : tone === 'playbook'
        ? 'text-emerald-400'
        : 'text-neutral-500'
  return <span className={`text-[10px] font-medium uppercase tracking-wide ${cls}`}>{children}</span>
}

export function PlansPage() {
  const queryClient = useQueryClient()
  const [planDate, setPlanDate] = useState(todayISO())
  const [playbookId, setPlaybookId] = useState<number | null>(null)
  const [bias, setBias] = useState<PlanInput['bias']>(null)
  const [eventRisk, setEventRisk] = useState(false)
  const [support, setSupport] = useState('')
  const [resistance, setResistance] = useState('')
  const [maxLoss, setMaxLoss] = useState('')
  const [maxTrades, setMaxTrades] = useState('')
  const [setupsText, setSetupsText] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [playbookDialogOpen, setPlaybookDialogOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const { data: plans = [] } = useQuery({
    queryKey: ['plans'],
    queryFn: api.listPlans,
  })

  const { data: playbooks = [] } = useQuery({
    queryKey: ['playbooks'],
    queryFn: api.listPlaybooks,
  })

  const defaultPlaybook = playbooks.find((p) => p.is_default) ?? playbooks[0] ?? null

  const { data: currentPlan, isFetched } = useQuery({
    queryKey: ['plan', planDate],
    queryFn: () => api.getPlanByDate(planDate),
    retry: false,
  })

  const setupLabel = (item: Record<string, unknown>) => {
    const value = item.setup ?? item.name ?? item.label
    return typeof value === 'string' ? value : ''
  }

  const prefillFromPlaybook = (pb: Playbook) => {
    setMaxLoss(pb.max_daily_loss?.toString() ?? '')
    setMaxTrades(pb.max_trades_default?.toString() ?? '')
    setSetupsText((pb.setup_library ?? []).map(setupLabel).filter(Boolean).join('\n'))
  }

  const levelsToText = (value: unknown): string => {
    if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
    return typeof value === 'string' ? value : ''
  }

  const textToLevels = (text: string): string[] =>
    text
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean)

  // populate form when an existing plan loads for the date
  useEffect(() => {
    if (currentPlan) {
      setEditingId(currentPlan.id)
      setPlaybookId(currentPlan.playbook_id)
      setBias(currentPlan.bias)
      setEventRisk(currentPlan.event_risk)
      const levels: Record<string, unknown> = currentPlan.key_levels ?? {}
      setSupport(levelsToText(levels.support))
      setResistance(levelsToText(levels.resistance))
      setMaxLoss(currentPlan.max_loss?.toString() ?? '')
      setMaxTrades(currentPlan.max_trades?.toString() ?? '')
      setSetupsText(
        (currentPlan.planned_setups ?? [])
          .map((s) => s.setup ?? '')
          .filter(Boolean)
          .join('\n')
      )
    } else if (isFetched) {
      setEditingId(null)
      setPlaybookId(null)
      setBias(null)
      setEventRisk(false)
      setSupport('')
      setResistance('')
      setMaxLoss('')
      setMaxTrades('')
      setSetupsText('')
    }
  }, [currentPlan, isFetched])

  useEffect(() => {
    if (!editingId && !playbookId && defaultPlaybook) {
      setPlaybookId(defaultPlaybook.id)
    }
  }, [editingId, playbookId, defaultPlaybook])

  useEffect(() => {
    if (!editingId && playbookId && !maxLoss && !maxTrades && !setupsText) {
      const pb = playbooks.find((p) => p.id === playbookId)
      if (pb) prefillFromPlaybook(pb)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbookId, playbooks, editingId])

  const savePlan = useMutation({
    mutationFn: async () => {
      const setups = setupsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((setup) => ({ setup }))
      const supportLevels = textToLevels(support)
      const resistanceLevels = textToLevels(resistance)
      const keyLevels: Record<string, unknown> | null =
        supportLevels.length || resistanceLevels.length
          ? {
              ...(supportLevels.length ? { support: supportLevels } : {}),
              ...(resistanceLevels.length ? { resistance: resistanceLevels } : {}),
            }
          : null
      const common: PlanUpdateInput = {
        playbook_id: playbookId,
        bias,
        key_levels: keyLevels,
        event_risk: eventRisk,
        max_loss: maxLoss ? Number(maxLoss) : null,
        max_trades: maxTrades ? Number(maxTrades) : null,
        planned_setups: setups.length ? setups : null,
      }
      if (editingId) return api.updatePlan(editingId, common)
      return api.createPlan({ plan_date: planDate, ...common })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plans'] })
      queryClient.invalidateQueries({ queryKey: ['plan', planDate] })
      setMessage('Plan saved')
      setTimeout(() => setMessage(null), 2000)
    },
    onError: (e) => setMessage(`Error: ${e.message}`),
  })

  const deletePlan = useMutation({
    mutationFn: (id: number) => api.deletePlan(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plans'] })
      queryClient.invalidateQueries({ queryKey: ['plan', planDate] })
      setEditingId(null)
      setPlaybookId(null)
      setBias(null)
      setEventRisk(false)
      setSupport('')
      setResistance('')
      setMaxLoss('')
      setMaxTrades('')
      setSetupsText('')
      setDeleteConfirm(false)
      setMessage('Plan deleted')
      setTimeout(() => setMessage(null), 2000)
    },
    onError: (e) => {
      setDeleteConfirm(false)
      setMessage(`Error: ${e.message}`)
    },
  })

  const handlePlaybookChange = (value: string) => {
    const id = value === 'NONE' ? null : Number(value)
    setPlaybookId(id)
    if (!editingId && id) {
      const pb = playbooks.find((p) => p.id === id)
      if (pb) prefillFromPlaybook(pb)
    }
  }

  const startToday = () => {
    setPlanDate(todayISO())
    setEditingId(null)
    setPlaybookId(defaultPlaybook?.id ?? null)
    setBias(null)
    setEventRisk(false)
    setSupport('')
    setResistance('')
    setMaxLoss('')
    setMaxTrades('')
    setSetupsText('')
    if (defaultPlaybook) prefillFromPlaybook(defaultPlaybook)
  }

  const selectedPlaybook = playbooks.find((p) => p.id === playbookId) ?? null

  const toISODate = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`

  const shiftDay = (delta: number) => {
    const d = new Date(`${planDate}T00:00:00`)
    d.setDate(d.getDate() + delta)
    setPlanDate(toISODate(d))
  }

  const copyPreviousPlan = async () => {
    const d = new Date(`${planDate}T00:00:00`)
    d.setDate(d.getDate() - 1)
    const prev = toISODate(d)
    try {
      const p = await api.getPlanByDate(prev)
      setPlaybookId(p.playbook_id)
      setBias(p.bias)
      setEventRisk(p.event_risk)
      const levels: Record<string, unknown> = p.key_levels ?? {}
      setSupport(levelsToText(levels.support))
      setResistance(levelsToText(levels.resistance))
      setMaxLoss(p.max_loss?.toString() ?? '')
      setMaxTrades(p.max_trades?.toString() ?? '')
      setSetupsText(
        (p.planned_setups ?? [])
          .map((s) => s.setup ?? '')
          .filter(Boolean)
          .join('\n')
      )
      setMessage(`Copied plan from ${prev}`)
      setTimeout(() => setMessage(null), 2000)
    } catch {
      setMessage('No plan found for previous day')
      setTimeout(() => setMessage(null), 2000)
    }
  }

  const tagForNumeric = (value: string, pbValue: number | null | undefined) => {
    if (value === '') return pbValue != null ? 'playbook' : '—'
    if (pbValue == null) return 'custom'
    return Number(value) === pbValue ? 'playbook' : 'override'
  }

  const effMaxLoss = maxLoss ? Number(maxLoss) : (selectedPlaybook?.max_daily_loss ?? null)
  const effMaxTrades = maxTrades
    ? Number(maxTrades)
    : (selectedPlaybook?.max_trades_default ?? null)
  const effQtyLots = selectedPlaybook?.qty_lots ?? null
  const effSetupsCount = setupsText.trim()
    ? setupsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean).length
    : (selectedPlaybook?.setup_library ?? []).length
  const effChecklistCount = (selectedPlaybook?.pre_trade_checklist ?? []).length
  const effSquareOff = selectedPlaybook?.square_off_time ?? null
  const effRiskPerTrade = selectedPlaybook?.risk_per_trade ?? null

  const pbSetupsText = (selectedPlaybook?.setup_library ?? [])
    .map(setupLabel)
    .filter(Boolean)
    .join('\n')
    .trim()
  const maxLossTag = tagForNumeric(maxLoss, selectedPlaybook?.max_daily_loss)
  const maxTradesTag = tagForNumeric(maxTrades, selectedPlaybook?.max_trades_default)
  const qtyLotsTag = effQtyLots != null ? 'playbook' : '—'
  const setupsTag = setupsText.trim()
    ? setupsText.trim() === pbSetupsText
      ? 'playbook'
      : 'override'
    : pbSetupsText
      ? 'playbook'
      : '—'
  const squareOffTag = effSquareOff ? 'playbook' : '—'
  const checklistTag = effChecklistCount ? 'playbook' : '—'
  const riskTag = effRiskPerTrade != null ? 'playbook' : '—'

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4 rounded-md border border-neutral-800 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-medium">{editingId ? 'Edit' : 'New'} plan</h2>
          <Button type="button" variant="secondary" size="sm" onClick={startToday}>
            Start today
          </Button>
        </div>
        <div className="space-y-1">
          <Label htmlFor="plan-date">Trading date</Label>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => shiftDay(-1)}
            >
              ‹ Prev
            </Button>
            <Input
              id="plan-date"
              type="date"
              value={planDate}
              onChange={(e) => setPlanDate(e.target.value)}
              className="flex-1"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => shiftDay(1)}
            >
              Next ›
            </Button>
          </div>
          <button
            type="button"
            className="text-xs text-blue-400 hover:underline"
            onClick={copyPreviousPlan}
          >
            Copy previous day
          </button>
        </div>
        <div className="rounded-md border border-neutral-800/70 p-3 space-y-3">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            1 · Daily context
          </p>
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <div className="space-y-1">
            <Label>Playbook</Label>
            <Select
              value={playbookId ? String(playbookId) : 'NONE'}
              onValueChange={handlePlaybookChange}
            >
              <SelectTrigger>
                <SelectValue placeholder="No playbook" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">No playbook</SelectItem>
                {playbooks.map((pb) => (
                  <SelectItem key={pb.id} value={String(pb.id)}>
                    {pb.name}
                    {pb.is_default ? ' (default)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setPlaybookDialogOpen(true)}
          >
            Manage
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Bias</Label>
            <Select
              value={bias ?? 'NONE'}
              onValueChange={(v) =>
                setBias(v === 'NONE' ? null : (v as PlanInput['bias']))
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select bias" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">None</SelectItem>
                <SelectItem value="BULLISH">Bullish</SelectItem>
                <SelectItem value="BEARISH">Bearish</SelectItem>
                <SelectItem value="NEUTRAL">Neutral</SelectItem>
                <SelectItem value="NO_TRADE">No trade</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm text-neutral-300">
            <input
              type="checkbox"
              checked={eventRisk}
              onChange={(e) => setEventRisk(e.target.checked)}
              className="h-4 w-4"
            />
            Event risk
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="plan-support">Support levels</Label>
            <Textarea
              id="plan-support"
              rows={2}
              value={support}
              onChange={(e) => setSupport(e.target.value)}
              placeholder={'24500, 24450, 24400'}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="plan-resistance">Resistance levels</Label>
            <Textarea
              id="plan-resistance"
              rows={2}
              value={resistance}
              onChange={(e) => setResistance(e.target.value)}
              placeholder={'24650, 24700, 24750'}
            />
          </div>
        </div>
        </div>

        <div className="rounded-md border border-neutral-800/70 p-3 space-y-3">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            2 · Risk &amp; setups
          </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="plan-maxloss">Max loss (₹)</Label>
            <Input
              id="plan-maxloss"
              type="number"
              min="0"
              value={maxLoss}
              onChange={(e) => setMaxLoss(e.target.value)}
              placeholder="e.g. 5000"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="plan-maxtrades">Max trades</Label>
            <Input
              id="plan-maxtrades"
              type="number"
              min="1"
              value={maxTrades}
              onChange={(e) => setMaxTrades(e.target.value)}
              placeholder="e.g. 3"
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="plan-setups">Planned setups (one per line)</Label>
          <Textarea
            id="plan-setups"
            rows={6}
            value={setupsText}
            onChange={(e) => setSetupsText(e.target.value)}
            placeholder={'ORB breakout above VWAP\nPE buying on rejection at resistance'}
          />
        </div>
        </div>

        <div className="rounded-md border border-neutral-800/70 p-3 space-y-3">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            3 · Review
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Max loss</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>
                  {effMaxLoss != null ? `₹${effMaxLoss.toLocaleString('en-IN')}` : '—'}
                </span>
                <RuleTag tone={maxLossTag}>{maxLossTag}</RuleTag>
              </div>
            </div>
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Max trades</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>{effMaxTrades ?? '—'}</span>
                <RuleTag tone={maxTradesTag}>{maxTradesTag}</RuleTag>
              </div>
            </div>
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Default lots</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>{effQtyLots ?? '—'}</span>
                <RuleTag tone={qtyLotsTag}>{qtyLotsTag}</RuleTag>
              </div>
            </div>
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Setups</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>{effSetupsCount || '—'}</span>
                <RuleTag tone={setupsTag}>{setupsTag}</RuleTag>
              </div>
            </div>
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Square-off</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>{effSquareOff ? effSquareOff.slice(0, 5) : '—'}</span>
                <RuleTag tone={squareOffTag}>{squareOffTag}</RuleTag>
              </div>
            </div>
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Checklist</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>{effChecklistCount ? `${effChecklistCount} items` : '—'}</span>
                <RuleTag tone={checklistTag}>{checklistTag}</RuleTag>
              </div>
            </div>
            <div className="rounded bg-neutral-900/60 p-2">
              <div className="text-neutral-500">Risk / trade</div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span>
                  {effRiskPerTrade != null ? `₹${effRiskPerTrade.toLocaleString('en-IN')}` : '—'}
                </span>
                <RuleTag tone={riskTag}>{riskTag}</RuleTag>
              </div>
            </div>
          </div>
        <div className="flex items-center gap-3">
          <Button onClick={() => savePlan.mutate()} disabled={savePlan.isPending}>
            {savePlan.isPending ? 'Saving…' : 'Save plan'}
          </Button>
          {editingId && (
            <Button
              variant="secondary"
              className="text-red-300"
              onClick={() => setDeleteConfirm(true)}
              disabled={deletePlan.isPending}
            >
              Delete plan
            </Button>
          )}
          {message && <span className="text-sm text-neutral-400">{message}</span>}
        </div>
        </div>
      </div>

      <div className="rounded-md border border-neutral-800">
        <Table>
          <TableHeader>
            <TableRow className="border-neutral-800 hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>Playbook</TableHead>
              <TableHead>Bias</TableHead>
              <TableHead className="text-right">Max loss</TableHead>
              <TableHead className="text-right">Max trades</TableHead>
              <TableHead className="text-right">Setups</TableHead>
              <TableHead>Flags</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-neutral-500">
                  No plans yet.
                </TableCell>
              </TableRow>
            )}
            {plans.map((p) => (
              <TableRow
                key={p.id}
                className={`border-neutral-800 cursor-pointer hover:bg-neutral-900 ${
                  p.plan_date === planDate ? 'bg-neutral-900' : ''
                }`}
                onClick={() => setPlanDate(p.plan_date)}
              >
                <TableCell className="whitespace-nowrap">{p.plan_date}</TableCell>
                <TableCell>
                  {p.playbook_id
                    ? playbooks.find((pb) => pb.id === p.playbook_id)?.name ?? `#${p.playbook_id}`
                    : '—'}
                </TableCell>
                <TableCell>{p.bias ?? '—'}</TableCell>
                <TableCell className="text-right">
                  {p.max_loss != null ? `₹${p.max_loss.toLocaleString('en-IN')}` : '—'}
                </TableCell>
                <TableCell className="text-right">{p.max_trades ?? '—'}</TableCell>
                <TableCell className="text-right">{p.planned_setups?.length ?? 0}</TableCell>
                <TableCell>
                  {p.event_risk ? (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-300">
                      Event risk
                    </span>
                  ) : (
                    '—'
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <PlaybookDialog open={playbookDialogOpen} onOpenChange={setPlaybookDialogOpen} />

      <AlertDialog open={deleteConfirm} onOpenChange={setDeleteConfirm}>
        <AlertDialogContent className="bg-neutral-900 border-neutral-800 text-neutral-100">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete plan?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. Plans with linked trades cannot be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-500"
              onClick={() => editingId && deletePlan.mutate(editingId)}
            >
              {deletePlan.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
