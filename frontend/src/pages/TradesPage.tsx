import { useState, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { TradeForm } from '@/components/TradeForm'
import { PartialExitDialog } from '@/components/PartialExitDialog'
import { OpenPositions } from '@/components/OpenPositions'
import { JournalDialog } from '@/components/JournalDialog'
import { api, type Trade } from '@/lib/api'

function fmtINR(v: number | null | undefined): string {
  if (v == null) return '—'
  const sign = v < 0 ? '-' : ''
  return `${sign}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function pnlClass(v: number | null | undefined): string {
  if (v == null) return 'text-neutral-500'
  return v >= 0 ? 'text-emerald-400' : 'text-red-400'
}

function holdMinutes(t: Trade): number | null {
  if (!t.entry_time || !t.exit_time) return null
  const [eh, em] = t.entry_time.split(':').map(Number)
  const [xh, xm] = t.exit_time.split(':').map(Number)
  return xh * 60 + xm - (eh * 60 + em)
}

// Positive = favorable fill vs intended (exit_side SELL: higher is better)
function slipPoints(t: Trade): number | null {
  if (t.intended_exit_price == null || t.exit_price == null) return null
  const dir = t.exit_side === 'SELL' ? 1 : -1
  return (t.exit_price - t.intended_exit_price) * dir
}

// Premium capital deployed (BUY). For SELL this is premium collected,
// not margin — margin-based ROI is a future refinement.
function invested(t: Trade): number | null {
  const lot = t.instrument?.lot_size
  if (lot == null) return null
  return t.entry_price * t.qty * lot
}

function roiPct(t: Trade): number | null {
  const inv = invested(t)
  if (inv == null || inv <= 0 || t.net_pnl == null) return null
  return (t.net_pnl / inv) * 100
}

const CHARGE_LABELS: [string, string][] = [
  ['brokerage', 'Brokerage'],
  ['stt', 'STT'],
  ['exchange_txn', 'Exchange txn'],
  ['sebi', 'SEBI'],
  ['gst', 'GST'],
  ['stamp_duty', 'Stamp duty'],
]

export function TradesPage() {
  const queryClient = useQueryClient()
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [instrumentFilter, setInstrumentFilter] = useState('')
  const [groupFilter, setGroupFilter] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [partialTrade, setPartialTrade] = useState<Trade | null>(null)
  const [journalTrade, setJournalTrade] = useState<Trade | null>(null)
  const [deleteTradeId, setDeleteTradeId] = useState<number | null>(null)
  const [sortColumn, setSortColumn] = useState<keyof Trade | 'net_pnl' | 'gross_pnl'>('trade_date')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc')

  const { data, isLoading } = useQuery({
    queryKey: ['trades', dateFrom, dateTo],
    queryFn: () =>
      api.listTrades({
        from: dateFrom || undefined,
        to: dateTo || undefined,
      }),
  })

  const deleteTrade = useMutation({
    mutationFn: api.deleteTrade,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trades'] }),
  })

  const trades = data?.items ?? []

  // Extract unique underlyings for filter
  const underlyings = Array.from(
    new Set(trades.map((t) => t.instrument?.underlying).filter((u): u is string => Boolean(u)))
  ).sort()

  const filteredTrades = trades.filter(t => {
    if (instrumentFilter && t.instrument?.underlying !== instrumentFilter) return false
    if (groupFilter != null && t.trade_group_id !== groupFilter) return false
    return true
  })

  // Sort filtered trades
  const sortedTrades = [...filteredTrades].sort((a, b) => {
    const aVal = sortColumn === 'net_pnl' ? a.net_pnl : sortColumn === 'gross_pnl' ? a.gross_pnl : a[sortColumn]
    const bVal = sortColumn === 'net_pnl' ? b.net_pnl : sortColumn === 'gross_pnl' ? b.gross_pnl : b[sortColumn]
    if (aVal == null && bVal == null) return 0
    if (aVal == null) return 1
    if (bVal == null) return -1
    const comparison = aVal < bVal ? -1 : aVal > bVal ? 1 : 0
    return sortDirection === 'asc' ? comparison : -comparison
  })

  const handleSort = (column: keyof Trade | 'net_pnl' | 'gross_pnl') => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortColumn(column)
      setSortDirection('desc')
    }
  }

  // Partial-exit group rollups: net P&L and remaining open qty per group
  const groupMap = new Map<number, { legs: number; net: number; openQty: number; closedQty: number }>()
  trades.forEach((t) => {
    if (t.trade_group_id == null) return
    const g = groupMap.get(t.trade_group_id) ?? { legs: 0, net: 0, openQty: 0, closedQty: 0 }
    g.legs += 1
    g.net += t.net_pnl ?? 0
    if (t.is_open) g.openQty += t.qty
    else g.closedQty += t.qty
    groupMap.set(t.trade_group_id, g)
  })
  const exitGroups = [...groupMap.entries()].filter(([, g]) => g.legs > 1)

  const setDateRange = (from: string, to: string) => {
    setDateFrom(from)
    setDateTo(to)
  }

  const exportToCSV = () => {
    if (!sortedTrades.length) return
    const headers = ['Date', 'Contract', 'Entry Time', 'Entry Price', 'Exit Time', 'Exit Price', 'Exit Reason', 'Qty', 'Gross P&L', 'Charges', 'Net P&L', 'R Multiple', 'Plan ID']
    const rows = sortedTrades.map(t => [
      t.trade_date,
      t.instrument ? `${t.instrument.underlying} ${t.instrument.strike} ${t.instrument.option_type}` : `#${t.instrument_id}`,
      t.entry_time || '',
      t.entry_price,
      t.exit_time || '',
      t.exit_price || '',
      t.exit_reason || '',
      t.qty,
      t.gross_pnl || '',
      t.charges?.total || '',
      t.net_pnl || '',
      t.r_multiple || '',
      t.plan_id || ''
    ])
    const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `trades_${dateFrom || 'all'}_${dateTo || 'all'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Keyboard shortcuts (declared after exportToCSV/sortedTrades to avoid TDZ)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        setDialogOpen(true)
      } else if (e.key === 'e' || e.key === 'E') {
        e.preventDefault()
        exportToCSV()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sortedTrades])

  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-break { page-break-inside: avoid; }
        }
      `}</style>
      <div className="flex items-center justify-between gap-4 flex-wrap no-print">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-40"
            />
            <span className="text-neutral-500">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-40"
            />
          </div>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" onClick={() => setDateRange(new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10))}>
              Today
            </Button>
            <Button variant="outline" size="sm" onClick={() => {
              const now = new Date()
              const start = new Date(now)
              start.setDate(now.getDate() - now.getDay())
              setDateRange(start.toISOString().slice(0, 10), now.toISOString().slice(0, 10))
            }}>
              This Week
            </Button>
            <Button variant="outline" size="sm" onClick={() => {
              const now = new Date()
              const start = new Date(now.getFullYear(), now.getMonth(), 1)
              setDateRange(start.toISOString().slice(0, 10), now.toISOString().slice(0, 10))
            }}>
              This Month
            </Button>
          </div>
          {(dateFrom || dateTo) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setDateFrom('')
                setDateTo('')
              }}
            >
              Clear
            </Button>
          )}
          {underlyings.length > 0 && (
            <Select value={instrumentFilter} onValueChange={setInstrumentFilter}>
              <SelectTrigger className="w-32">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">All</SelectItem>
                {underlyings.map((u) => (
                  <SelectItem key={u} value={u}>{u}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportToCSV} disabled={!trades.length || isLoading} title="Press E to export">
            Export CSV
          </Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button title="Press N for new trade">+ New trade</Button>
            </DialogTrigger>
          <DialogContent className="max-w-2xl bg-neutral-900 border-neutral-800 text-neutral-100">
            <DialogHeader>
              <DialogTitle>Log a trade</DialogTitle>
            </DialogHeader>
            <TradeForm onDone={() => setDialogOpen(false)} />
          </DialogContent>
        </Dialog>
        </div>
      </div>

      <OpenPositions trades={filteredTrades} onExit={setPartialTrade} />

      {exitGroups.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
            Exit groups · {exitGroups.length}
          </p>
          <div className="flex flex-wrap gap-2">
            {exitGroups.map(([gid, g]) => (
              <button
                key={gid}
                onClick={() => setGroupFilter(groupFilter === gid ? null : gid)}
                className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
                  groupFilter === gid
                    ? 'border-purple-400 bg-purple-500/20'
                    : 'border-purple-900/50 bg-purple-950/20 hover:border-purple-700'
                }`}
                title={`Group #${gid}: ${g.legs} legs — click to filter`}
              >
                <span className="text-purple-300">⛓#{gid}</span>{' '}
                <span className="text-neutral-400">{g.legs} legs</span>{' '}
                <span className={g.net >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  net {fmtINR(g.net)}
                </span>{' '}
                <span className="text-neutral-500">
                  ({g.closedQty} closed{g.openQty > 0 ? `, ${g.openQty} open` : ''})
                </span>
              </button>
            ))}
            {groupFilter != null && (
              <button
                onClick={() => setGroupFilter(null)}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-xs text-neutral-400 hover:text-neutral-200"
              >
                ✕ clear group filter
              </button>
            )}
          </div>
        </div>
      )}

      <div className="rounded-md border border-neutral-800 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-neutral-800 hover:bg-transparent">
              <TableHead className="cursor-pointer hover:bg-neutral-800" onClick={() => handleSort('trade_date')}>
                Date {sortColumn === 'trade_date' && (sortDirection === 'asc' ? '↑' : '↓')}
              </TableHead>
              <TableHead>Contract</TableHead>
              <TableHead>Entry</TableHead>
              <TableHead>Exit</TableHead>
              <TableHead className="text-right cursor-pointer hover:bg-neutral-800" onClick={() => handleSort('qty')}>
                Qty {sortColumn === 'qty' && (sortDirection === 'asc' ? '↑' : '↓')}
              </TableHead>
              <TableHead className="text-right cursor-pointer hover:bg-neutral-800" onClick={() => handleSort('gross_pnl')}>
                Gross P&L {sortColumn === 'gross_pnl' && (sortDirection === 'asc' ? '↑' : '↓')}
              </TableHead>
              <TableHead className="text-right">Charges</TableHead>
              <TableHead className="text-right cursor-pointer hover:bg-neutral-800" onClick={() => handleSort('net_pnl')}>
                Net P&L {sortColumn === 'net_pnl' && (sortDirection === 'asc' ? '↑' : '↓')}
              </TableHead>
              <TableHead className="text-right cursor-pointer hover:bg-neutral-800" onClick={() => handleSort('r_multiple')}>
                R {sortColumn === 'r_multiple' && (sortDirection === 'asc' ? '↑' : '↓')}
              </TableHead>
              <TableHead>Plan</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <>
                {[1, 2, 3, 4, 5].map((i) => (
                  <TableRow key={i} className="border-neutral-800">
                    <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-8" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-8" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                  </TableRow>
                ))}
              </>
            )}
            {!isLoading && sortedTrades.length === 0 && (
              <TableRow>
                <TableCell colSpan={11} className="text-center py-12">
                  <div className="space-y-4">
                    <div className="text-4xl">📊</div>
                    <p className="text-neutral-400">
                      {trades.length === 0 ? 'No trades yet — start tracking your performance.' : 'No trades match the current filter.'}
                    </p>
                    {trades.length === 0 && (
                      <Button onClick={() => setDialogOpen(true)} className="mt-2">
                        Log your first trade
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )}
            {sortedTrades.map((t: Trade) => (
              <TableRow key={t.id} className="border-neutral-800 hover:bg-neutral-900/50 transition-colors duration-150">
                <TableCell className="whitespace-nowrap py-3">{t.trade_date}</TableCell>
                <TableCell>
                  {t.instrument
                    ? `${t.instrument.underlying} ${t.instrument.strike} ${t.instrument.option_type}`
                    : `#${t.instrument_id}`}
                  {t.trade_group_id != null && (
                    <span className="ml-1 text-xs text-purple-400" title="Partial exit group">
                      ⛓{t.trade_group_id}
                    </span>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {t.entry_time ? `${t.entry_time} @ ` : ''}{t.entry_price}
                  {(() => {
                    const inv = invested(t)
                    if (inv == null) return null
                    return (
                      <div className="text-[10px] text-neutral-500">
                        inv {fmtINR(inv)}
                      </div>
                    )
                  })()}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {t.is_open ? (
                    <span className="text-amber-400">open</span>
                  ) : (
                    <>
                      {t.exit_time} @ {t.exit_price}
                      {t.exit_reason && (
                        <span className="ml-1 text-xs text-neutral-500">
                          ({t.exit_reason.replace('_', ' ')})
                        </span>
                      )}
                      {(() => {
                        const hm = holdMinutes(t)
                        if (hm == null) return null
                        const over = hm > t.max_hold_minutes
                        return (
                          <div className={`text-[10px] ${over ? 'text-red-400' : 'text-neutral-500'}`}>
                            held {hm}m / {t.max_hold_minutes}m{over ? ' ⚠' : ''}
                          </div>
                        )
                      })()}
                      {(() => {
                        const slip = slipPoints(t)
                        if (slip == null) return null
                        return (
                          <div className={`text-[10px] ${slip >= 0 ? 'text-emerald-500' : 'text-red-400'}`}>
                            slip {slip >= 0 ? '+' : ''}{slip.toFixed(2)} vs intended
                          </div>
                        )
                      })()}
                    </>
                  )}
                </TableCell>
                <TableCell className="text-right">{t.qty}</TableCell>
                <TableCell className={`text-right ${pnlClass(t.gross_pnl)}`}>
                  {fmtINR(t.gross_pnl)}
                </TableCell>
                <TableCell className="text-right text-neutral-400">
                  {t.charges ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help underline decoration-dotted underline-offset-2">
                          {fmtINR(t.charges.total)}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="bg-neutral-900 border-neutral-700 text-neutral-300">
                        <div className="space-y-1">
                          {CHARGE_LABELS.map(([k, label]) => {
                            const v = t.charges?.[k]
                            if (v == null) return null
                            return (
                              <div key={k} className="flex justify-between gap-3 text-[11px]">
                                <span className="text-neutral-500">{label}</span>
                                <span>{fmtINR(v)}</span>
                              </div>
                            )
                          })}
                          <div className="mt-1 flex justify-between gap-3 border-t border-neutral-700 pt-1 font-medium text-[11px]">
                            <span>Total</span>
                            <span>{fmtINR(t.charges.total)}</span>
                          </div>
                        </div>
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    '—'
                  )}
                  {t.charges && t.gross_pnl != null && t.gross_pnl > 0 && (
                    <div className={`text-[10px] ${t.charges.total / t.gross_pnl > 0.15 ? 'text-red-400' : 'text-neutral-500'}`}>
                      {((t.charges.total / t.gross_pnl) * 100).toFixed(0)}% of gross
                    </div>
                  )}
                </TableCell>
                <TableCell className={`text-right font-semibold text-base ${pnlClass(t.net_pnl)} bg-neutral-950/30`}>
                  {fmtINR(t.net_pnl)}
                  {(() => {
                    const roi = roiPct(t)
                    if (roi == null) return null
                    return (
                      <div className={`text-[10px] font-normal ${roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        ROI {roi >= 0 ? '+' : ''}{roi.toFixed(1)}%
                      </div>
                    )
                  })()}
                </TableCell>
                <TableCell className="text-right">
                  {t.r_multiple != null ? (
                    <span className={t.r_multiple >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                      {t.r_multiple > 0 ? '+' : ''}{t.r_multiple.toFixed(2)}R
                    </span>
                  ) : (
                    <span className="text-neutral-600">—</span>
                  )}
                </TableCell>
                <TableCell>
                  {t.plan_id ? (
                    <span className="text-xs text-blue-400">#{t.plan_id}</span>
                  ) : (
                    <span className="text-xs text-neutral-600">—</span>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Button
                    variant="ghost"
                    size="sm"
                    className={t.journal ? 'text-emerald-400' : 'text-neutral-400 hover:text-neutral-300'}
                    title={t.journal ? 'Edit journal entry' : 'Add journal entry'}
                    onClick={() => setJournalTrade(t)}
                    aria-label={t.journal ? 'Edit journal' : 'Add journal'}
                  >
                    Journal
                  </Button>
                  {t.is_open && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-neutral-400 hover:text-neutral-200"
                      title="Log exit / partial exit"
                      onClick={() => setPartialTrade(t)}
                      aria-label="Log exit"
                    >
                      Exit
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-red-400 hover:text-red-300"
                    onClick={() => setDeleteTradeId(t.id)}
                    aria-label="Delete trade"
                  >
                    Delete
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {data && (
        <p className="text-xs text-neutral-500">
          {data.total} trade{data.total === 1 ? '' : 's'}
        </p>
      )}

      <PartialExitDialog
        trade={partialTrade}
        open={partialTrade != null}
        onOpenChange={(o) => !o && setPartialTrade(null)}
      />
      <JournalDialog
        trade={journalTrade}
        open={journalTrade != null}
        onOpenChange={(o) => !o && setJournalTrade(null)}
      />
      <AlertDialog open={deleteTradeId != null} onOpenChange={(o) => !o && setDeleteTradeId(null)}>
        <AlertDialogContent className="bg-neutral-900 border-neutral-800 text-neutral-100">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete trade?</AlertDialogTitle>
            <AlertDialogDescription className="text-neutral-400">
              This action cannot be undone. The trade will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-neutral-800 text-neutral-100 border-neutral-700">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteTradeId) {
                  deleteTrade.mutate(deleteTradeId)
                  setDeleteTradeId(null)
                }
              }}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
