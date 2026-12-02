import { useState } from 'react'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { api, type Instrument, type InstrumentInput } from '@/lib/api'

const EXCHANGES = ['NSE', 'BSE', 'MCX'] as const
const INSTRUMENT_TYPES = ['INDEX_OPTION', 'STOCK_OPTION', 'COMMODITY_OPTION', 'FUTURES'] as const
const OPTION_TYPES = ['CE', 'PE'] as const

const UNDERLYING_PRESETS = {
  NIFTY: { exchange: 'NSE', instrument_type: 'INDEX_OPTION', lot_size: '65', tick_size: '0.05' },
  CRUDEOIL: { exchange: 'MCX', instrument_type: 'COMMODITY_OPTION', lot_size: '100', tick_size: '0.10' },
} as const

type UnderlyingPreset = keyof typeof UNDERLYING_PRESETS

function instrumentLabel(i: Instrument): string {
  const d = new Date(i.expiry_date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  })
  return `${i.underlying} ${i.strike} ${i.option_type ?? 'FUT'} ${d}`
    .replace(/\s+/g, ' ')
    .trim()
}

export function InstrumentsPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Instrument | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Instrument | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const [underlying, setUnderlying] = useState('NIFTY')
  const [exchange, setExchange] = useState<(typeof EXCHANGES)[number]>('NSE')
  const [instrumentType, setInstrumentType] = useState<(typeof INSTRUMENT_TYPES)[number]>('INDEX_OPTION')
  const [expiryDate, setExpiryDate] = useState('')
  const [strike, setStrike] = useState('')
  const [optionType, setOptionType] = useState<'CE' | 'PE' | 'NONE'>('CE')
  const [lotSize, setLotSize] = useState('65')
  const [tickSize, setTickSize] = useState('0.05')
  const [isActive, setIsActive] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)

  const { data: instruments = [], isLoading } = useQuery({
    queryKey: ['instruments', search, showInactive],
    queryFn: () =>
      api.listInstruments({
        search: search || undefined,
        active_only: !showInactive,
      }),
  })

  function resetForm() {
    setEditing(null)
    setUnderlying('NIFTY')
    setExchange('NSE')
    setInstrumentType('INDEX_OPTION')
    setExpiryDate('')
    setStrike('')
    setOptionType('CE')
    setLotSize('65')
    setTickSize('0.05')
    setIsActive(true)
    setFormError(null)
  }

  function openCreate() {
    resetForm()
    setDialogOpen(true)
  }

  function openEdit(inst: Instrument) {
    setEditing(inst)
    setUnderlying(inst.underlying)
    setExchange(inst.exchange as (typeof EXCHANGES)[number])
    setInstrumentType(inst.instrument_type as (typeof INSTRUMENT_TYPES)[number])
    setExpiryDate(inst.expiry_date)
    setStrike(String(inst.strike))
    setOptionType(inst.option_type ?? 'NONE')
    setLotSize(String(inst.lot_size))
    setTickSize(String(inst.tick_size))
    setIsActive(inst.is_active)
    setFormError(null)
    setDialogOpen(true)
  }

  const saveInstrument = useMutation({
    mutationFn: async () => {
      const payload: InstrumentInput & { is_active?: boolean } = {
        underlying: underlying.trim().toUpperCase(),
        exchange,
        instrument_type: instrumentType,
        expiry_date: expiryDate,
        strike: Number(strike),
        option_type: instrumentType === 'FUTURES' ? null : optionType === 'NONE' ? null : optionType,
        lot_size: Number(lotSize),
        tick_size: Number(tickSize),
        is_active: isActive,
      }
      if (editing) return api.updateInstrument(editing.id, payload)
      return api.createInstrument(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['instruments'] })
      queryClient.invalidateQueries({ queryKey: ['trades'] })
      setDialogOpen(false)
      resetForm()
      setMessage('Instrument saved')
      setTimeout(() => setMessage(null), 2000)
    },
    onError: (e) => setFormError(e.message),
  })

  const deleteInstrument = useMutation({
    mutationFn: (id: number) => api.deleteInstrument(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['instruments'] })
      queryClient.invalidateQueries({ queryKey: ['trades'] })
      setDeleteTarget(null)
      setMessage(
        res.deactivated
          ? `Deactivated instrument used by ${res.trade_count} trade(s)`
          : 'Instrument deleted'
      )
      setTimeout(() => setMessage(null), 3000)
    },
    onError: (e) => {
      setDeleteTarget(null)
      setMessage(`Error: ${e.message}`)
      setTimeout(() => setMessage(null), 4000)
    },
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (!underlying.trim()) return setFormError('Underlying is required')
    if (!expiryDate) return setFormError('Expiry date is required')
    if (!strike || !(Number(strike) > 0)) return setFormError('Strike must be greater than 0')
    if (instrumentType !== 'FUTURES' && optionType === 'NONE')
      return setFormError('Select CE or PE for option instruments')
    if (!lotSize || !(Number(lotSize) > 0)) return setFormError('Lot size must be greater than 0')
    if (!tickSize || !(Number(tickSize) > 0)) return setFormError('Tick size must be greater than 0')
    saveInstrument.mutate()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search underlying or option type"
          className="max-w-xs"
        />
        <label className="flex items-center gap-2 text-sm text-neutral-400">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="h-4 w-4"
          />
          Show archived
        </label>
        <Button className="ml-auto" onClick={openCreate}>
          + New instrument
        </Button>
      </div>

      {message && <p className="text-sm text-neutral-400">{message}</p>}

      <div className="rounded-md border border-neutral-800">
        <Table>
          <TableHeader>
            <TableRow className="border-neutral-800 hover:bg-transparent">
              <TableHead>Instrument</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Expiry</TableHead>
              <TableHead className="text-right">Strike</TableHead>
              <TableHead className="text-right">Lot</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-neutral-500">
                  Loading…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && instruments.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-neutral-500">
                  No instruments found.
                </TableCell>
              </TableRow>
            )}
            {instruments.map((inst) => (
              <TableRow key={inst.id} className="border-neutral-800">
                <TableCell className="font-medium">{instrumentLabel(inst)}</TableCell>
                <TableCell className="text-neutral-400">
                  {inst.instrument_type.replace('_', ' ')} · {inst.exchange}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {new Date(inst.expiry_date).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: '2-digit',
                  })}
                </TableCell>
                <TableCell className="text-right">{inst.strike}</TableCell>
                <TableCell className="text-right">{inst.lot_size}</TableCell>
                <TableCell>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      inst.is_active
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-neutral-700/40 text-neutral-400'
                    }`}
                  >
                    {inst.is_active ? 'Active' : 'Archived'}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openEdit(inst)}>
                      Edit
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-red-300"
                      onClick={() => setDeleteTarget(inst)}
                    >
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl bg-neutral-900 border-neutral-800 text-neutral-100">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit instrument' : 'New instrument'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Preset</Label>
                <Select
                  value={underlying in UNDERLYING_PRESETS ? underlying : ''}
                  onValueChange={(v) => {
                    const preset = UNDERLYING_PRESETS[v as UnderlyingPreset]
                    if (!preset) return
                    setUnderlying(v)
                    setExchange(preset.exchange as (typeof EXCHANGES)[number])
                    setInstrumentType(preset.instrument_type as (typeof INSTRUMENT_TYPES)[number])
                    setLotSize(preset.lot_size)
                    setTickSize(preset.tick_size)
                    if ((preset.instrument_type as string) === 'FUTURES') setOptionType('NONE')
                    else if (optionType === 'NONE') setOptionType('CE')
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Custom" /></SelectTrigger>
                  <SelectContent>
                    {Object.keys(UNDERLYING_PRESETS).map((u) => (
                      <SelectItem key={u} value={u}>{u}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Underlying</Label>
                <Input
                  value={underlying}
                  onChange={(e) => setUnderlying(e.target.value.toUpperCase())}
                />
              </div>
              <div className="space-y-1">
                <Label>Exchange</Label>
                <Select
                  value={exchange}
                  onValueChange={(v) => setExchange(v as (typeof EXCHANGES)[number])}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {EXCHANGES.map((ex) => (
                      <SelectItem key={ex} value={ex}>{ex}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Instrument type</Label>
                <Select
                  value={instrumentType}
                  onValueChange={(v) => {
                    const next = v as (typeof INSTRUMENT_TYPES)[number]
                    setInstrumentType(next)
                    if (next === 'FUTURES') setOptionType('NONE')
                    else if (optionType === 'NONE') setOptionType('CE')
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {INSTRUMENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>{t.replace('_', ' ')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Expiry</Label>
                <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Strike</Label>
                <Input type="number" step="0.05" value={strike} onChange={(e) => setStrike(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Option type</Label>
                <Select
                  value={optionType}
                  onValueChange={(v) => setOptionType(v as 'CE' | 'PE' | 'NONE')}
                  disabled={instrumentType === 'FUTURES'}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">—</SelectItem>
                    {OPTION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Lot size</Label>
                <Input type="number" min="1" value={lotSize} onChange={(e) => setLotSize(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Tick size</Label>
                <Input type="number" step="0.05" min="0.01" value={tickSize} onChange={(e) => setTickSize(e.target.value)} />
              </div>
              {editing && (
                <label className="col-span-2 flex items-center gap-2 text-sm text-neutral-300">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4"
                  />
                  Active (uncheck to archive)
                </label>
              )}
            </div>
            {formError && <p className="text-sm text-red-400">{formError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveInstrument.isPending}>
                {saveInstrument.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create instrument'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="bg-neutral-900 border-neutral-800 text-neutral-100">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete instrument?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `${instrumentLabel(deleteTarget)} will be removed if unused, or archived if it has linked trades.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-500"
              onClick={() => deleteTarget && deleteInstrument.mutate(deleteTarget.id)}
            >
              {deleteInstrument.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
