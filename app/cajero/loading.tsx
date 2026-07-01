export default function CajeroLoading() {
  return (
    <div className="p-4 h-[calc(100vh-4rem)] animate-pulse">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-full">
        <div className="lg:col-span-2 space-y-4">
          <div className="h-10 bg-muted rounded-lg" />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="aspect-square bg-muted rounded-xl" />
            ))}
          </div>
        </div>
        <div className="bg-muted/50 rounded-xl" />
      </div>
    </div>
  )
}
