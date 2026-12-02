import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

function fmtINR(v: number | null | undefined): string {
  if (v == null) return '—'
  const sign = v < 0 ? '-' : ''
  return `${sign}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export function ReportPage() {
  const now = new Date()
  const year = now.getFullYear()
  const [weekInput, setWeekInput] = useState('')

  // compute current ISO week
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const currentWeek = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)

  const { data: r, isLoading } = useQuery({
    queryKey: ['weekly-report', year, weekInput || currentWeek],
    queryFn: () =>
      api.getWeeklyReport({
        year,
        week: weekInput ? parseInt(weekInput, 10) : currentWeek,
      }),
  })

  if (isLoading) return <p className="text-neutral-500">Loading report…</p>
  if (!r) return null

  const s = r.summary

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold text-neutral-100">Weekly Report — {r.week}</h2>
        <span className="text-sm text-neutral-500">{r.from} → {r.to}</span>
        <div className="ml-auto flex items-center gap-2">
          <Input
            type="number"
            min={1}
            max={53}
            placeholder={`week (cur: ${currentWeek})`}
            value={weekInput}
            onChange={(e) => setWeekInput(e.target.value)}
            className="w-36"
          />
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </div>

      {/* Headline */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Net P&L', value: fmtINR(s.total_net_pnl), tone: (s.total_net_pnl ?? 0) >= 0 ? 'good' : 'bad' },
          { label: 'Trades', value: String(s.trade_count), tone: 'neutral' as const },
          { label: 'Win rate', value: `${s.win_rate ?? '—'}%`, tone: 'neutral' as const },
          { label: 'Expectancy', value: s.expectancy_r != null ? `${s.expectancy_r}R` : '—', tone: (s.expectancy_r ?? 0) >= 0 ? 'good' : 'bad' },
        ].map((st) => (
          <Card key={st.label} className="border-neutral-800 bg-neutral-900">
            <CardContent className="p-4">
              <div className="text-xs text-neutral-500">{st.label}</div>
              <div
                className={`mt-1 text-xl font-semibold ${
                  st.tone === 'good' ? 'text-emerald-400' : st.tone === 'bad' ? 'text-red-400' : 'text-neutral-100'
                }`}
              >
                {st.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Adherence */}
        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">Plan adherence</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-neutral-400">Trades linked to plan</span>
              <span className="text-neutral-200">{r.adherence.trades_linked_pct ?? '—'}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-400">Days planned / traded</span>
              <span className="text-neutral-200">{r.adherence.days_planned} / {r.adherence.days_traded}</span>
            </div>
            {r.adherence.unplanned_trade_days.length > 0 && (
              <div className="pt-2">
                <div className="text-xs text-neutral-500">Traded without a plan:</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.adherence.unplanned_trade_days.map((d) => (
                    <span key={d} className="rounded bg-amber-950/50 px-2 py-0.5 text-xs text-amber-300">{d}</span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Top insights */}
        <Card className="border-neutral-800 bg-neutral-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-neutral-300">Top insights</CardTitle>
          </CardHeader>
          <CardContent>
            {r.insights.length === 0 ? (
              <p className="text-sm text-neutral-500">No insights this week — keep logging.</p>
            ) : (
              <ul className="space-y-2">
                {r.insights.map((i) => (
                  <li key={i.id} className="text-sm">
                    <span
                      className={`mr-2 inline-block rounded px-1.5 py-0.5 text-xs font-semibold uppercase ${
                        i.severity === 'critical'
                          ? 'bg-red-950 text-red-400'
                          : i.severity === 'warning'
                            ? 'bg-amber-950 text-amber-400'
                            : 'bg-blue-950 text-blue-400'
                      }`}
                    >
                      {i.severity}
                    </span>
                    <span className="text-neutral-200">{i.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detail strip */}
      <Card className="border-neutral-800 bg-neutral-900">
        <CardContent className="grid grid-cols-2 gap-3 p-4 text-sm md:grid-cols-4">
          <div><span className="text-neutral-500">Gross P&L</span><div className="text-neutral-200">{fmtINR(s.total_gross_pnl)}</div></div>
          <div><span className="text-neutral-500">Charges</span><div className="text-neutral-200">{fmtINR(s.total_charges)}</div></div>
          <div><span className="text-neutral-500">Profit factor</span><div className="text-neutral-200">{s.profit_factor ?? '—'}</div></div>
          <div><span className="text-neutral-500">Max drawdown</span><div className="text-neutral-200">{fmtINR(s.max_drawdown)}</div></div>
          <div><span className="text-neutral-500">Expectancy (R)</span><div className="text-neutral-200">{s.expectancy_r ?? '—'}</div></div>
          <div><span className="text-neutral-500">Avg hold</span><div className="text-neutral-200">{s.avg_hold_minutes != null ? `${s.avg_hold_minutes}m` : '—'}</div></div>
          <div><span className="text-neutral-500">Theta drag (est.)</span><div className="text-neutral-200">{fmtINR(s.theta_drag_estimate)}</div></div>
          <div><span className="text-neutral-500">Journal coverage</span><div className="text-neutral-200">{s.journal?.coverage_pct ?? '—'}%</div></div>
        </CardContent>
      </Card>
    </div>
  )
}
