// src/components/Skeleton.jsx

export function SkeletonBlock({ className = '' }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/80 ${className}`} aria-hidden="true" />;
}

export function TableSkeletonRows({ rows = 4, columns = 5 }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <tr key={rowIdx}>
          {Array.from({ length: columns }).map((__, colIdx) => (
            <td key={colIdx} className="py-4 px-4">
              <SkeletonBlock
                className={`h-3.5 ${colIdx === 0 ? 'w-28' : colIdx === columns - 1 ? 'w-20 ml-auto' : 'w-24'}`}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function KpiSkeletonGrid({ count = 3, columnsClass = 'grid-cols-1 sm:grid-cols-3' }) {
  return (
    <div className={`grid ${columnsClass} gap-4`} aria-busy="true" aria-label="Cargando indicadores">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-3 w-24" />
            <SkeletonBlock className="h-9 w-9 rounded-xl" />
          </div>
          <SkeletonBlock className="h-8 w-16" />
          <SkeletonBlock className="h-2.5 w-32" />
        </div>
      ))}
    </div>
  );
}
