import { useEffect, useMemo, useState } from 'react';

const SVG_WIDTH = 720;
const SVG_HEIGHT = 330;
const NODE_RADIUS = 24;

function computeNodePositions(nodos, aristas) {
  if (!nodos.length) return new Map();

  const degreeMap = new Map(nodos.map((n) => [n.id, 0]));
  for (const arista of aristas) {
    degreeMap.set(arista.origenId, (degreeMap.get(arista.origenId) || 0) + 1);
    degreeMap.set(arista.destinoId, (degreeMap.get(arista.destinoId) || 0) + 1);
  }

  const hubNode =
    nodos.find((n) => String(n.nombre || '').toLowerCase().includes('general')) ||
    [...nodos].sort((a, b) => (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0))[0];

  const positions = new Map();
  const centerX = SVG_WIDTH / 2;
  const centerY = SVG_HEIGHT / 2;

  if (nodos.length === 1) {
    positions.set(nodos[0].id, { x: centerX, y: centerY });
    return positions;
  }

  positions.set(hubNode.id, { x: centerX, y: centerY });
  const outerNodes = nodos.filter((n) => n.id !== hubNode.id);
  const radiusX = Math.min(245, 165 + outerNodes.length * 14);
  const radiusY = Math.min(115, 90 + outerNodes.length * 4);

  outerNodes.forEach((node, idx) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * idx) / outerNodes.length;
    positions.set(node.id, {
      x: centerX + Math.cos(angle) * radiusX,
      y: centerY + Math.sin(angle) * radiusY,
    });
  });

  return positions;
}

function truncateLabel(text, max = 18) {
  const safe = String(text || '');
  return safe.length > max ? `${safe.slice(0, max - 1)}…` : safe;
}

export default function SpecialtyGraphVisualizer({
  nodos = [],
  aristas = [],
  ruta = [],
  origenId = '',
  destinoId = '',
  selectedId = '',
  onSelectNode,
}) {
  const [animStep, setAnimStep] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);

  const routeIds = useMemo(() => (Array.isArray(ruta) ? ruta.map((r) => r.id) : []), [ruta]);

  useEffect(() => {
    if (routeIds.length <= 1) {
      setAnimStep(routeIds.length);
      return;
    }

    setAnimStep(1);
    const interval = window.setInterval(() => {
      setAnimStep((prev) => {
        if (prev >= routeIds.length) {
          window.clearInterval(interval);
          return prev;
        }
        return prev + 1;
      });
    }, 480);

    return () => window.clearInterval(interval);
  }, [routeIds, replayNonce]);

  const positions = useMemo(() => computeNodePositions(nodos, aristas), [nodos, aristas]);

  const visibleRouteIds = routeIds.slice(0, animStep);
  const activeEdges = useMemo(() => {
    const set = new Set();
    for (let i = 0; i < visibleRouteIds.length - 1; i++) {
      const a = visibleRouteIds[i];
      const b = visibleRouteIds[i + 1];
      set.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
    }
    return set;
  }, [visibleRouteIds]);

  const directedSegments = useMemo(() => {
    const list = [];
    for (let i = 0; i < visibleRouteIds.length - 1; i++) {
      const from = positions.get(visibleRouteIds[i]);
      const to = positions.get(visibleRouteIds[i + 1]);
      if (!from || !to) continue;

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy) || 1;
      const padStart = NODE_RADIUS + 4;
      const padEnd = NODE_RADIUS + 10;

      list.push({
        key: `${visibleRouteIds[i]}-${visibleRouteIds[i + 1]}`,
        x1: from.x + (dx / dist) * padStart,
        y1: from.y + (dy / dist) * padStart,
        x2: to.x - (dx / dist) * padEnd,
        y2: to.y - (dy / dist) * padEnd,
      });
    }
    return list;
  }, [visibleRouteIds, positions]);

  if (!nodos.length) {
    return null;
  }

  const parsedOrigen = origenId ? Number(origenId) : null;
  const parsedDestino = destinoId ? Number(destinoId) : null;
  const parsedSelected = selectedId ? Number(selectedId) : null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#006591] text-[19px]" aria-hidden="true">
            hub
          </span>
          <span className="text-xs font-extrabold text-slate-800">
            Mapa Interactivo del Grafo de Especialidades (BFS)
          </span>
          <span className="text-[11px] font-mono text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full tabular-nums">
            {nodos.length} nodos · {aristas.length} aristas
          </span>
        </div>

        {routeIds.length >= 2 && (
          <button
            type="button"
            onClick={() => setReplayNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-[#006591] hover:text-[#006591] text-[11px] font-bold text-slate-700 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              replay
            </span>
            Repetir recorrido BFS
          </button>
        )}
      </div>

      <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-200/90">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-full min-w-[540px] h-auto block select-none"
          role="img"
          aria-label="Grafo visual de especialidades clinicas y ruta mas corta BFS"
        >
          <defs>
            <pattern id="clinitech-graph-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="#e2e8f0" />
            </pattern>
            <marker
              id="bfs-arrowhead"
              markerWidth="8"
              markerHeight="8"
              refX="6"
              refY="4"
              orient="auto"
            >
              <path d="M0,0 L8,4 L0,8 Z" fill="#006591" />
            </marker>
          </defs>

          <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#clinitech-graph-grid)" />

          {/* Aristas base del grafo */}
          {aristas.map((arista) => {
            const p1 = positions.get(arista.origenId);
            const p2 = positions.get(arista.destinoId);
            if (!p1 || !p2) return null;

            const edgeKey = `${Math.min(arista.origenId, arista.destinoId)}-${Math.max(arista.origenId, arista.destinoId)}`;
            const isActive = activeEdges.has(edgeKey);
            const isConnectedToSelected =
              parsedSelected !== null &&
              (arista.origenId === parsedSelected || arista.destinoId === parsedSelected);

            return (
              <line
                key={edgeKey}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={isActive ? '#bae6fd' : isConnectedToSelected ? '#38bdf8' : '#cbd5e1'}
                strokeWidth={isActive ? 5 : isConnectedToSelected ? 2.5 : 1.75}
                strokeDasharray={isActive ? undefined : '4 4'}
              />
            );
          })}

          {/* Segmentos dirigidos animados de la ruta BFS */}
          {directedSegments.map((seg) => (
            <line
              key={seg.key}
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke="#006591"
              strokeWidth={3.5}
              strokeLinecap="round"
              markerEnd="url(#bfs-arrowhead)"
            />
          ))}

          {/* Nodos de especialidades */}
          {nodos.map((node) => {
            const pos = positions.get(node.id);
            if (!pos) return null;

            const routeIdx = visibleRouteIds.indexOf(node.id);
            const inRoute = routeIdx !== -1;
            const isOrigin = parsedOrigen === node.id || (inRoute && routeIdx === 0);
            const isDestination =
              parsedDestino === node.id ||
              (inRoute && routeIds.length > 1 && routeIdx === routeIds.length - 1);
            const isSelected = parsedSelected === node.id;

            let fill = '#ffffff';
            let stroke = '#94a3b8';
            let textColor = '#0f172a';
            let strokeWidth = 2;

            if (isDestination) {
              fill = '#059669';
              stroke = '#047857';
              textColor = '#ffffff';
              strokeWidth = 3;
            } else if (isOrigin) {
              fill = '#006591';
              stroke = '#004d70';
              textColor = '#ffffff';
              strokeWidth = 3;
            } else if (inRoute) {
              fill = '#0284c7';
              stroke = '#006591';
              textColor = '#ffffff';
              strokeWidth = 2.5;
            } else if (isSelected) {
              fill = '#e0f2fe';
              stroke = '#006591';
              textColor = '#004d70';
              strokeWidth = 2.5;
            }

            const labelY = pos.y > SVG_HEIGHT / 2 + 40 ? pos.y + NODE_RADIUS + 16 : pos.y - NODE_RADIUS - 10;

            return (
              <g
                key={node.id}
                onClick={() => onSelectNode?.(node.id)}
                className="cursor-pointer transition-opacity hover:opacity-90"
                role="button"
                tabIndex={0}
                aria-label={`Seleccionar especialidad ${node.nombre}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectNode?.(node.id);
                  }
                }}
              >
                {(isOrigin || isDestination || inRoute) && (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={NODE_RADIUS + 6}
                    fill={isDestination ? 'rgba(5, 150, 105, 0.14)' : 'rgba(0, 101, 145, 0.14)'}
                  />
                )}

                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={NODE_RADIUS}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                />

                <text
                  x={pos.x}
                  y={pos.y + 4}
                  textAnchor="middle"
                  fill={textColor}
                  fontSize="11"
                  fontWeight="800"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {inRoute ? `#${routeIdx + 1}` : `E${node.id}`}
                </text>

                <rect
                  x={pos.x - 62}
                  y={labelY - 11}
                  width={124}
                  height={16}
                  rx={6}
                  fill="rgba(255,255,255,0.92)"
                />
                <text
                  x={pos.x}
                  y={labelY}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="11"
                  fontWeight={inRoute || isOrigin || isDestination ? '800' : '600'}
                >
                  {truncateLabel(node.nombre)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Leyenda y guía interactiva */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#006591]" />
            Origen
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0284c7]" />
            Paso intermedio
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#059669]" />
            Destino
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-slate-400" />
            Conexión directa
          </span>
        </div>
        <span className="text-slate-500">
          Haz clic en dos nodos para elegir origen y destino
        </span>
      </div>
    </div>
  );
}
