import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type AnalyticsSummary, type Insight } from '@/lib/api'
import { EquityPanel } from '@/components/EquityPanel'
import { PositionSizingPanel } from '@/components/PositionSizingPanel'

function fmtINR(v: number | null | undefined): string {
  if (v == null) return '—'
  const sign = v < 0 ? '-' : ''
  return `${sign}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'neutral' }) {
  const color =
    tone === 'good' ? 'text-emerald-400' : tone === 'bad' ? 'text-red-400' : 'text-neutral-100'
  return (
    <Card className="border-neutral-800 bg-neutral-900">
      <CardContent className="p-4">
        <p className="text-xs text-neutral-500">{label}</p>
        <p className={`mt-1 text-xl font-semibold ${color}`}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-neutral-500">{hint}</p>}
      </CardContent>
    </Card>
  )
}

const BUCKET_LABELS: Record<string, string> = {
  open_915_1030: '09:15 – 10:30',
  mid_1030_1330: '10:30 – 13:30',
  close_1330_1530: '13:30 – 15:30',
}

export function InsightsPage() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const { data: s, isLoading } = useQuery({
    queryKey: ['analytics-summary', dateFrom, dateTo],
    queryFn: () => api.getSummary({ from: dateFrom || undefined, to: dateTo || undefined }),
  })
  const { data: insightsData } = useQuery({
    queryKey: ['insights', dateFrom, dateTo],
    queryFn: () => api.getInsights({ from: dateFrom || undefined, to: dateTo || undefined }),
  })

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="border-neutral-800 bg-neutral-900">
              <CardContent className="p-4">
                <Skeleton className="h-3 w-20 mb-2" />
                <Skeleton className="h-6 w-24" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="border-neutral-800 bg-neutral-900">
          <CardContent className="p-4">
            <Skeleton className="h-4 w-full" />
          </CardContent>
        </Card>
      </div>
    )
  }
  if (!s || s.trade_count === 0) {
    return (
      <div className="rounded-md border border-dashed border-neutral-800 p-12 text-center">
        <div className="space-y-4">
          <div className="text-4xl">📈</div>
          <p className="text-neutral-400">{s?.note ?? 'No closed trades in range — log some trades first.'}</p>
          <Button onClick={() => window.location.href = '/'} className="mt-2">
            Go to Trades
          </Button>
        </div>
      </div>
    )
  }

  const summary = s as AnalyticsSummary

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-40" />
          <span className="text-neutral-500">to</span>
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-40" />
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="sm" onClick={() => { setDateFrom(new Date().toISOString().slice(0, 10)); setDateTo(new Date().toISOString().slice(0, 10)); }}>
            Today
          </Button>
          <Button variant="outline" size="sm" onClick={() => {
            const now = new Date()
            const start = new Date(now)
            start.setDate(now.getDate() - now.getDay())
            setDateFrom(start.toISOString().slice(0, 10))
            setDateTo(now.toISOString().slice(0, 10))
          }}>
            This Week
          </Button>
          <Button variant="outline" size="sm" onClick={() => {
            const now = new Date()
            const start = new Date(now.getFullYear(), now.getMonth(), 1)
            setDateFrom(start.toISOString().slice(0, 10))
            setDateTo(now.toISOString().slice(0, 10))
          }}>
            This Month
          </Button>
        </div>
        {(dateFrom || dateTo) && (
          <button className="text-sm text-blue-400 hover:underline" onClick={() => { setDateFrom(''); setDateTo('') }}>
            Clear
          </button>
        )}
      </div>

      <EquityPanel />

      <PositionSizingPanel />

      {/* Rule-based insights */}
      {(insightsData?.insights.length ?? 0) > 0 && (
        <div className="space-y-2">
          {insightsData!.insights.map((i: Insight) => (
            <details key={i.id} className="group">
              <summary
                className={`cursor-pointer list-none rounded-md border p-3 transition-colors ${
                  i.severity === 'critical'
                    ? 'border-red-900 bg-red-950/40 hover:bg-red-950/60'
                    : i.severity === 'warning'
                      ? 'border-amber-900 bg-amber-950/30 hover:bg-amber-950/50'
                      : 'border-blue-900 bg-blue-950/30 hover:bg-blue-950/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold uppercase tracking-wide ${
                      i.severity === 'critical'
                        ? 'text-red-400'
                        : i.severity === 'warning'
                          ? 'text-amber-400'
                          : 'text-blue-400'
                    }`}
                  >
                    {i.severity}
                  </span>
                  <span className="text-sm font-medium text-neutral-100">{i.title}</span>
                  <span className="ml-auto text-xs text-neutral-500">
                    {i.category} · <span className="group-open:hidden">show evidence</span>
                    <span className="hidden group-open:inline">hide evidence</span>
                  </span>
                </div>
                <p className="mt-1 text-sm text-neutral-400">{i.detail}</p>
              </summary>
              <pre className="mt-1 overflow-x-auto rounded-md border border-neutral-800 bg-neutral-950 p-3 text-xs text-neutral-400">
                {JSON.stringify(i.evidence, null, 2)}
              </pre>
            </details>
          ))}
        </div>
      )}

      {/* Headline */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Net P&L"
          value={fmtINR(summary.total_net_pnl)}
          hint={`${summary.trade_count} closed trades${summary.open_trades ? ` · ${summary.open_trades} open` : ''}`}
          tone={(summary.total_net_pnl ?? 0) >= 0 ? 'good' : 'bad'}
        />
        <Stat label="Win rate" value={`${summary.win_rate ?? '—'}%`} hint={`avg win ${fmtINR(summary.avg_win)} · avg loss ${fmtINR(summary.avg_loss)}`} />
        <Stat label="Profit factor" value={summary.profit_factor != null ? String(summary.profit_factor) : '—'} hint={`payoff ${summary.payoff_ratio ?? '—'}`} />
        <Stat label="Max drawdown" value={fmtINR(summary.max_drawdown)} hint={`worst streak ${summary.max_loss_streak} losses`} tone="bad" />
      </div>

      {/* R-multiples */}
      <Card className="border-neutral-800 bg-neutral-900">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-neutral-300">Risk-adjusted performance (R)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Expectancy" value={summary.expectancy_r != null ? `${summary.expectancy_r > 0 ? '+' : ''}${summary.expectancy_r}R` : '—'} hint={`${summary.r_trade_count ?? 0} trades with planned SL`} tone={(summary.expectancy_r ?? 0) >= 0 ? 'good' : 'bad'} />
            <Stat label="R win rate" value={`${summary.r_win_rate ?? '—'}%`} />
            <Stat label="Avg planned R:R" value={summary.avg_planned_rr != null ? `${summary.avg_planned_rr}:1` : '—'} />
            <Stat label="Avg realized R" value={summary.avg_realized_r != null ? `${summary.avg_realized_r > 0 ? '+' : ''}${summary.avg_realized_r}R` : '—'} />
          </div>
        </CardContent>
      </Card>

      {/* Time & exits */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">Performance by entry time</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {Object.entries(summary.time_buckets ?? {}).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-sm">
                <span className="text-neutral-400">{BUCKET_LABELS[k] ?? k}</span>
                <span className={v.net_pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {fmtINR(v.net_pnl)} · {v.win_rate ?? '—'}% · {v.trades} trades
                </span>
              </div>
            ))}
            <div className="pt-2 text-xs text-neutral-500">
              Avg hold {summary.avg_hold_minutes ?? '—'} min · {summary.trades_over_max_hold ?? 0} over max hold · {summary.time_stop_exits ?? 0} time-stop exits
            </div>
          </CardContent>
        </Card>

        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">Exit reasons &amp; charges</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {Object.entries(summary.exit_reasons ?? {}).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-sm">
                <span className="text-neutral-400">{k.replace('_', ' ')}</span>
                <span className="text-neutral-200">{v}</span>
              </div>
            ))}
            <div className="pt-2 text-xs text-neutral-500">
              Total charges {fmtINR(summary.total_charges)}
              {summary.charges_pct_of_gross_profit != null &&
                ` (${summary.charges_pct_of_gross_profit}% of gross profit)`}
              {summary.avg_entry_premium != null &&
                ` · avg premium paid ₹${summary.avg_entry_premium}`}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Option-buyer breakdowns */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">By contract</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {Object.keys(summary.by_instrument ?? {}).length === 0 && (
              <p className="text-sm text-neutral-500">No data</p>
            )}
            {Object.entries(summary.by_instrument ?? {}).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-sm">
                <span className="text-neutral-400">{k}</span>
                <span className={v.net_pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  {fmtINR(v.net_pnl)} · {v.win_rate ?? '—'}% · {v.trades}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">Journal &amp; emotions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {summary.journal && summary.journal.journaled_trades > 0 ? (
              <>
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Coverage</span>
                  <span className="text-neutral-200">{summary.journal.coverage_pct}% ({summary.journal.journaled_trades} trades)</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Emotion on wins / losses</span>
                  <span className="text-neutral-200">
                    {summary.journal.avg_emotion_wins ?? '—'} / {summary.journal.avg_emotion_losses ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Confidence on wins / losses</span>
                  <span className="text-neutral-200">
                    {summary.journal.avg_confidence_wins ?? '—'} / {summary.journal.avg_confidence_losses ?? '—'}
                  </span>
                </div>
                <div className="pt-2 text-xs text-neutral-500">
                  {summary.journal.lessons_count} lesson{summary.journal.lessons_count === 1 ? '' : 's'} recorded
                </div>
              </>
            ) : (
              <p className="text-sm text-neutral-500">
                No journal entries yet — use the 📝 button on any trade to log emotion, confidence and lessons.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">Expiry day vs regular</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(['expiry_day', 'non_expiry'] as const).map((k) => {
              const v = summary.expiry_split?.[k]
              if (!v || v.trades === 0) return null
              return (
                <div key={k} className="flex items-center justify-between text-sm">
                  <span className="text-neutral-400">
                    {k === 'expiry_day' ? 'Expiry day' : 'Non-expiry'}
                  </span>
                  <span className={v.net_pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {fmtINR(v.net_pnl)} · {v.win_rate ?? '—'}% · {v.trades} trades
                  </span>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
