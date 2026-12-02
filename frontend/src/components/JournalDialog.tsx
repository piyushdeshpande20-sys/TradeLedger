import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api, type Trade } from '@/lib/api'

const EMOTION_LABELS = ['😣', '😕', '😐', '🙂', '😄']
const CONFIDENCE_LABELS = ['🎲', '🤔', '🙂', '💪', '🔥']

interface Props {
  trade: Trade | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function ScalePicker({
  value,
  onChange,
  labels,
}: {
  value: number | null
  onChange: (v: number) => void
  labels: string[]
}) {
  return (
    <div className="flex gap-1">
      {labels.map((emoji, i) => {
        const v = i + 1
        return (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={`flex-1 rounded-md border py-2 text-lg transition-colors ${
              value === v
                ? 'border-blue-500 bg-blue-950/50'
                : 'border-neutral-800 hover:border-neutral-600'
            }`}
            title={`${v}/5`}
          >
            {emoji}
          </button>
        )
      })}
    </div>
  )
}

export function JournalDialog({ trade, open, onOpenChange }: Props) {
  const queryClient = useQueryClient()
  const [emotion, setEmotion] = useState<number | null>(null)
  const [confidence, setConfidence] = useState<number | null>(null)
  const [lesson, setLesson] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (trade?.journal) {
      setEmotion(trade.journal.emotion)
      setConfidence(trade.journal.confidence)
      setLesson(trade.journal.lesson ?? '')
    } else {
      setEmotion(null)
      setConfidence(null)
      setLesson('')
    }
    setError(null)
  }, [trade, open])

  const mutation = useMutation({
    mutationFn: () =>
      api.upsertJournal(trade!.id, {
        emotion,
        confidence,
        lesson: lesson || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trades'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-summary'] })
      queryClient.invalidateQueries({ queryKey: ['insights'] })
      onOpenChange(false)
    },
    onError: (e) => setError(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-neutral-900 border-neutral-800 text-neutral-100">
        <DialogHeader>
          <DialogTitle>Journal entry</DialogTitle>
        </DialogHeader>
        {trade && (
          <p className="text-xs text-neutral-500 -mt-2">
            {trade.instrument
              ? `${trade.instrument.underlying} ${trade.instrument.strike} ${trade.instrument.option_type}`
              : `Trade #${trade.id}`}
            {' · '}{trade.trade_date} · net {trade.net_pnl != null ? `₹${trade.net_pnl.toFixed(0)}` : 'open'}
          </p>
        )}
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Emotion during trade</Label>
            <ScalePicker value={emotion} onChange={setEmotion} labels={EMOTION_LABELS} />
          </div>
          <div className="space-y-1">
            <Label>Confidence in setup</Label>
            <ScalePicker value={confidence} onChange={setConfidence} labels={CONFIDENCE_LABELS} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="j-lesson">Lesson / notes</Label>
            <Textarea
              id="j-lesson"
              rows={3}
              value={lesson}
              onChange={(e) => setLesson(e.target.value)}
              placeholder="What did you learn? What would you do differently?"
            />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex justify-end">
            <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save journal'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
