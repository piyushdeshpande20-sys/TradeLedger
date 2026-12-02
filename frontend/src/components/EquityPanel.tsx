import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function inr(n: number | null | undefined): string {
  if (n == null) return '—'
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function EquityChart({ points }: { points: { date: string; equity: number }[] }) {
  if (points.length < 2) return null
  const w = 600
  const h = 160
  const pad = 8
  const vals = points.map((p) => p.equity)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = max - min || 1
  const x = (i: number) => pad + (i / (points.length - 1)) * (w - pad * 2)
  const y = (v: number) => h - pad - ((v - min) / span) * (h - pad * 2)
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.equity).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Equity curve">
      <path d={path} fill="none" stroke="#34d399" strokeWidth="2" />
      <circle cx={x(points.length - 1)} cy={y(last.equity)} r="3" fill="#34d399" />
    </svg>
  )
}

export function EquityPanel() {
  const queryClient = useQueryClient()
  const [capital, setCapital] = useState('')
  const [asOf, setAsOf] = useState('')
  const [adjDate, setAdjDate] = useState('')
  const [adjAmount, setAdjAmount] = useState('')
  const [adjNote, setAdjNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data: account } = useQuery({ queryKey: ['account'], queryFn: api.getAccount })
  const { data: curve } = useQuery({ queryKey: ['equity-curve'], queryFn: () => api.getEquityCurve() })
  const { data: adjustments } = useQuery({ queryKey: ['adjustments'], queryFn: api.listAdjustments })

  const saveAccount = useMutation({
    mutationFn: api.upsertAccount,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['account'] })
      queryClient.invalidateQueries({ queryKey: ['equity-curve'] })
      setError(null)
    },
    onError: (e) => setError(e.message),
  })

  const addAdjustment = useMutation({
    mutationFn: api.createAdjustment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adjustments'] })
      queryClient.invalidateQueries({ queryKey: ['equity-curve'] })
      setAdjDate('')
      setAdjAmount('')
      setAdjNote('')
      setError(null)
    },
    onError: (e) => setError(e.message),
  })

  const deleteAdjustment = useMutation({
    mutationFn: api.deleteAdjustment,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['adjustments'] })
      queryClient.invalidateQueries({ queryKey: ['equity-curve'] })
    },
  })

  return (
    <Card className="border-neutral-800 bg-neutral-900">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm text-neutral-300">Account & Equity</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div>
            <p className="text-xs text-neutral-500">Starting capital</p>
            <p className="text-lg font-semibold">{inr(curve?.starting_capital)}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Current equity</p>
            <p className="text-lg font-semibold">{inr(curve?.current_equity)}</p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">Total P&L</p>
            <p className={`text-lg font-semibold ${(curve?.total_pnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {curve?.total_pnl != null ? `${curve.total_pnl >= 0 ? '+' : ''}${inr(curve.total_pnl)}` : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-neutral-500">ROI / Max DD</p>
            <p className="text-lg font-semibold">
              {curve?.roi_pct != null ? `${curve.roi_pct}%` : '—'}
              <span className="text-xs text-neutral-500"> / {curve?.max_drawdown_pct != null ? `${curve.max_drawdown_pct}%` : '—'}</span>
            </p>
          </div>
        </div>

        {(curve?.points.length ?? 0) > 1 && <EquityChart points={curve!.points} />}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 items-end">
          <div className="space-y-1">
            <Label className="text-xs">Capital (₹)</Label>
            <Input type="number" value={capital} onChange={(e) => setCapital(e.target.value)} placeholder={account ? String(account.capital) : 'e.g. 200000'} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">As of</Label>
            <Input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </div>
          <div className="col-span-2">
            <Button
              size="sm"
              disabled={!capital || !asOf || saveAccount.isPending}
              onClick={() => saveAccount.mutate({ capital: Number(capital), as_of_date: asOf })}
            >
              Save capital
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 items-end">
          <div className="space-y-1">
            <Label className="text-xs">Adjustment date</Label>
            <Input type="date" value={adjDate} onChange={(e) => setAdjDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Amount (₹, + deposit / − withdrawal)</Label>
            <Input type="number" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} placeholder="e.g. 50000 or -20000" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Note</Label>
            <Input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <Button
              size="sm"
              variant="outline"
              disabled={!adjDate || !adjAmount || addAdjustment.isPending}
              onClick={() => addAdjustment.mutate({ adj_date: adjDate, amount: Number(adjAmount), note: adjNote || null })}
            >
              Add adjustment
            </Button>
          </div>
        </div>

        {(adjustments?.length ?? 0) > 0 && (
          <div className="space-y-1">
            {adjustments!.map((a) => (
              <div key={a.id} className="flex items-center justify-between text-xs text-neutral-400">
                <span>{a.adj_date} · {a.note ?? 'adjustment'} · <span className={a.amount >= 0 ? 'text-emerald-400' : 'text-red-400'}>{a.amount >= 0 ? '+' : ''}{inr(a.amount)}</span></span>
                <button className="text-neutral-600 hover:text-red-400" onClick={() => deleteAdjustment.mutate(a.id)}>✕</button>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-xs text-red-400">{error}</p>}
      </CardContent>
    </Card>
  )
}
