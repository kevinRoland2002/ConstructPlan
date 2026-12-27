"use client"

import { useMemo, useState } from "react"
import dynamic from "next/dynamic"
import { Users, MousePointerClick } from "lucide-react"
import {
  INITIAL_ELEMENTS,
  STATUS_ORDER,
  STATUS_STYLES,
  type FloorPlanElement,
  type Status,
} from "@/lib/floor-plan-data"
import { AppSidebar, type NavItem } from "@/components/construction/app-sidebar"
import { DetailsPanel } from "@/components/construction/details-panel"
import { UploadPlanDialog } from "@/components/construction/upload-plan-dialog"

// The 3D canvas is client-only; skip SSR to avoid hydration issues.
const FloorPlanScene = dynamic(
  () => import("@/components/construction/floor-plan-scene").then((m) => m.FloorPlanScene),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Loading 3D view…
      </div>
    ),
  },
)

const TEAM = [
  { name: "Marcus Reed", role: "Site Foreman", initials: "MR" },
  { name: "Elena Cruz", role: "Plumbing Lead", initials: "EC" },
  { name: "Dave Okafor", role: "Framing Crew", initials: "DO" },
  { name: "Priya Nair", role: "Project Manager", initials: "PN" },
]

export default function Page() {
  const [elements, setElements] = useState<FloorPlanElement[]>(INITIAL_ELEMENTS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [nav, setNav] = useState<NavItem>("Projects")
  const [uploadOpen, setUploadOpen] = useState(false)

  const selected = useMemo(
    () => elements.find((e) => e.id === selectedId) ?? null,
    [elements, selectedId],
  )

  const stats = useMemo(() => {
    const counts: Record<Status, number> = { Pending: 0, "In Progress": 0, Completed: 0 }
    for (const el of elements) counts[el.status]++
    const pct =
      elements.length === 0 ? 0 : Math.round((counts.Completed / elements.length) * 100)
    return { counts, pct }
  }, [elements])

  const handleStatusChange = (id: string, status: Status) => {
    setElements((prev) => prev.map((el) => (el.id === id ? { ...el, status } : el)))
  }

  const handlePlanProcesado = (nuevos: FloorPlanElement[]) => {
    setElements(nuevos)
    setSelectedId(null)
    setNav("Projects")
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar active={nav} onNavigate={setNav} onUpload={() => setUploadOpen(true)} />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-card px-5 py-3">
          <div>
            <h1 className="text-base font-semibold text-foreground">
              {nav === "Projects" ? "Maple Street Residence" : "Team"}
            </h1>
            <p className="text-xs text-muted-foreground">
              {nav === "Projects"
                ? "Single-floor new build · Interactive site model"
                : "People assigned to this project"}
            </p>
          </div>

          {nav === "Projects" && (
            <div className="flex items-center gap-4">
              <div className="hidden items-center gap-4 sm:flex">
                {STATUS_ORDER.map((s) => (
                  <div key={s} className="flex items-center gap-1.5">
                    <span className={`size-2.5 rounded-full ${STATUS_STYLES[s].dot}`} />
                    <span className="text-xs text-muted-foreground">
                      {s} · {stats.counts[s]}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5">
                <span className="text-xs text-muted-foreground">Complete</span>
                <span className="text-sm font-semibold text-foreground">{stats.pct}%</span>
              </div>
            </div>
          )}
        </header>

        {nav === "Projects" ? (
          <div className="relative flex min-h-0 flex-1">
            <div className="relative min-w-0 flex-1">
              <FloorPlanScene
                elements={elements}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
              {!selected && (
                <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card/90 px-4 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur">
                  <MousePointerClick className="size-4 text-primary" aria-hidden="true" />
                  Click a wall, door, or pipe to view details · drag to orbit
                </div>
              )}
            </div>
            <DetailsPanel
              element={selected}
              onClose={() => setSelectedId(null)}
              onStatusChange={handleStatusChange}
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-6">
            <div className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-2">
              {TEAM.map((member) => (
                <div
                  key={member.name}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {member.initials}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{member.name}</p>
                    <p className="text-xs text-muted-foreground">{member.role}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mx-auto mt-4 flex max-w-3xl items-center gap-2 text-xs text-muted-foreground">
              <Users className="size-4" aria-hidden="true" />
              Switch to Projects to inspect the 3D site model.
            </p>
          </div>
        )}
      </main>

      <UploadPlanDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onPlanProcesado={handlePlanProcesado}
      />
    </div>
  )
}
