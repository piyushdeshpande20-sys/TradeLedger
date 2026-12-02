import { useState, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { api, type InstrumentProgression, type ProgressionCalculationResult } from '@/lib/api'

function fmtINR(v: number | null | undefined): string {
  if (v == null) return '—'
  const sign = v < 0 ? '-' : ''
  return `${sign}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export function PositionSizingPanel() {
  const queryClient = useQueryClient()
  const [selectedUnderlying, setSelectedUnderlying] = useState<string>('')
  const [acknowledgeDialog, setAcknowledgeDialog] = useState<{
    open: boolean
    underlying: string
    newLots: number
  }>({ open: false, underlying: '', newLots: 1 })
  const [checkedAlerts, setCheckedAlerts] = useState<Set<string>>(new Set())

  const { data: progressions = [] } = useQuery({
    queryKey: ['progression'],
    queryFn: api.listProgression,
  })

  const { data: calculation, refetch: recalculate } = useQuery({
    queryKey: ['progression-calc', selectedUnderlying],
    queryFn: () => api.calculateProgression(selectedUnderlying),
    enabled: !!selectedUnderlying,
  })

  // Check for unacknowledged alerts and show toast notifications
  useEffect(() => {
    progressions.forEach((prog) => {
      const alertKey = `${prog.underlying}-${prog.last_alert_type}-${prog.last_alert_at}`
      if (
        prog.last_alert_type &&
        !prog.alert_acknowledged &&
        !checkedAlerts.has(alertKey)
      ) {
        const message =
          prog.last_alert_type === 'scale_up'
            ? `${prog.underlying}: Scale up to ${prog.current_recommended_lots} lots (profit target reached)`
            : `${prog.underlying}: Scale down to ${prog.current_recommended_lots} lots (loss limit reached)`

        toast(message, {
          action: {
            label: 'View',
            onClick: () => {
              setSelectedUnderlying(prog.underlying)
              recalculate()
            },
          },
          duration: 10000,
        })
        setCheckedAlerts((prev) => new Set(prev).add(alertKey))
      }
    })
  }, [progressions, checkedAlerts, recalculate])

  const acknowledgeMutation = useMutation({
    mutationFn: (input: { underlying: string; new_lots: number }) =>
      api.acknowledgeProgression(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['progression'] })
      queryClient.invalidateQueries({ queryKey: ['progression-calc', selectedUnderlying] })
      queryClient.invalidateQueries({ queryKey: ['playbooks'] })
      setAcknowledgeDialog({ open: false, underlying: '', newLots: 1 })
    },
  })

  const handleCalculate = (underlying: string) => {
    setSelectedUnderlying(underlying)
    recalculate()
  }

  const handleAcknowledge = () => {
    acknowledgeMutation.mutate({
      underlying: acknowledgeDialog.underlying,
      new_lots: acknowledgeDialog.newLots,
    })
  }

  const selectedProg = progressions.find((p) => p.underlying === selectedUnderlying)

  return (
    <Card className="border-neutral-800 bg-neutral-900">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-neutral-300">
          Position Sizing Progression
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label>Select underlying</Label>
          <div className="flex gap-2">
            <Input
              placeholder="e.g. NIFTY"
              value={selectedUnderlying}
              onChange={(e) => setSelectedUnderlying(e.target.value.toUpperCase())}
              className="flex-1"
            />
            <Button
              size="sm"
              onClick={() => selectedUnderlying && handleCalculate(selectedUnderlying)}
              disabled={!selectedUnderlying}
            >
              Calculate
            </Button>
          </div>
        </div>

        {selectedProg && (
          <div className="space-y-3 rounded-md border border-neutral-800 bg-neutral-950 p-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-neutral-500">Current lots</span>
                <div className="text-sm font-medium text-neutral-100">
                  {selectedProg.current_actual_lots}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Recommended lots</span>
                <div className="text-sm font-medium text-neutral-100">
                  {selectedProg.current_recommended_lots}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Trades at current lot</span>
                <div className="text-sm font-medium text-neutral-100">
                  {selectedProg.trades_at_current_lot}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Progression P&L</span>
                <div
                  className={`text-sm font-medium ${
                    selectedProg.progression_pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {fmtINR(selectedProg.progression_pnl)}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Avg investment/trade</span>
                <div className="text-sm font-medium text-neutral-100">
                  {fmtINR(selectedProg.avg_investment_per_trade)}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Scale-up threshold</span>
                <div className="text-sm font-medium text-emerald-400">
                  {fmtINR(selectedProg.scale_up_threshold)}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Scale-down threshold</span>
                <div className="text-sm font-medium text-red-400">
                  {fmtINR(selectedProg.scale_down_threshold)}
                </div>
              </div>
              <div>
                <span className="text-neutral-500">Lookback</span>
                <div className="text-sm font-medium text-neutral-100">
                  {selectedProg.lookback_days} days
                </div>
              </div>
            </div>
          </div>
        )}

        {calculation && calculation.action !== 'hold' && (
          <div
            className={`rounded-md border p-3 ${
              calculation.action === 'scale_up'
                ? 'border-emerald-900 bg-emerald-950/30'
                : 'border-red-900 bg-red-950/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p
                  className={`text-sm font-medium ${
                    calculation.action === 'scale_up' ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {calculation.action === 'scale_up' ? 'Scale Up Recommended' : 'Scale Down Required'}
                </p>
                <p className="text-xs text-neutral-400">
                  {calculation.action === 'scale_up'
                    ? `Current P&L (${fmtINR(calculation.current_pnl)}) has reached 40% of avg investment (${fmtINR(calculation.threshold)}). You are eligible to trade ${calculation.recommended_lots} lots.`
                    : `Current P&L (${fmtINR(calculation.current_pnl)}) has reached -30% of avg investment (${fmtINR(calculation.threshold)}). Scale down to ${calculation.recommended_lots} lot(s) and review your strategy.`}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() =>
                  setAcknowledgeDialog({
                    open: true,
                    underlying: selectedUnderlying,
                    newLots: calculation.recommended_lots || 1,
                  })
                }
              >
                Update
              </Button>
            </div>
          </div>
        )}

        {calculation && calculation.action === 'hold' && (
          <div className="rounded-md border border-neutral-800 bg-neutral-950 p-3">
            <p className="text-sm text-neutral-400">
              {calculation.reason === 'insufficient_trades'
                ? `Need at least ${selectedProg?.min_trades_required} trades at current lot level (currently ${calculation.trades_count}).`
                : `Current P&L (${fmtINR(calculation.current_pnl)}) is within thresholds. Continue trading ${calculation.current_lots} lot(s).`}
            </p>
          </div>
        )}

        <div className="text-xs text-neutral-500">
          <p>Progression rules:</p>
          <ul className="mt-1 list-disc pl-4 space-y-1">
            <li>Scale up when profit ≥ 40% of avg investment (min 15 trades)</li>
            <li>Scale down when loss ≥ 30% of avg investment</li>
            <li>P&L resets on lot change (account P&L intact)</li>
            <li>Lookback window: 90 days</li>
          </ul>
        </div>
      </CardContent>

      <AlertDialog open={acknowledgeDialog.open} onOpenChange={(open) => setAcknowledgeDialog({ ...acknowledgeDialog, open })}>
        <AlertDialogContent className="bg-neutral-900 border-neutral-800 text-neutral-100">
          <AlertDialogHeader>
            <AlertDialogTitle>Update lot size?</AlertDialogTitle>
            <AlertDialogDescription>
              This will update the default lot size for {acknowledgeDialog.underlying} to {acknowledgeDialog.newLots} lot(s) in all playbooks. The progression P&L will reset to 0.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 hover:bg-emerald-500"
              onClick={handleAcknowledge}
              disabled={acknowledgeMutation.isPending}
            >
              {acknowledgeMutation.isPending ? 'Updating...' : 'Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
