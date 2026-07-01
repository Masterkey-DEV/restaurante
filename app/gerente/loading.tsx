export default function GerenteLoading() {
  return (
    <div className="p-6 space-y-6 animate-pulse">
      <div className="h-8 w-64 bg-muted rounded" />
      <div className="flex gap-2 flex-wrap">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-10 w-28 bg-muted rounded-lg" />
        ))}
      </div>
      <div className="h-[60vh] bg-muted/50 rounded-xl" />
    </div>
  )
}
