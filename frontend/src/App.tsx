import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { TradesPage } from '@/pages/TradesPage'
import { PlansPage } from '@/pages/PlansPage'
import { InstrumentsPage } from '@/pages/InstrumentsPage'
import { InsightsPage } from '@/pages/InsightsPage'
import { ReportPage } from '@/pages/ReportPage'
import { PartialExitDialog } from '@/components/PartialExitDialog'
import { api } from '@/lib/api'
import type { Trade } from '@/lib/api'

type Page = 'trades' | 'plans' | 'instruments' | 'insights' | 'report'

const NAV: { key: Page; label: string }[] = [
  { key: 'trades', label: 'Trades' },
  { key: 'plans', label: 'Plans' },
  { key: 'instruments', label: 'Instruments' },
  { key: 'insights', label: 'Insights' },
  { key: 'report', label: 'Report' },
]

function App() {
  const [page, setPage] = useState<Page>('trades')
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [notifiedBreaches, setNotifiedBreaches] = useState<Set<number>>(new Set())
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)
  const [closeTrade, setCloseTrade] = useState<Trade | null>(null)

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  // Poll for time breaches every 30 seconds
  const { data: breachData } = useQuery({
    queryKey: ['time-breaches'],
    queryFn: api.getTimeBreaches,
    refetchInterval: 30_000,
  })

  useEffect(() => {
    if (!breachData) return
    const newBreaches = breachData.breaches.filter((b) => !notifiedBreaches.has(b.trade_id))
    newBreaches.forEach((b) => {
      toast.warning(`Time stop breached`, {
        description: `${b.instrument} entered at ${b.entry_time} @ ₹${b.entry_price} — over by ${b.over_by_minutes} min`,
        duration: 10_000,
        action: {
          label: 'Close trade',
          onClick: async () => {
            const trade = await api.getTrade(b.trade_id)
            setCloseTrade(trade)
            setCloseDialogOpen(true)
          },
        },
      })
    })
    if (newBreaches.length > 0) {
      setNotifiedBreaches((prev) => new Set([...prev, ...newBreaches.map((b) => b.trade_id)]))
    }
  }, [breachData, notifiedBreaches])

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <header className="border-b border-neutral-800">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-4">
          <span className="text-lg font-semibold tracking-tight">TradeLedger</span>
          <nav className="flex gap-1">
            {NAV.map((n) => (
              <button
                key={n.key}
                onClick={() => setPage(n.key)}
                className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                  page === n.key
                    ? 'bg-neutral-800 text-neutral-100'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>
          <button
            onClick={toggleTheme}
            className="ml-auto rounded-md px-2 py-1 text-sm text-neutral-400 hover:text-neutral-200"
            title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {dark ? '☀️' : '🌙'}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-6">
        {page === 'trades' && <TradesPage />}
        {page === 'plans' && <PlansPage />}
        {page === 'instruments' && <InstrumentsPage />}
        {page === 'insights' && <InsightsPage />}
        {page === 'report' && <ReportPage />}
      </main>
      <PartialExitDialog trade={closeTrade} open={closeDialogOpen} onOpenChange={setCloseDialogOpen} />
    </div>
    </TooltipProvider>
  )
}

export default App
