declare global {
  interface Window {
    __TAURI__?: {
      core?: {
        invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>
      }
    }
  }
}

function getInvoke() {
  const invoke = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : undefined
  if (!invoke) throw new Error("Tauri no está disponible")
  return invoke
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI__" in window
}

export async function saveFileWithDialog(fileBytes: Uint8Array, suggestedName: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const path = await getInvoke()<string>("save_excel_file", {
      fileBytes: Array.from(fileBytes),
      suggestedName,
    })
    return path
  } catch (e) {
    const msg = String(e)
    if (msg.includes("Guardado cancelado") || msg.includes("cancelled") || msg.includes("canceled")) {
      return null // user cancelled
    }
    throw e
  }
}