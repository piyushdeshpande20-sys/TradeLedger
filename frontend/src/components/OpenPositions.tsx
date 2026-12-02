import { useEffect, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Trade } from '@/lib/api'

const LTP_KEY = (id: number) => `tradeledger:ltp:${id}`
const MFE_KEY = (id: number) => `tradeledger:mfe:${id}`

function contractLabel(t: Trade): string {
  return t.instrument
    ? `${t.instrument.underlying} ${t.instrument.strike} ${t.instrument.option_type}`
    : `#${t.instrument_id}`
}

function fmtINR(v: number): string {
  const sign = v < 0 ? '-' : ''
  return `${sign}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function fmtPts(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}`
}

interface Props {
  trades: Trade[]
  onExit: (trade: Trade) => void
}

export function OpenPositions({ trades, onExit }: Props) {
  const openTrades = trades.filter((t) => t.is_open)
  const [ltps, setLtps] = useState<Record<number, string>>({})
  const [mfes, setMfes] = useState<Record<number, number>>({})
  const [now, setNow] = useState(() => new Date())

  // Restore persisted LTPs once trades are known
  useEffect(() => {
    const restored: Record<number, string> = {}
    const restoredMfe: Record<number, number> = {}
    openTrades.forEach((t) => {
      const v = localStorage.getItem(LTP_KEY(t.id))
      if (v != null) restored[t.id] = v
      const m = localStorage.getItem(MFE_KEY(t.id))
      if (m != null) restoredMfe[t.id] = Number(m)
    })
    setLtps((prev) => ({ ...restored, ...prev }))
    setMfes((prev) => ({ ...restoredMfe, ...prev }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTrades.map((t) => t.id).join(',')])

  // Tick once per second for countdowns
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  if (openTrades.length === 0) return null

  const setLtp = (id: number, v: string, trade?: Trade) => {
    setLtps((prev) => ({ ...prev, [id]: v }))
    if (v === '') {
      localStorage.removeItem(LTP_KEY(id))
    } else {
      localStorage.setItem(LTP_KEY(id), v)
      // Track max favorable excursion (best LTP seen this session)
      const price = Number(v)
      if (trade && price > 0 && trade.planned_sl_price != null) {
        const isBuy = trade.entry_side === 'BUY'
        const cur = mfes[id]
        const better = cur == null || (isBuy ? price > cur : price < cur)
        if (better) {
          setMfes((prev) => ({ ...prev, [id]: price }))
          localStorage.setItem(MFE_KEY(id), String(price))
        }
      }
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
        Open positions · {openTrades.length}
      </p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {openTrades.map((t) => {
          const lot = t.instrument?.lot_size || 1
          const ltp = Number(ltps[t.id]) || 0
          const isBuy = t.entry_side === 'BUY'
          const dir = isBuy ? 1 : -1
          const unrealized = ltp ? (ltp - t.entry_price) * t.qty * lot * dir : null
          const toSl = ltp && t.planned_sl_price != null ? (ltp - t.planned_sl_price) * dir : null
          const toTarget =
            ltp && t.planned_target_price != null ? (t.planned_target_price - ltp) * dir : null

          // R-multiple math (shared by progress bar + trail suggestions)
          const riskPts =
            t.planned_sl_price != null ? Math.abs(t.entry_price - t.planned_sl_price) : 0
          const curR = ltp > 0 && riskPts > 0 ? ((ltp - t.entry_price) * dir) / riskPts : null
          const mfe = mfes[t.id]
          const mfeR =
            mfe != null && riskPts > 0 ? ((mfe - t.entry_price) * dir) / riskPts : null
          const targetR =
            riskPts > 0 && t.planned_target_price != null
              ? ((t.planned_target_price - t.entry_price) * dir) / riskPts
              : t.planned_rr ?? 2
          const slR =
            t.planned_sl_price != null && riskPts > 0
              ? ((t.planned_sl_price - t.entry_price) * dir) / riskPts
              : null

          // Live trailing-SL guide (ephemeral — never persisted):
          // Phase 1 (pre-target): each full 1R of travel unlocks a stop 1R
          //   behind the last completed R-level — curR [1,2)->entry, [2,3)->+1R …
          // Phase 2 (post-target): once LTP reaches planned target, trail
          //   ratchets in 4-tick steps, each step = LTP advance − 1R buffer.
          //   excess 0-3 -> SL at target−1R; 4-7 -> +4pts; 8-11 -> +8pts …
          const POST_TARGET_STEP = 4
          const targetHit =
            t.planned_target_price != null && ltp > 0 &&
            (isBuy ? ltp >= t.planned_target_price : ltp <= t.planned_target_price)
          const trailSL =
            riskPts > 0 && curR != null
              ? targetHit
                ? {
                    price:
                      t.planned_target_price! +
                      dir *
                        (Math.floor(((ltp - t.planned_target_price!) * dir) / POST_TARGET_STEP) *
                          POST_TARGET_STEP -
                          riskPts),
                    lockedR: null as number | null,
                    postTarget: true,
                  }
                : curR >= 1
                  ? {
                      price: t.entry_price + dir * (Math.floor(curR) - 1) * riskPts,
                      lockedR: Math.floor(curR) - 1,
                      postTarget: false,
                    }
                  : null
              : null
          // Only suggest if it improves on the planned stop
          const showTrail =
            trailSL != null &&
            slR != null &&
            (trailSL.price - t.entry_price) * dir / riskPts > slR + 0.05

          // Time remaining until max_hold_minutes elapses
          let remainingMs: number | null = null
          if (t.entry_time) {
            const [h, m, s] = t.entry_time.split(':').map(Number)
            const entry = new Date(`${t.trade_date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s ?? 0).padStart(2, '0')}`)
            const deadline = entry.getTime() + t.max_hold_minutes * 60_000
            remainingMs = deadline - now.getTime()
          }
          const breached = remainingMs != null && remainingMs <= 0
          const urgent = remainingMs != null && remainingMs > 0 && remainingMs <= 5 * 60_000
          const mm = remainingMs != null ? Math.max(0, Math.floor(Math.abs(remainingMs) / 60000)) : null
          const ss = remainingMs != null ? Math.floor((Math.abs(remainingMs) % 60000) / 1000) : null

          return (
            <Card key={t.id} className="border-neutral-800 bg-neutral-900">
              <CardContent className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-neutral-100">
                      {contractLabel(t)}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {t.entry_side} {t.qty} lot{t.qty !== 1 ? 's' : ''} · {t.entry_time ?? '—'} @ ₹{t.entry_price}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 px-2 text-xs text-neutral-400 hover:text-neutral-200"
                    onClick={() => onExit(t)}
                  >
                    Exit
                  </Button>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-7 px-0 text-neutral-400"
                    onClick={() => {
                      const cur = Number(ltps[t.id]) || t.entry_price
                      setLtp(t.id, String(Number((cur - 1).toFixed(2))), t)
                    }}
                    title="LTP −1"
                  >
                    −
                  </Button>
                  <Input
                    type="number"
                    step="0.05"
                    placeholder="LTP"
                    value={ltps[t.id] ?? ''}
                    onChange={(e) => setLtp(t.id, e.target.value, t)}
                    className="h-8 w-24 text-sm"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-7 px-0 text-neutral-400"
                    onClick={() => {
                      const cur = Number(ltps[t.id]) || t.entry_price
                      setLtp(t.id, String(Number((cur + 1).toFixed(2))), t)
                    }}
                    title="LTP +1"
                  >
                    +
                  </Button>
                  {remainingMs != null && (
                    <span
                      className={`ml-auto font-mono text-xs ${
                        breached ? 'text-red-400' : urgent ? 'text-amber-400' : 'text-neutral-400'
                      }`}
                      title="Time until max hold elapses"
                    >
                      {breached ? 'over ' : ''}
                      {mm}:{String(ss).padStart(2, '0')}
                    </span>
                  )}
                </div>

                {curR != null && riskPts > 0 && (() => {
                  // progress bar spans -1R (SL) to +targetR
                  const span = targetR + 1
                  const pos = Math.min(1, Math.max(0, (curR + 1) / span))
                  const mfePos = mfeR != null ? Math.min(1, Math.max(0, (mfeR + 1) / span)) : null
                  return (
                    <div className="space-y-1">
                      <div className="relative h-1.5 rounded-full bg-neutral-800">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-red-500/60 via-neutral-600 to-emerald-500/60"
                          style={{ width: `${pos * 100}%` }}
                        />
                        {mfePos != null && mfePos > pos && (
                          <div
                            className="absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 bg-amber-400"
                            style={{ left: `${mfePos * 100}%` }}
                            title={`MFE ${mfeR!.toFixed(2)}R`}
                          />
                        )}
                      </div>
                      <div className="flex justify-between text-[10px] text-neutral-500">
                        <span>-1R SL</span>
                        <span className={curR >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                          {curR >= 0 ? '+' : ''}{curR.toFixed(2)}R
                          {mfeR != null && mfeR > curR && (
                            <span className="text-amber-400"> · MFE +{mfeR.toFixed(2)}R</span>
                          )}
                        </span>
                        <span>+{targetR.toFixed(1)}R tgt</span>
                      </div>
                    </div>
                  )
                })()}

                {showTrail && trailSL && (
                  <div className="flex items-center gap-2 rounded-md border border-amber-900/50 bg-amber-950/20 px-2 py-1.5">
                    <span className="text-[10px] uppercase tracking-wide text-amber-400">
                      Trail SL
                    </span>
                    <span className="text-xs font-medium text-amber-300">
                      ₹{trailSL.price.toFixed(2)}
                    </span>
                    <span className="text-[10px] text-neutral-500">
                      {trailSL.postTarget
                        ? `post-target · ${POST_TARGET_STEP}-tick trail`
                        : trailSL.lockedR != null && trailSL.lockedR > 0
                          ? `+${trailSL.lockedR}R locked`
                          : 'breakeven'}
                    </span>
                  </div>
                )}

                {ltp > 0 && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-[10px] uppercase text-neutral-500">uP&L</p>
                      <p className={`text-sm font-semibold ${unrealized! >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {fmtINR(unrealized!)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-neutral-500">to SL</p>
                      <p className={`text-sm ${toSl! <= 0 ? 'text-red-400' : 'text-neutral-300'}`}>
                        {fmtPts(toSl!)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-neutral-500">to tgt</p>
                      <p className="text-sm text-neutral-300">{toTarget != null ? fmtPts(toTarget) : '—'}</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
