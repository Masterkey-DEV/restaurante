"use client"

import { useEffect, useState } from "react"
import { useTheme } from "next-themes"
import { Sun, Moon, Monitor } from "lucide-react"

const MODES = ["light", "dark", "system"] as const

const ICONS = {
  light: Sun,
  dark: Moon,
  system: Monitor,
}

const LABELS = {
  light: "Claro",
  dark: "Oscuro",
  system: "Sistema",
}

export function ThemeToggle() {
  const { theme = "system", setTheme, resolvedTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const current = MODES.includes(theme as any) ? (theme as typeof MODES[number]) : "system"
  const nextIndex = (MODES.indexOf(current) + 1) % MODES.length
  const next = MODES[nextIndex]
  const displayMode = (resolvedTheme as keyof typeof ICONS) || "system"
  const Icon = ICONS[displayMode]
  const label = LABELS[displayMode]

  if (!mounted) {
    return (
      <button
        aria-label="Cargando tema"
        className="h-9 w-9 rounded-lg border border-border bg-transparent flex items-center justify-center opacity-50"
        disabled
      >
        <Monitor className="h-4 w-4" />
      </button>
    )
  }

  return (
    <button
      onClick={() => setTheme(next)}
      aria-label={`Tema actual: ${label}. Cambiar a ${LABELS[next]}`}
      title={`Tema: ${label}`}
      className="h-9 w-9 rounded-lg border border-border bg-transparent hover:bg-accent hover:text-accent-foreground flex items-center justify-center transition-colors"
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}
