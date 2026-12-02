import { useState, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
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
import { api, type Trade } from '@/lib/api'

const EXIT_REASONS = ['target', 'stop_loss', 'time_stop', 'manual', 'expiry'] as const

interface Props {
  trade: Trade | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function PartialExitDialog({ trade, open, onOpenChange }: Props) {
  const queryClient = useQueryClient()
  const [exitTime, setExitTime] = useState('')
  const [exitPrice, setExitPrice] = useState('')
  const [intendedPrice, setIntendedPrice] = useState('')
  const [qty, setQty] = useState('1')
  const [exitReason, setExitReason] = useState<string>('target')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Calculate estimated P&L for the qty being exited
  const exitQtyNum = Number(qty) || 0
  const exitPriceNum = Number(exitPrice) || 0
  const estimatedPnl = trade && exitPriceNum && exitQtyNum
    ? (exitPriceNum - trade.entry_price) * exitQtyNum * (trade.instrument?.lot_size || 1)
    : null

  // Pre-fill exit time with current time and reset qty when dialog opens
  useEffect(() => {
    if (open && trade) {
      const now = new Date()
      const timeStr = now.toTimeString().slice(0, 5)
      setExitTime(timeStr)
      setQty('1')
      setExitPrice('')
      setIntendedPrice('')
      setNotes('')
      setError(null)
    }
  }, [open, trade])

  const mutation = useMutation({
    mutationFn: async () => {
      if (!trade) throw new Error('No trade selected')
      const exitQty = Number(qty) || 1
      const isFullExit = exitQty === trade.qty

      if (isFullExit) {
        // Full exit: update original trade
        return api.updateTrade(trade.id, {
          exit_time: exitTime,
          exit_price: Number(exitPrice),
          intended_exit_price: intendedPrice ? Number(intendedPrice) : null,
          exit_reason: exitReason,
        })
      } else {
        // Partial exit: server atomically reduces qty and creates the exit leg
        return api.partialExit(trade.id, {
          exit_qty: exitQty,
          exit_time: exitTime,
          exit_price: Number(exitPrice),
          intended_exit_price: intendedPrice ? Number(intendedPrice) : null,
          exit_reason: exitReason,
          notes: notes || null,
        })
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trades'] })
      onOpenChange(false)
      setExitTime('')
      setExitPrice('')
      setIntendedPrice('')
      setQty('1')
      setNotes('')
      setError(null)
    },
    onError: (e) => setError(e.message),
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!exitTime || !exitPrice) return setError('Exit time and price required')
    if (trade && exitQtyNum > trade.qty) return setError('Qty exceeds position size')
    mutation.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-neutral-900 border-neutral-800 text-neutral-100">
        <DialogHeader>
          <DialogTitle>Partial exit</DialogTitle>
        </DialogHeader>
        {trade && (
          <p className="text-xs text-neutral-500 -mt-2">
            {trade.instrument
              ? `${trade.instrument.underlying} ${trade.instrument.strike} ${trade.instrument.option_type}`
              : `Instrument #${trade.instrument_id}`}
            {' · '}entered {trade.entry_time ?? '—'} @ ₹{trade.entry_price}
            {' · '}original position: {trade.qty} lot{trade.qty !== 1 ? 's' : ''}
            {trade.trade_group_id != null && ` · group #${trade.trade_group_id}`}
          </p>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="pe-xt">Exit time</Label>
              <Input id="pe-xt" type="time" value={exitTime} onChange={(e) => setExitTime(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pe-xp">Exit price (₹)</Label>
              <Input id="pe-xp" type="number" step="0.05" value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pe-ip">Intended price <span className="text-neutral-500">(opt)</span></Label>
              <Input id="pe-ip" type="number" step="0.05" value={intendedPrice} onChange={(e) => setIntendedPrice(e.target.value)} placeholder="for slippage" />
            </div>
            <div className="space-y-1">
              <Label>Qty (lots)</Label>
              <div className="flex gap-2">
                <Input type="number" min="1" max="100" value={qty} onChange={(e) => setQty(e.target.value)} className="flex-1" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setQty(String(trade?.qty ?? 1))}
                  disabled={!trade}
                >
                  All
                </Button>
                {trade && trade.qty > 1 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setQty(String(Math.ceil(trade.qty * 0.25)))}
                    >
                      25%
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setQty(String(Math.ceil(trade.qty * 0.5)))}
                    >
                      50%
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setQty(String(Math.ceil(trade.qty * 0.75)))}
                    >
                      75%
                    </Button>
                  </>
                )}
              </div>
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
          </div>
          {estimatedPnl != null && (
            <div className={`text-sm font-medium ${estimatedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              Est. P&L: ₹{estimatedPnl.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="pe-notes">Notes</Label>
            <Input id="pe-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. booked half at target" />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end">
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Log partial exit'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
