"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { Users, MousePointerClick, TriangleAlert, X } from "lucide-react"
import {
  INITIAL_ELEMENTS,
  STATUS_ORDER,
  STATUS_STYLES,
  type FloorPlanElement,
  type ModelPart,
  type Status,
} from "@/lib/floor-plan-data"
import { AppSidebar, type NavItem } from "@/components/construction/app-sidebar"
import { DetailsPanel, type DetailsItem } from "@/components/construction/details-panel"
import {
  UploadPlanDialog,
  type ModeloCargado,
  type PlanProcesadoMeta,
} from "@/components/construction/upload-plan-dialog"
import { isSupabaseConfigured } from "@/lib/supabase"
import {
  loadLatestProject,
  saveModelProject,
  updateElementStatus,
} from "@/lib/project-store"
import { modelFormatFromName, type ModelFormat } from "@/components/construction/model-scene"

// Los canvas 3D son solo cliente; sin SSR para evitar problemas de hidratación.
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
const ModelScene = dynamic(
  () => import("@/components/construction/model-scene").then((m) => m.ModelScene),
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

const TYPE_LABELS: Record<FloorPlanElement["type"], string> = {
  wall: "Wall",
  door: "Door",
  window: "Window",
  pipe: "Pipe",
}

type View =
  | { kind: "plan" }
  | { kind: "model"; url: string; format: ModelFormat; name: string }

export default function Page() {
  const [view, setView] = useState<View>({ kind: "plan" })
  const [elements, setElements] = useState<FloorPlanElement[]>(INITIAL_ELEMENTS)
  const [parts, setParts] = useState<ModelPart[]>([])
  const [projectName, setProjectName] = useState("Maple Street Residence")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [nav, setNav] = useState<NavItem>("Projects")
  const [uploadOpen, setUploadOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const pendingModelFile = useRef<File | null>(null)
  const savedModelUrl = useRef<string | null>(null)

  // Con Supabase configurado, al abrir se carga el último proyecto guardado
  // (plano o modelo) con sus estados; sin Supabase, casa de ejemplo en memoria.
  useEffect(() => {
    if (!isSupabaseConfigured) return
    let cancelled = false
    loadLatestProject()
      .then((project) => {
        if (cancelled || !project) return
        setProjectName(project.name)
        setSelectedId(null)
        if (project.kind === "model" && project.modelUrl) {
          const format = modelFormatFromName(project.sourcePath ?? project.name) ?? "glb"
          savedModelUrl.current = project.modelUrl
          setParts(project.parts)
          setView({ kind: "model", url: project.modelUrl, format, name: project.name })
        } else {
          setElements(project.elements)
          setView({ kind: "plan" })
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setNotice(
            err instanceof Error
              ? `No se pudo cargar el proyecto guardado: ${err.message}`
              : "No se pudo cargar el proyecto guardado.",
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const activeStatuses = useMemo(
    () =>
      view.kind === "plan" ? elements.map((e) => e.status) : parts.map((p) => p.status),
    [view.kind, elements, parts],
  )

  const stats = useMemo(() => {
    const counts: Record<Status, number> = { Pending: 0, "In Progress": 0, Completed: 0 }
    for (const status of activeStatuses) counts[status]++
    const pct =
      activeStatuses.length === 0
        ? 0
        : Math.round((counts.Completed / activeStatuses.length) * 100)
    return { counts, pct }
  }, [activeStatuses])

  const selectedItem: DetailsItem | null = useMemo(() => {
    if (!selectedId) return null
    if (view.kind === "plan") {
      const el = elements.find((e) => e.id === selectedId)
      return el
        ? { id: el.id, label: el.label, typeLabel: TYPE_LABELS[el.type], status: el.status }
        : null
    }
    const part = parts.find((p) => p.id === selectedId)
    return part
      ? { id: part.id, label: part.label, typeLabel: "Model part", status: part.status }
      : null
  }, [selectedId, view.kind, elements, parts])

  const persistStatus = useCallback(
    async (dbId: string | undefined, status: Status, revert: () => void) => {
      if (!dbId || !isSupabaseConfigured) return
      try {
        await updateElementStatus(dbId, status)
      } catch (err) {
        revert()
        setNotice(
          err instanceof Error ? err.message : "No se pudo guardar el estado en Supabase.",
        )
      }
    },
    [],
  )

  const handleStatusChange = (id: string, status: Status) => {
    if (view.kind === "plan") {
      const previous = elements
      const target = elements.find((e) => e.id === id)
      setElements((prev) => prev.map((el) => (el.id === id ? { ...el, status } : el)))
      void persistStatus(target?.dbId, status, () => setElements(previous))
    } else {
      const previous = parts
      const target = parts.find((p) => p.id === id)
      setParts((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)))
      void persistStatus(target?.dbId, status, () => setParts(previous))
    }
  }

  const handlePlanProcesado = (nuevos: FloorPlanElement[], meta: PlanProcesadoMeta) => {
    setElements(nuevos)
    setParts([])
    setView({ kind: "plan" })
    setProjectName(meta.name)
    setSelectedId(null)
    setNav("Projects")
    setNotice(
      meta.demo
        ? "Modo demo: esto es la casa de ejemplo, no un análisis de tu imagen. Conecta Supabase + Gemini para el análisis real (ver README)."
        : null,
    )
  }

  const handleModeloCargado = (modelo: ModeloCargado) => {
    pendingModelFile.current = modelo.file
    savedModelUrl.current = null
    setParts([])
    setView({ kind: "model", url: modelo.url, format: modelo.format, name: modelo.name })
    setProjectName(modelo.name)
    setSelectedId(null)
    setNav("Projects")
    setNotice(
      isSupabaseConfigured
        ? null
        : "Modo demo: el modelo y sus estados viven solo en esta pestaña; conecta Supabase para guardarlos.",
    )
  }

  const handlePartsDiscovered = useCallback(
    (discovered: { id: string; label: string }[]) => {
      setParts((prev) => {
        // Al recargar un modelo guardado, conservar estados y dbId previos.
        const prevById = new Map(prev.map((p) => [p.id, p]))
        return discovered.map((d) => {
          const existing = prevById.get(d.id)
          return existing
            ? { ...existing, label: existing.label || d.label }
            : { id: d.id, label: d.label, status: "Pending" as Status }
        })
      })

      // Si el modelo vino de un archivo local y hay Supabase, guardarlo una
      // sola vez (archivo a Storage + proyecto + partes).
      const file = pendingModelFile.current
      if (!file || !isSupabaseConfigured) return
      pendingModelFile.current = null
      const initialParts: ModelPart[] = discovered.map((d) => ({
        id: d.id,
        label: d.label,
        status: "Pending",
      }))
      saveModelProject(file, initialParts)
        .then((saved) => {
          savedModelUrl.current = saved.modelUrl
          setParts((prev) => {
            const dbIdById = new Map(saved.parts.map((p) => [p.id, p.dbId]))
            return prev.map((p) => ({ ...p, dbId: dbIdById.get(p.id) ?? p.dbId }))
          })
          setNotice("Modelo guardado en Supabase; los estados sobrevivirán al refrescar.")
        })
        .catch((err: unknown) => {
          setNotice(
            err instanceof Error
              ? `El modelo se ve, pero no se guardó: ${err.message}`
              : "El modelo se ve, pero no se guardó en Supabase.",
          )
        })
    },
    [],
  )

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar active={nav} onNavigate={setNav} onUpload={() => setUploadOpen(true)} />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-card px-5 py-3">
          <div>
            <h1 className="flex items-center gap-2 text-base font-semibold text-foreground">
              {nav === "Projects" ? projectName : "Team"}
              {nav === "Projects" && (
                <span
                  className={
                    isSupabaseConfigured
                      ? "rounded-full border border-green-500/30 bg-green-500/10 px-2 py-0.5 text-[11px] font-medium text-green-700"
                      : "rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700"
                  }
                >
                  {isSupabaseConfigured ? "Supabase" : "Demo"}
                </span>
              )}
            </h1>
            <p className="text-xs text-muted-foreground">
              {nav === "Projects"
                ? view.kind === "plan"
                  ? "Plano 2D → modelo 3D interactivo"
                  : "Modelo 3D cargado directamente"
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

        {notice && nav === "Projects" && (
          <div className="flex items-start gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-800">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <p className="flex-1">{notice}</p>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setNotice(null)}
              className="shrink-0"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {nav === "Projects" ? (
          <div className="relative flex min-h-0 flex-1">
            <div className="relative min-w-0 flex-1">
              {view.kind === "plan" ? (
                <FloorPlanScene
                  elements={elements}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                />
              ) : (
                <ModelScene
                  url={view.url}
                  format={view.format}
                  parts={parts}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onPartsDiscovered={handlePartsDiscovered}
                  onError={setNotice}
                />
              )}

              {view.kind === "model" && parts.length > 0 && (
                <div className="absolute left-3 top-3 max-h-[60%] w-52 overflow-y-auto rounded-xl border border-border bg-card/95 p-2 shadow-sm backdrop-blur">
                  <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Partes ({parts.length})
                  </p>
                  <ul className="space-y-0.5">
                    {parts.map((part) => (
                      <li key={part.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(part.id)}
                          aria-pressed={part.id === selectedId}
                          className={
                            part.id === selectedId
                              ? "flex w-full items-center gap-2 rounded-lg bg-primary/10 px-2 py-1.5 text-left text-xs font-medium text-foreground"
                              : "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                          }
                        >
                          <span
                            className={`size-2 shrink-0 rounded-full ${STATUS_STYLES[part.status].dot}`}
                          />
                          <span className="truncate">{part.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!selectedItem && (
                <div className="pointer-events-none absolute bottom-4 left-1/2 flex max-w-[92%] -translate-x-1/2 items-center gap-2 rounded-full text-center border border-border bg-card/90 px-4 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur">
                  <MousePointerClick className="size-4 text-primary" aria-hidden="true" />
                  {view.kind === "plan"
                    ? "Click a wall, door, window, or pipe · drag to orbit"
                    : "Click a part of the model · drag to orbit"}
                </div>
              )}
            </div>
            <DetailsPanel
              element={selectedItem}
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
        onModeloCargado={handleModeloCargado}
      />
    </div>
  )
}
