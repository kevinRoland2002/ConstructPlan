"use client"

import { X, Blocks, DoorOpen, AppWindow, Waves, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  STATUS_ORDER,
  STATUS_STYLES,
  type ElementType,
  type FloorPlanElement,
  type Status,
} from "@/lib/floor-plan-data"

const TYPE_META: Record<ElementType, { label: string; icon: typeof Blocks }> = {
  wall: { label: "Wall", icon: Blocks },
  door: { label: "Door", icon: DoorOpen },
  window: { label: "Window", icon: AppWindow },
  pipe: { label: "Pipe", icon: Waves },
}

interface DetailsPanelProps {
  element: FloorPlanElement | null
  onClose: () => void
  onStatusChange: (id: string, status: Status) => void
}

export function DetailsPanel({ element, onClose, onStatusChange }: DetailsPanelProps) {
  if (!element) {
    return (
      <aside className="hidden w-80 shrink-0 border-l border-border bg-card lg:flex lg:flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-muted">
            <Blocks className="size-6 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-foreground">No element selected</p>
          <p className="text-sm text-muted-foreground text-balance">
            Click any wall, door, or pipe in the 3D view to inspect and update its progress.
          </p>
        </div>
      </aside>
    )
  }

  const meta = TYPE_META[element.type]
  const Icon = meta.icon

  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-sm flex-col border-l border-border bg-card shadow-xl lg:static lg:z-auto lg:w-80 lg:max-w-none lg:shadow-none">
      <header className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight text-foreground">{meta.label}</p>
            <p className="text-xs text-muted-foreground">Element details</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close details panel"
          className="size-8"
        >
          <X className="size-4" />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-5">
        <h2 className="text-lg font-semibold text-foreground text-balance">{element.label}</h2>

        <dl className="mt-4 space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">ID</dt>
            <dd className="font-mono text-sm text-foreground">{element.id}</dd>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Type</dt>
            <dd className="text-sm text-foreground">{meta.label}</dd>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Status</dt>
            <dd>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                  STATUS_STYLES[element.status].badge,
                )}
              >
                <span className={cn("size-1.5 rounded-full", STATUS_STYLES[element.status].dot)} />
                {element.status}
              </span>
            </dd>
          </div>
        </dl>

        <div className="mt-6">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Update status
          </p>
          <div className="flex flex-col gap-2">
            {STATUS_ORDER.map((status) => {
              const active = status === element.status
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => onStatusChange(element.id, status)}
                  aria-pressed={active}
                  className={cn(
                    "flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                    active
                      ? "border-primary bg-primary/5 font-medium text-foreground"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className={cn("size-2.5 rounded-full", STATUS_STYLES[status].dot)} />
                    {status}
                  </span>
                  {active && <Check className="size-4 text-primary" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </aside>
  )
}
