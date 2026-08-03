"use client"

import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { isTauri } from "@/lib/tauri-export"
import type { CashRegister } from "@/lib/types"

/**
 * When a cash register has been open >24 h, fire a one-time native OS
 * notification (Tauri desktop only) plus an in-app Sonner toast.
 *
 * Pass the current register object (or null when no register is open).
 * The hook will only fire once per page-load session.
 */
export function useStaleRegisterAlert(register: CashRegister | null) {
  const fired = useRef(false)

  useEffect(() => {
    if (fired.current) return
    if (!register) return

    const openedAt = new Date(register.opened_at).getTime()
    const hoursOpen = (Date.now() - openedAt) / (1000 * 60 * 60)
    if (hoursOpen <= 24) return

    fired.current = true

    // In-app toast (always works)
    toast.warning("Caja abierta por más de 24 horas", {
      description: "Se recomienda cerrar la caja actual y abrir una nueva.",
      duration: 10000,
    })

    // Native OS notification (Tauri only)
    if (isTauri()) {
      import("@tauri-apps/plugin-notification").then(({ isPermissionGranted, requestPermission, sendNotification }) => {
        const notify = async () => {
          const granted = await isPermissionGranted()
          if (!granted) {
            const result = await requestPermission()
            if (result !== "granted") return
          }
          sendNotification({
            title: "RestoPro — Caja vencida",
            body: "La caja lleva más de 24 horas abierta. Se recomienda cerrarla.",
          })
        }
        notify().catch(() => {})
      }).catch(() => {})
    }
  }, [register])
}
