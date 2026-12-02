import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { api, type Playbook, type PlaybookInput } from '@/lib/api'

function linesToItems(text: string, key: string) {
  return text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((value) => ({ [key]: value }))
}

function itemsToLines(items: Record<string, unknown>[] | null, keys: string[]): string {
  return (items ?? [])
    .map((item) => {
      for (const key of keys) {
        const value = item[key]
        if (typeof value === 'string' && value.trim()) return value.trim()
      }
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

const emptyForm = {
  name: '',
  underlying: '',
  is_default: false,
  qty_lots: '',
  risk_per_trade: '',
  max_daily_loss: '',
  max_trades_default: '',
  position_sizing_method: '',
  square_off_time: '',
  setup_library: '',
  pre_trade_checklist: '',
}

export function PlaybookDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [windows, setWindows] = useState<{ start: string; end: string; reason: string }[]>([])
  const [filters, setFilters] = useState<{ key: string; value: string }[]>([])
  const [message, setMessage] = useState<string | null>(null)

  const { data: playbooks = [] } = useQuery({
    queryKey: ['playbooks'],
    queryFn: api.listPlaybooks,
    enabled: open,
  })

  useEffect(() => {
    if (!open) {
      setEditingId(null)
      setForm(emptyForm)
      setWindows([])
      setFilters([])
      setMessage(null)
    }
  }, [open])

  const resetForm = () => {
    setEditingId(null)
    setForm(emptyForm)
    setWindows([])
    setFilters([])
    setMessage(null)
  }

  const loadPlaybook = (pb: Playbook) => {
    setEditingId(pb.id)
    setForm({
      name: pb.name,
      underlying: pb.underlying ?? '',
      is_default: pb.is_default,
      qty_lots: pb.qty_lots?.toString() ?? '',
      risk_per_trade: pb.risk_per_trade?.toString() ?? '',
      max_daily_loss: pb.max_daily_loss?.toString() ?? '',
      max_trades_default: pb.max_trades_default?.toString() ?? '',
      position_sizing_method: pb.position_sizing_method ?? '',
      square_off_time: pb.square_off_time?.slice(0, 5) ?? '',
      setup_library: itemsToLines(pb.setup_library, ['setup', 'name', 'label']),
      pre_trade_checklist: itemsToLines(pb.pre_trade_checklist, ['item', 'label', 'check']),
    })
    setWindows(
      (pb.no_trade_windows ?? []).map((w) => ({
        start: typeof w.start === 'string' ? w.start : '',
        end: typeof w.end === 'string' ? w.end : '',
        reason: typeof w.reason === 'string' ? w.reason : '',
      }))
    )
    setFilters(
      Object.entries(pb.liquidity_filters ?? {}).map(([key, value]) => ({
        key,
        value: value == null ? '' : String(value),
      }))
    )
    setMessage(null)
  }

  const buildPayload = (): PlaybookInput => {
    return {
      name: form.name.trim(),
      underlying: form.underlying.trim().toUpperCase() || null,
      is_default: form.is_default,
      qty_lots: form.qty_lots ? Number(form.qty_lots) : null,
      risk_per_trade: form.risk_per_trade ? Number(form.risk_per_trade) : null,
      max_daily_loss: form.max_daily_loss ? Number(form.max_daily_loss) : null,
      max_trades_default: form.max_trades_default ? Number(form.max_trades_default) : null,
      position_sizing_method: form.position_sizing_method || null,
      square_off_time: form.square_off_time || null,
      setup_library: linesToItems(form.setup_library, 'setup'),
      pre_trade_checklist: linesToItems(form.pre_trade_checklist, 'item'),
      no_trade_windows: (() => {
        const rows = windows
          .map((w) => {
            const row: Record<string, unknown> = {}
            if (w.start) row.start = w.start
            if (w.end) row.end = w.end
            if (w.reason.trim()) row.reason = w.reason.trim()
            return row
          })
          .filter((row) => Object.keys(row).length > 0)
        return rows.length ? rows : null
      })(),
      liquidity_filters: (() => {
        const obj: Record<string, unknown> = {}
        filters.forEach((f) => {
          const key = f.key.trim()
          if (!key) return
          const raw = f.value.trim()
          const num = Number(raw)
          obj[key] = raw !== '' && Number.isFinite(num) ? num : raw || null
        })
        return Object.keys(obj).length ? obj : null
      })(),
    }
  }

  const savePlaybook = useMutation({
    mutationFn: async () => {
      const payload = buildPayload()
      if (editingId) return api.updatePlaybook(editingId, payload)
      return api.createPlaybook(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playbooks'] })
      resetForm()
      setMessage('Playbook saved')
      setTimeout(() => setMessage(null), 2000)
    },
    onError: (e) => setMessage(`Error: ${e.message}`),
  })

  const deletePlaybook = useMutation({
    mutationFn: (id: number) => api.deletePlaybook(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['playbooks'] })
      resetForm()
      setMessage('Playbook deleted')
      setTimeout(() => setMessage(null), 2000)
    },
    onError: (e) => setMessage(`Error: ${e.message}`),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Playbooks</DialogTitle>
          <DialogDescription>
            Recurring rules are snapshotted into each daily plan, so edits only affect future plans.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Saved</Label>
              <Button size="sm" variant="secondary" onClick={resetForm}>
                New
              </Button>
            </div>
            <div className="space-y-1">
              {playbooks.length === 0 && (
                <p className="text-sm text-neutral-500">No playbooks yet.</p>
              )}
              {playbooks.map((pb) => (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => loadPlaybook(pb)}
                  className={`w-full rounded-md border px-2 py-1.5 text-left text-sm ${
                    editingId === pb.id
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-neutral-800 hover:bg-neutral-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{pb.name}</span>
                    {pb.is_default && (
                      <span className="text-[10px] uppercase text-emerald-400">default</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="pb-name">Name</Label>
              <Input
                id="pb-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Intraday Options"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="pb-underlying">Underlying</Label>
                <Input
                  id="pb-underlying"
                  value={form.underlying}
                  onChange={(e) => setForm({ ...form, underlying: e.target.value.toUpperCase() })}
                  placeholder="NIFTY / CRUDEOIL / BANKNIFTY"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pb-qtylots">Default lots</Label>
                <Input
                  id="pb-qtylots"
                  type="number"
                  min="1"
                  value={form.qty_lots}
                  onChange={(e) => setForm({ ...form, qty_lots: e.target.value })}
                  placeholder="e.g. 1"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-neutral-300">
              <input
                type="checkbox"
                checked={form.is_default}
                onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
                className="h-4 w-4"
              />
              Default playbook
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="pb-risk">Risk per trade (₹)</Label>
                <Input
                  id="pb-risk"
                  type="number"
                  min="0"
                  value={form.risk_per_trade}
                  onChange={(e) => setForm({ ...form, risk_per_trade: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pb-maxloss">Max daily loss (₹)</Label>
                <Input
                  id="pb-maxloss"
                  type="number"
                  min="0"
                  value={form.max_daily_loss}
                  onChange={(e) => setForm({ ...form, max_daily_loss: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pb-maxtrades">Max trades</Label>
                <Input
                  id="pb-maxtrades"
                  type="number"
                  min="1"
                  value={form.max_trades_default}
                  onChange={(e) => setForm({ ...form, max_trades_default: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pb-squareoff">Square-off time</Label>
                <Input
                  id="pb-squareoff"
                  type="time"
                  value={form.square_off_time}
                  onChange={(e) => setForm({ ...form, square_off_time: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Position sizing method</Label>
              <Select
                value={form.position_sizing_method}
                onValueChange={(v) => setForm({ ...form, position_sizing_method: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FIXED_FRACTIONAL">Fixed fractional</SelectItem>
                  <SelectItem value="FIXED_RUPEES">Fixed rupees</SelectItem>
                  <SelectItem value="CONTRACTS">Fixed contracts</SelectItem>
                  <SelectItem value="OTHER">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-setups">Setup library (one per line)</Label>
              <Textarea
                id="pb-setups"
                rows={4}
                value={form.setup_library}
                onChange={(e) => setForm({ ...form, setup_library: e.target.value })}
                placeholder={'ORB breakout above VWAP\nPE buying on rejection'}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pb-checklist">Pre-trade checklist (one per line)</Label>
              <Textarea
                id="pb-checklist"
                rows={4}
                value={form.pre_trade_checklist}
                onChange={(e) => setForm({ ...form, pre_trade_checklist: e.target.value })}
                placeholder={'SL defined\nWithin daily loss limit\nNot in news window'}
              />
            </div>
            <details className="rounded-md border border-neutral-800 p-3">
              <summary className="cursor-pointer text-sm text-neutral-300">
                Advanced rules — no-trade windows &amp; liquidity filters
              </summary>
              <div className="mt-3 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">No-trade windows</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setWindows([...windows, { start: '', end: '', reason: '' }])}
                    >
                      Add window
                    </Button>
                  </div>
                  {windows.length === 0 && (
                    <p className="text-xs text-neutral-500">No windows defined.</p>
                  )}
                  {windows.map((w, i) => (
                    <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
                      <Input
                        type="time"
                        value={w.start}
                        onChange={(e) =>
                          setWindows(windows.map((x, idx) => (idx === i ? { ...x, start: e.target.value } : x)))
                        }
                      />
                      <Input
                        type="time"
                        value={w.end}
                        onChange={(e) =>
                          setWindows(windows.map((x, idx) => (idx === i ? { ...x, end: e.target.value } : x)))
                        }
                      />
                      <Input
                        value={w.reason}
                        placeholder="Reason"
                        onChange={(e) =>
                          setWindows(windows.map((x, idx) => (idx === i ? { ...x, reason: e.target.value } : x)))
                        }
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="text-red-300"
                        onClick={() => setWindows(windows.filter((_, idx) => idx !== i))}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">Liquidity filters</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setFilters([...filters, { key: '', value: '' }])}
                    >
                      Add filter
                    </Button>
                  </div>
                  {filters.length === 0 && (
                    <p className="text-xs text-neutral-500">No filters defined.</p>
                  )}
                  {filters.map((f, i) => (
                    <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                      <Input
                        value={f.key}
                        placeholder="min_oi"
                        onChange={(e) =>
                          setFilters(filters.map((x, idx) => (idx === i ? { ...x, key: e.target.value } : x)))
                        }
                      />
                      <Input
                        value={f.value}
                        placeholder="100000"
                        onChange={(e) =>
                          setFilters(filters.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x)))
                        }
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="text-red-300"
                        onClick={() => setFilters(filters.filter((_, idx) => idx !== i))}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </details>
          </div>
        </div>

        <DialogFooter className="sm:justify-between">
          <div className="flex items-center gap-2">
            {editingId && (
              <Button
                variant="secondary"
                className="text-red-300"
                onClick={() => deletePlaybook.mutate(editingId)}
                disabled={deletePlaybook.isPending}
              >
                {deletePlaybook.isPending ? 'Deleting…' : 'Delete'}
              </Button>
            )}
            {message && <span className="text-sm text-neutral-400">{message}</span>}
          </div>
          <Button onClick={() => savePlaybook.mutate()} disabled={savePlaybook.isPending || !form.name.trim()}>
            {savePlaybook.isPending ? 'Saving…' : editingId ? 'Update playbook' : 'Create playbook'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
