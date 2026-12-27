"use client"

import { HardHat, LayoutGrid, Users, Upload } from "lucide-react"
import { cn } from "@/lib/utils"

export type NavItem = "Projects" | "Team"

interface AppSidebarProps {
  active: NavItem
  onNavigate: (item: NavItem) => void
  onUpload: () => void
}

const NAV: { label: NavItem; icon: typeof LayoutGrid }[] = [
  { label: "Projects", icon: LayoutGrid },
  { label: "Team", icon: Users },
]

export function AppSidebar({ active, onNavigate, onUpload }: AppSidebarProps) {
  return (
    <nav className="flex h-full w-16 shrink-0 flex-col items-center gap-1 border-r border-sidebar-border bg-sidebar py-4 md:w-60 md:items-stretch md:px-3">
      <div className="mb-4 flex items-center gap-2.5 px-0 md:px-2">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <HardHat className="size-5" aria-hidden="true" />
        </div>
        <div className="hidden md:block">
          <p className="text-sm font-semibold leading-tight text-sidebar-foreground">ConstructPlan</p>
          <p className="text-xs text-sidebar-foreground/60">Site Progress</p>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1">
        {NAV.map((item) => {
          const Icon = item.icon
          const isActive = active === item.label
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.label)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center justify-center gap-3 rounded-lg px-0 py-2.5 text-sm font-medium transition-colors md:justify-start md:px-3",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">{item.label}</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={onUpload}
        className="flex items-center justify-center gap-2 rounded-lg bg-primary px-0 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 md:px-3"
      >
        <Upload className="size-5 shrink-0" aria-hidden="true" />
        <span className="hidden md:inline">Upload Plan / 3D</span>
      </button>
    </nav>
  )
}
