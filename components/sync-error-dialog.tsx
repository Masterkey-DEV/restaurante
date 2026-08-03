'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { SyncQueueItem } from '@/lib/db'
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react'

interface SyncErrorDialogProps {
  open: boolean
  items: SyncQueueItem[]
  onClose: () => void
  onRetry: () => void
  onDiscard: () => void
}

function entityLabel(item: SyncQueueItem): string {
  const map: Record<string, string> = {
    'create order': 'órdenes',
    'create payment': 'pagos',
    'update table_status': 'cambios de mesa',
    'create cash_register_open': 'aperturas de caja',
    'create cash_register_close': 'cierres de caja',
  }
  return map[`${item.operation} ${item.entity}`] || `${item.operation} ${item.entity}`
}

export function SyncErrorDialog({ open, items, onClose, onRetry, onDiscard }: SyncErrorDialogProps) {
  const byType: Record<string, number> = {}
  for (const item of items) {
    const label = entityLabel(item)
    byType[label] = (byType[label] || 0) + 1
  }

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); onRetry(); }}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Operaciones pendientes
            </DialogTitle>
            <DialogDescription>
              Quedaron <strong>{items.length}</strong> operaciones que no se pudieron sincronizar con el servidor.
              Puedes reintentar o descartarlas para iniciar la sesión limpia.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 max-h-60 overflow-auto py-2">
            <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Resumen</p>
              {Object.entries(byType).map(([label, count]) => (
                <div key={label} className="flex items-center justify-between text-sm">
                  <span className="capitalize">{label}</span>
                  <span className="font-semibold">{count}</span>
                </div>
              ))}
            </div>

            {items.some((i) => i.lastError) && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Últimos errores</p>
                {items.filter((i) => i.lastError).slice(0, 10).map((item) => (
                  <p key={item.id} className="text-xs text-destructive truncate" title={item.lastError}>
                    {entityLabel(item)}: {item.lastError}
                  </p>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" type="button" onClick={onDiscard} className="gap-2 w-full sm:w-auto">
              <Trash2 className="h-4 w-4" />
              Descartar y continuar
            </Button>
            <Button type="submit" className="gap-2 w-full sm:w-auto">
              <RefreshCw className="h-4 w-4" />
              Reintentar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
