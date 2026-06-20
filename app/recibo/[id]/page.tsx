import { Suspense } from "react"
import ReciboContent from "./recibo-content"

export function generateStaticParams() {
  return [{ id: "placeholder" }]
}

export default function ReciboPage() {
  return (
    <Suspense fallback={
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-muted-foreground text-sm">Cargando...</div>
    }>
      <ReciboContent />
    </Suspense>
  )
}