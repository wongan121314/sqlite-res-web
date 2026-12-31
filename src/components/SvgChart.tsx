/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';

export type ChartType =
  | 'bar'
  | 'line'
  | 'pie'
  | 'doughnut'
  | 'area'
  | 'scatter'
  | 'bubble'
  | 'radar'
  | 'polar'
  | 'heatmap'
  | 'boxplot';
export type ChartAgg = 'count' | 'sum' | 'avg' | 'min' | 'max';

export interface ChartPoint {
  label: string;
  value: number;
  group: string;
}

export interface ScatterPoint {
  x: number;
  y: number;
  r?: number;
  label: string;
  group: string;
}

export interface BoxStat {
  label: string;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  count: number;
}

export const COLOR_PALETTES: Record<string, string[]> = {
  fieldbase: ['#2c4c86', '#1d6b66', '#c2801a', '#a63a3a', '#6b3e82', '#3a7d52'],
  ocean: ['#1d4e89', '#007ea7', '#00a896', '#4ea8de', '#5e60ce', '#74c69d'],
  earth: ['#5f6f52', '#a98467', '#b5654d', '#d4a373', '#6c584c', '#8f9b78'],
  warm: ['#9e2f2f', '#c95d28', '#d8973c', '#5c4d7d', '#2c4c86', '#3d7a64'],
};

interface SvgChartProps {
  chartType: ChartType;
  points: ChartPoint[];
  scatterPoints: ScatterPoint[];
  boxStats?: BoxStat[];
  seriesNames: string[];
  xLabel?: string;
  yLabel?: string;
  palette?: string;
  customColor?: string;
  showLegend?: boolean;
  showValues?: boolean;
  height?: number;
  svgId?: string;
  onPointClick?: (info: { label: string; group?: string; value: number }) => void;
  activeLabel?: string | null;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

function niceMax(val: number): number {
  if (val <= 0) return 10;
  const pow = Math.pow(10, Math.floor(Math.log10(val)));
  const frac = val / pow;
  const mult = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  return mult * pow;
}

function truncateLabel(s: string, max = 14): string {
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

export function SvgChart({
  chartType,
  points,
  scatterPoints,
  boxStats = [],
  seriesNames,
  xLabel,
  yLabel,
  palette = 'fieldbase',
  customColor,
  showLegend = true,
  showValues = false,
  height = 290,
  svgId,
  onPointClick,
  activeLabel,
}: SvgChartProps) {
  const [hoverInfo, setHoverInfo] = useState<{ text: string; x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const svgElRef = useRef<SVGSVGElement | null>(null);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  panRef.current = pan;
  zoomRef.current = zoom;

  const colors = useMemo(() => {
    const base = COLOR_PALETTES[palette] || COLOR_PALETTES.fieldbase;
    if (customColor && /^#[0-9a-fA-F]{6}$/.test(customColor)) {
      return [customColor, ...base.filter((c) => c.toLowerCase() !== customColor.toLowerCase())];
    }
    return base;
  }, [palette, customColor]);

  const width = 680;
  const padL = 58;
  const padR = 24;
  const padT = 22;
  const padB = xLabel ? 62 : 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const isEmpty =
    chartType === 'scatter' || chartType === 'bubble'
      ? scatterPoints.length === 0
      : chartType === 'boxplot'
      ? boxStats.length === 0
      : points.length === 0;

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    points.forEach((p) => {
      if (!seen.has(p.label)) {
        seen.add(p.label);
        out.push(p.label);
      }
    });
    return out;
  }, [points]);

  if (isEmpty) {
    return (
      <div
        className="w-full flex items-center justify-center rounded border border-dashed border-[#cbc6bc] bg-[#faf9f5] text-xs text-[#5b6270]"
        style={{ height }}
      >
        No matching data points for this chart configuration.
      </div>
    );
  }

  const clampPan = (x: number, y: number, z: number) => {
    const el = viewportRef.current;
    const w = el?.clientWidth || 320;
    const h = el?.clientHeight || 220;
    const maxX = Math.max(40, (w * Math.max(z - 1, 0)) / 2 + 48);
    const maxY = Math.max(40, (h * Math.max(z - 1, 0)) / 2 + 48);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const applyTransformNow = (x: number, y: number, z: number) => {
    const svg = svgElRef.current;
    if (svg) {
      svg.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${z})`;
    }
  };

  const adjustZoom = (delta: number) => {
    const next = Math.max(1, Math.min(4, Number((zoomRef.current + delta).toFixed(2))));
    zoomRef.current = next;
    setZoom(next);
    if (next <= 1) {
      panRef.current = { x: 0, y: 0 };
      setPan({ x: 0, y: 0 });
    } else {
      const clamped = clampPan(panRef.current.x, panRef.current.y, next);
      panRef.current = clamped;
      setPan(clamped);
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      if (dragRef.current) {
        dragRef.current = null;
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        setPan({ ...panRef.current });
      }
      setIsDragging(false);
    } else if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      dragRef.current = {
        startX: remaining.x,
        startY: remaining.y,
        origX: panRef.current.x,
        origY: panRef.current.y,
      };
    }
  };

  return (
    <div className="w-full space-y-2 relative group">
      {/* Zoom / Pan Toolbar */}
      <div className="flex items-center justify-between gap-2 print:hidden">
        <span className="text-[10.5px] text-[var(--text-faint)] sm:hidden">
          {zoom > 1 ? 'Drag to pan · Pinch to zoom' : 'Pinch or tap + to zoom'}
        </span>
        <div className="ml-auto inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden text-[11px]">
          <button
            type="button"
            disabled={zoom <= 1}
            onClick={() => adjustZoom(-0.5)}
            title="Zoom out"
            aria-label="Zoom out chart"
            className="h-7 w-7 sm:h-6 sm:w-6 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          </button>
          <span className="px-1.5 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums min-w-[42px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={zoom >= 4}
            onClick={() => adjustZoom(0.5)}
            title="Zoom in"
            aria-label="Zoom in chart"
            className="h-7 w-7 sm:h-6 sm:w-6 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          </button>
          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={() => {
                zoomRef.current = 1;
                panRef.current = { x: 0, y: 0 };
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Reset zoom and pan"
              aria-label="Reset chart view"
              className="h-7 w-7 sm:h-6 sm:w-6 flex items-center justify-center border-l border-[var(--border-default)] text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`w-full overflow-hidden rounded-lg select-none ${
          zoom > 1 ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-pan-y'
        }`}
        style={{ overscrollBehavior: zoom > 1 ? 'contain' : 'auto' }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
          }
        }}
        onPointerDown={(e) => {
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointersRef.current.size === 2) {
            const pts = Array.from(pointersRef.current.values());
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            pinchRef.current = { startDist: dist || 1, startZoom: zoomRef.current };
            dragRef.current = null;
            setIsDragging(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            return;
          }
          if (zoomRef.current <= 1) return;
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: panRef.current.x,
            origY: panRef.current.y,
          };
          setIsDragging(true);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        onPointerMove={(e) => {
          if (!pointersRef.current.has(e.pointerId)) return;
          pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

          if (pointersRef.current.size === 2 && pinchRef.current) {
            const pts = Array.from(pointersRef.current.values());
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const rawZoom = pinchRef.current.startZoom * (dist / pinchRef.current.startDist);
            const nextZoom = Math.max(1, Math.min(4, Number(rawZoom.toFixed(2))));
            zoomRef.current = nextZoom;
            const nextPan =
              nextZoom <= 1
                ? { x: 0, y: 0 }
                : clampPan(panRef.current.x, panRef.current.y, nextZoom);
            panRef.current = nextPan;
            if (rafRef.current === null) {
              rafRef.current = requestAnimationFrame(() => {
                rafRef.current = null;
                applyTransformNow(panRef.current.x, panRef.current.y, zoomRef.current);
                setZoom(zoomRef.current);
              });
            }
            return;
          }

          if (!dragRef.current || zoomRef.current <= 1) return;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          const nextPan = clampPan(
            dragRef.current.origX + dx,
            dragRef.current.origY + dy,
            zoomRef.current
          );
          panRef.current = nextPan;
          if (rafRef.current === null) {
            rafRef.current = requestAnimationFrame(() => {
              rafRef.current = null;
              applyTransformNow(panRef.current.x, panRef.current.y, zoomRef.current);
            });
          }
        }}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onLostPointerCapture={endPointer}
        onPointerLeave={() => {
          setHoverInfo(null);
        }}
      >
        <svg
          ref={svgElRef}
          id={svgId}
          viewBox={`0 0 ${width} ${height}`}
          className={`w-full h-auto block select-none ${isDragging ? '' : 'transition-transform duration-150 ease-out'}`}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            willChange: zoom > 1 || isDragging ? 'transform' : 'auto',
          }}
          role="img"
          aria-label={`${chartType} chart`}
          onMouseLeave={() => setHoverInfo(null)}
        >
          {chartType === 'radar' ? (
            (() => {
              const rawMax = Math.max(...points.map((p) => (Number.isFinite(p.value) ? Math.max(0, p.value) : 0)), 0);
              const yMax = niceMax(rawMax > 0 ? rawMax : 10);
              const ticks = 4;
              const activeSeries = seriesNames.length ? seriesNames : ['Series 1'];
              const lookup = new Map<string, number>();
              points.forEach((p) => lookup.set(`${p.label}|||${p.group}`, p.value));

              const cx = width / 2;
              const cy = (height - 24) / 2 + 12;
              const r = Math.min(cx - 85, cy - 42, 108);
              const N = categories.length || 1;

              return (
                <g>
                  {Array.from({ length: ticks }).map((_, level) => {
                    const levFrac = (level + 1) / ticks;
                    const levR = r * levFrac;
                    if (N < 3) {
                      return (
                        <g key={`grid-${level}`}>
                          <circle cx={cx} cy={cy} r={levR} fill="none" stroke="#ebe8e0" strokeWidth="1" />
                          <text x={cx + 4} y={cy - levR + 12} fontSize="9" fill="#5b6270">
                            {fmtNum(yMax * levFrac)}
                          </text>
                        </g>
                      );
                    }
                    const pts = categories
                      .map((_, i) => {
                        const angle = (i * 2 * Math.PI) / N - Math.PI / 2;
                        return `${cx + levR * Math.cos(angle)},${cy + levR * Math.sin(angle)}`;
                      })
                      .join(' ');
                    return (
                      <g key={`grid-${level}`}>
                        <polygon points={pts} fill="none" stroke="#ebe8e0" strokeWidth="1" />
                        <text x={cx + 4} y={cy - levR + 12} fontSize="9" fill="#5b6270">
                          {fmtNum(yMax * levFrac)}
                        </text>
                      </g>
                    );
                  })}
                  {categories.map((cat, i) => {
                    const angle = (i * 2 * Math.PI) / N - Math.PI / 2;
                    const x2 = cx + r * Math.cos(angle);
                    const y2 = cy + r * Math.sin(angle);
                    const labelDist = r + 18;
                    const lx = cx + labelDist * Math.cos(angle);
                    const ly = cy + labelDist * Math.sin(angle);
                    const textAnchor =
                      Math.abs(Math.cos(angle)) < 0.2 ? 'middle' : Math.cos(angle) > 0 ? 'start' : 'end';
                    return (
                      <g key={`axis-${i}`}>
                        <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#cbc6bc" strokeWidth="1" strokeDasharray="3,3" />
                        <text x={lx} y={ly + 4} textAnchor={textAnchor} fontSize="10" fontWeight="600" fill="#181c23">
                          {truncateLabel(cat, 14)}
                        </text>
                      </g>
                    );
                  })}
                  {activeSeries.map((sn, si) => {
                    const color = colors[si % colors.length];
                    const coords = categories.map((cat, i) => {
                      const val = lookup.get(`${cat}|||${sn}`) || 0;
                      const frac = Math.max(0, Math.min(1, val / yMax));
                      const angle = (i * 2 * Math.PI) / N - Math.PI / 2;
                      const x = cx + r * frac * Math.cos(angle);
                      const y = cy + r * frac * Math.sin(angle);
                      return { x, y, val, cat };
                    });
                    const polyPts = coords.map((c) => `${c.x},${c.y}`).join(' ');
                    return (
                      <g key={`radar-series-${sn}`}>
                        {N >= 3 ? (
                          <polygon points={polyPts} fill={color} fillOpacity={0.24} stroke={color} strokeWidth="2.2" />
                        ) : N === 2 ? (
                          <line
                            x1={coords[0].x}
                            y1={coords[0].y}
                            x2={coords[1].x}
                            y2={coords[1].y}
                            stroke={color}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                          />
                        ) : (
                          <line
                            x1={cx}
                            y1={cy}
                            x2={coords[0].x}
                            y2={coords[0].y}
                            stroke={color}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                          />
                        )}
                        {coords.map((c, idx) => (
                          <g key={idx}>
                            <circle
                              cx={c.x}
                              cy={c.y}
                              r={activeLabel === c.cat ? 6 : 4.2}
                              fill={color}
                              fillOpacity={activeLabel && activeLabel !== c.cat ? 0.35 : 1}
                              stroke="#ffffff"
                              strokeWidth="1.5"
                              className="cursor-pointer"
                              onClick={(e) => {
                                if (onPointClick) {
                                  e.stopPropagation();
                                  onPointClick({ label: c.cat, group: sn, value: c.val });
                                }
                              }}
                              onMouseMove={(e) => {
                                const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                                if (!rect) return;
                                setHoverInfo({
                                  text: `${c.cat}${activeSeries.length > 1 ? ` · ${sn}` : ''}: ${fmtNum(c.val)}`,
                                  x: e.clientX - rect.left,
                                  y: e.clientY - rect.top,
                                });
                              }}
                            />
                            {showValues && (
                              <text
                                x={c.x}
                                y={c.y - 8}
                                textAnchor="middle"
                                fontSize="9"
                                fontWeight="600"
                                fill="#181c23"
                              >
                                {fmtNum(c.val)}
                              </text>
                            )}
                          </g>
                        ))}
                      </g>
                    );
                  })}
                </g>
              );
            })()
          ) : chartType === 'pie' || chartType === 'doughnut' ? (
            (() => {
              const totals = new Map<string, number>();
              points.forEach((p) => {
                totals.set(p.label, (totals.get(p.label) || 0) + Math.max(0, p.value));
              });
              const entries = Array.from(totals.entries());
              const grand = entries.reduce((a, b) => a + b[1], 0) || 1;
              const cx = width * 0.36;
              const cy = height * 0.5;
              const r = Math.min(cx - 28, height * 0.41);
              let angle = -Math.PI / 2;
              const isDoughnut = chartType === 'doughnut';

              return (
                <g>
                  {entries.map(([lbl, val], idx) => {
                    const frac = val / grand;
                    const sliceAngle = frac * Math.PI * 2;
                    const end = angle + sliceAngle;
                    const x1 = cx + r * Math.cos(angle);
                    const y1 = cy + r * Math.sin(angle);
                    const x2 = cx + r * Math.cos(end);
                    const y2 = cy + r * Math.sin(end);
                    const largeArc = sliceAngle > Math.PI ? 1 : 0;
                    const mid = angle + sliceAngle / 2;
                    const color = colors[idx % colors.length];
                    const path =
                      entries.length === 1
                        ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                        : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
                    const lx = cx + r * (isDoughnut ? 0.78 : 0.62) * Math.cos(mid);
                    const ly = cy + r * (isDoughnut ? 0.78 : 0.62) * Math.sin(mid);
                    angle = end;
                    return (
                      <g key={`${lbl}-${idx}`}>
                        <path
                          d={path}
                          fill={color}
                          fillOpacity={activeLabel && activeLabel !== lbl ? 0.32 : 1}
                          stroke={activeLabel === lbl ? '#0f172a' : '#ffffff'}
                          strokeWidth={activeLabel === lbl ? 2.8 : 2}
                          className="cursor-pointer transition-opacity hover:opacity-85"
                          onClick={(e) => {
                            if (onPointClick) {
                              e.stopPropagation();
                              onPointClick({ label: lbl, value: val });
                            }
                          }}
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                            if (!rect) return;
                            setHoverInfo({
                              text: `${lbl}: ${fmtNum(val)} (${(frac * 100).toFixed(1)}%)`,
                              x: e.clientX - rect.left,
                              y: e.clientY - rect.top,
                            });
                          }}
                        />
                        {showValues && frac >= 0.07 && (
                          <text
                            x={lx}
                            y={ly}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize="10"
                            fontWeight="600"
                            fill="#ffffff"
                            pointerEvents="none"
                          >
                            {(frac * 100).toFixed(0)}%
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {isDoughnut && (
                    <>
                      <circle cx={cx} cy={cy} r={r * 0.56} fill="#ffffff" />
                      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="10" fill="#5b6270">
                        Total
                      </text>
                      <text
                        x={cx}
                        y={cy + 13}
                        textAnchor="middle"
                        fontSize="14"
                        fontWeight="700"
                        fill="#181c23"
                      >
                        {fmtNum(grand)}
                      </text>
                    </>
                  )}
                  {entries.slice(0, 9).map(([lbl, val], idx) => {
                    const frac = (val / grand) * 100;
                    const ly = 36 + idx * 24;
                    const lx = width * 0.66;
                    return (
                      <g key={`leg-${lbl}-${idx}`}>
                        <rect x={lx} y={ly - 7} width="10" height="10" rx="2" fill={colors[idx % colors.length]} />
                        <text x={lx + 16} y={ly + 1} fontSize="11" fill="#181c23">
                          {truncateLabel(lbl, 16)} ({fmtNum(val)} · {frac.toFixed(0)}%)
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()
          ) : chartType === 'polar' ? (
            (() => {
              const totals = new Map<string, number>();
              points.forEach((p) => {
                totals.set(p.label, (totals.get(p.label) || 0) + Math.max(0, p.value));
              });
              const entries = Array.from(totals.entries());
              const maxVal = Math.max(...entries.map((e) => e[1]), 1);
              const niceRMax = niceMax(maxVal);
              const cx = width * 0.36;
              const cy = height * 0.5;
              const maxR = Math.min(cx - 32, height * 0.42);
              const sliceAngle = (Math.PI * 2) / Math.max(1, entries.length);
              const rings = 4;

              return (
                <g>
                  {Array.from({ length: rings }).map((_, i) => {
                    const rr = ((i + 1) / rings) * maxR;
                    return (
                      <g key={`pr-${i}`}>
                        <circle cx={cx} cy={cy} r={rr} fill="none" stroke="#ebe8e0" strokeWidth="1" />
                        <text x={cx + 4} y={cy - rr + 11} fontSize="9" fill="#6b7280">
                          {fmtNum(((i + 1) / rings) * niceRMax)}
                        </text>
                      </g>
                    );
                  })}
                  {entries.map(([lbl, val], idx) => {
                    const start = -Math.PI / 2 + idx * sliceAngle;
                    const end = start + sliceAngle;
                    const r = Math.max(6, (val / niceRMax) * maxR);
                    const x1 = cx + r * Math.cos(start);
                    const y1 = cy + r * Math.sin(start);
                    const x2 = cx + r * Math.cos(end);
                    const y2 = cy + r * Math.sin(end);
                    const largeArc = sliceAngle > Math.PI ? 1 : 0;
                    const color = colors[idx % colors.length];
                    const path =
                      entries.length === 1
                        ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                        : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
                    const mid = start + sliceAngle / 2;
                    return (
                      <g key={`${lbl}-${idx}`}>
                        <path
                          d={path}
                          fill={color}
                          fillOpacity={activeLabel && activeLabel !== lbl ? 0.28 : 0.8}
                          stroke={activeLabel === lbl ? '#0f172a' : '#ffffff'}
                          strokeWidth={activeLabel === lbl ? 2.5 : 1.8}
                          className="cursor-pointer transition-opacity hover:opacity-100"
                          onClick={(e) => {
                            if (onPointClick) {
                              e.stopPropagation();
                              onPointClick({ label: lbl, value: val });
                            }
                          }}
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                            if (!rect) return;
                            setHoverInfo({
                              text: `${lbl}: ${fmtNum(val)}`,
                              x: e.clientX - rect.left,
                              y: e.clientY - rect.top,
                            });
                          }}
                        />
                        {showValues && r > 28 && (
                          <text
                            x={cx + r * 0.65 * Math.cos(mid)}
                            y={cy + r * 0.65 * Math.sin(mid)}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fontSize="9"
                            fontWeight="600"
                            fill="#ffffff"
                            pointerEvents="none"
                          >
                            {fmtNum(val)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {entries.slice(0, 9).map(([lbl, val], idx) => {
                    const ly = 36 + idx * 24;
                    const lx = width * 0.66;
                    return (
                      <g key={`pleg-${lbl}-${idx}`}>
                        <rect x={lx} y={ly - 7} width="10" height="10" rx="2" fill={colors[idx % colors.length]} />
                        <text x={lx + 16} y={ly + 1} fontSize="11" fill="#181c23">
                          {truncateLabel(lbl, 16)} ({fmtNum(val)})
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()
          ) : chartType === 'heatmap' ? (
            (() => {
              const activeSeries = seriesNames.length ? seriesNames : ['Value'];
              const lookup = new Map<string, number>();
              let minVal = Infinity;
              let maxVal = -Infinity;
              points.forEach((p) => {
                lookup.set(`${p.label}|||${p.group}`, p.value);
                if (Number.isFinite(p.value)) {
                  if (p.value < minVal) minVal = p.value;
                  if (p.value > maxVal) maxVal = p.value;
                }
              });
              if (!Number.isFinite(minVal)) minVal = 0;
              if (!Number.isFinite(maxVal)) maxVal = 1;
              const span = maxVal - minVal || 1;
              const rows = activeSeries;
              const cols = categories;
              const hmPadL = Math.max(82, padL);
              const hmW = width - hmPadL - padR;
              const hmH = Math.max(80, height - padT - 48);
              const cellW = hmW / Math.max(1, cols.length);
              const cellH = hmH / Math.max(1, rows.length);
              const baseColor = colors[0] || '#1d5ce0';

              return (
                <g>
                  {rows.map((rowName, ri) => (
                    <g key={`hm-r-${rowName}`}>
                      <text
                        x={hmPadL - 8}
                        y={padT + ri * cellH + cellH / 2 + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#374151"
                      >
                        {truncateLabel(rowName, 12)}
                      </text>
                      {cols.map((colName, ci) => {
                        const val = lookup.get(`${colName}|||${rowName}`) ?? 0;
                        const norm = Math.max(0.08, Math.min(1, (val - minVal) / span));
                        const x = hmPadL + ci * cellW;
                        const y = padT + ri * cellH;
                        return (
                          <g key={`hm-c-${ri}-${ci}`}>
                            <rect
                              x={x + 1}
                              y={y + 1}
                              width={Math.max(4, cellW - 2)}
                              height={Math.max(4, cellH - 2)}
                              rx="3"
                              fill={baseColor}
                              fillOpacity={norm}
                              className="cursor-pointer transition-opacity hover:stroke-[#111827] hover:stroke-1"
                              onMouseMove={(e) => {
                                const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                                if (!rect) return;
                                setHoverInfo({
                                  text: `${colName} · ${rowName}: ${fmtNum(val)}`,
                                  x: e.clientX - rect.left,
                                  y: e.clientY - rect.top,
                                });
                              }}
                            />
                            {showValues && cellW > 26 && cellH > 18 && (
                              <text
                                x={x + cellW / 2}
                                y={y + cellH / 2 + 3}
                                textAnchor="middle"
                                fontSize="9.5"
                                fontWeight="600"
                                fill={norm > 0.58 ? '#ffffff' : '#111827'}
                                pointerEvents="none"
                              >
                                {fmtNum(val)}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  ))}
                  {cols.map((colName, ci) => (
                    <text
                      key={`hm-x-${ci}`}
                      x={hmPadL + ci * cellW + cellW / 2}
                      y={padT + hmH + 16}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#5b6270"
                    >
                      {truncateLabel(colName, 10)}
                    </text>
                  ))}
                  {/* Color scale legend */}
                  <g>
                    <text x={hmPadL} y={height - 10} fontSize="9.5" fill="#6b7280">
                      Low ({fmtNum(minVal)})
                    </text>
                    {[0.12, 0.3, 0.5, 0.72, 0.95].map((op, i) => (
                      <rect
                        key={i}
                        x={hmPadL + 74 + i * 18}
                        y={height - 19}
                        width="16"
                        height="10"
                        rx="1.5"
                        fill={baseColor}
                        fillOpacity={op}
                      />
                    ))}
                    <text x={hmPadL + 170} y={height - 10} fontSize="9.5" fill="#6b7280">
                      High ({fmtNum(maxVal)})
                    </text>
                  </g>
                </g>
              );
            })()
          ) : chartType === 'boxplot' ? (
            (() => {
              const allMin = Math.min(...boxStats.map((b) => b.min));
              const allMax = Math.max(...boxStats.map((b) => b.max));
              const yMin = allMin >= 0 ? 0 : allMin * 1.08;
              const yMax = niceMax(allMax > yMin ? allMax : yMin + 10);
              const span = yMax - yMin || 1;
              const ticks = 4;
              const slotW = plotW / Math.max(1, boxStats.length);
              const boxW = Math.min(48, slotW * 0.54);
              const toY = (v: number) => padT + plotH - ((v - yMin) / span) * plotH;

              return (
                <g>
                  {Array.from({ length: ticks + 1 }).map((_, i) => {
                    const v = yMin + (i / ticks) * span;
                    const y = toY(v);
                    return (
                      <g key={`bp-t-${i}`}>
                        <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#ebe8e0" strokeWidth="1" />
                        <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#5b6270">
                          {fmtNum(v)}
                        </text>
                      </g>
                    );
                  })}
                  <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#cbc6bc" />
                  <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#cbc6bc" />
                  {boxStats.map((b, idx) => {
                    const cx = padL + idx * slotW + slotW / 2;
                    const yMinPx = toY(b.min);
                    const yQ1Px = toY(b.q1);
                    const yMedPx = toY(b.median);
                    const yQ3Px = toY(b.q3);
                    const yMaxPx = toY(b.max);
                    const color = colors[idx % colors.length];
                    const boxH = Math.max(2, yQ1Px - yQ3Px);
                    return (
                      <g
                        key={`bp-${b.label}-${idx}`}
                        className="cursor-pointer"
                        onMouseMove={(e) => {
                          const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                          if (!rect) return;
                          setHoverInfo({
                            text: `${b.label} (n=${b.count}) · min ${fmtNum(b.min)} | Q1 ${fmtNum(b.q1)} | med ${fmtNum(b.median)} | Q3 ${fmtNum(b.q3)} | max ${fmtNum(b.max)}`,
                            x: e.clientX - rect.left,
                            y: e.clientY - rect.top,
                          });
                        }}
                      >
                        {/* Whisker vertical line */}
                        <line x1={cx} y1={yMaxPx} x2={cx} y2={yMinPx} stroke={color} strokeWidth="2" />
                        {/* Caps */}
                        <line x1={cx - boxW * 0.35} y1={yMaxPx} x2={cx + boxW * 0.35} y2={yMaxPx} stroke={color} strokeWidth="2" />
                        <line x1={cx - boxW * 0.35} y1={yMinPx} x2={cx + boxW * 0.35} y2={yMinPx} stroke={color} strokeWidth="2" />
                        {/* IQR Box */}
                        <rect
                          x={cx - boxW / 2}
                          y={yQ3Px}
                          width={boxW}
                          height={boxH}
                          rx="3"
                          fill={color}
                          fillOpacity={0.28}
                          stroke={color}
                          strokeWidth="2"
                        />
                        {/* Median line */}
                        <line
                          x1={cx - boxW / 2}
                          y1={yMedPx}
                          x2={cx + boxW / 2}
                          y2={yMedPx}
                          stroke={color}
                          strokeWidth="2.8"
                        />
                        {showValues && (
                          <text x={cx} y={yMaxPx - 6} textAnchor="middle" fontSize="9" fontWeight="600" fill="#181c23">
                            med {fmtNum(b.median)}
                          </text>
                        )}
                        <text x={cx} y={padT + plotH + 16} textAnchor="middle" fontSize="10" fill="#5b6270">
                          {truncateLabel(b.label, 11)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })()
          ) : chartType === 'scatter' || chartType === 'bubble' ? (
            (() => {
              const xs = scatterPoints.map((p) => p.x);
              const ys = scatterPoints.map((p) => p.y);
              const rs = scatterPoints.map((p) => (p.r !== undefined && Number.isFinite(p.r) ? Math.abs(p.r) : 1));
              const minR = Math.min(...rs, 0);
              const maxR = Math.max(...rs, 1);
              const spanR = maxR - minR || 1;
              const minX = Math.min(...xs);
              const maxX = Math.max(...xs);
              const minY = Math.min(...ys);
              const maxY = Math.max(...ys);
              const spanX = maxX - minX || 1;
              const spanY = maxY - minY || 1;
              const ticks = 4;

              return (
                <g>
                  {Array.from({ length: ticks + 1 }).map((_, i) => {
                    const ty = padT + plotH - (i / ticks) * plotH;
                    const tv = minY + (i / ticks) * spanY;
                    const tx = padL + (i / ticks) * plotW;
                    const tvx = minX + (i / ticks) * spanX;
                    return (
                      <g key={i}>
                        <line x1={padL} y1={ty} x2={padL + plotW} y2={ty} stroke="#ebe8e0" strokeWidth="1" />
                        <text x={padL - 8} y={ty + 3} textAnchor="end" fontSize="10" fill="#5b6270">
                          {fmtNum(tv)}
                        </text>
                        <line x1={tx} y1={padT} x2={tx} y2={padT + plotH} stroke="#f3f1eb" strokeWidth="1" />
                        <text x={tx} y={padT + plotH + 16} textAnchor="middle" fontSize="10" fill="#5b6270">
                          {fmtNum(tvx)}
                        </text>
                      </g>
                    );
                  })}
                  <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#cbc6bc" />
                  <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#cbc6bc" />
                  {scatterPoints.map((pt, idx) => {
                    const sIdx = Math.max(0, seriesNames.indexOf(pt.group));
                    const cx = padL + ((pt.x - minX) / spanX) * plotW;
                    const cy = padT + plotH - ((pt.y - minY) / spanY) * plotH;
                    const color = colors[sIdx % colors.length];
                    const bubbleRadius =
                      chartType === 'bubble'
                        ? 7 + (((Math.abs(pt.r ?? pt.y) - minR) / spanR) * 20)
                        : 5;
                    return (
                      <g key={idx}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={bubbleRadius}
                          fill={color}
                          fillOpacity={chartType === 'bubble' ? 0.56 : 0.82}
                          stroke={chartType === 'bubble' ? color : '#ffffff'}
                          strokeWidth={1.4}
                          className="cursor-pointer"
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                            if (!rect) return;
                            setHoverInfo({
                              text:
                                chartType === 'bubble'
                                  ? `${pt.label || pt.group} · (${fmtNum(pt.x)}, ${fmtNum(pt.y)}${pt.r !== undefined ? `, size ${fmtNum(pt.r)}` : ''})`
                                  : `${pt.group} · (${fmtNum(pt.x)}, ${fmtNum(pt.y)})`,
                              x: e.clientX - rect.left,
                              y: e.clientY - rect.top,
                            });
                          }}
                        />
                        {showValues && chartType === 'bubble' && bubbleRadius >= 11 && (
                          <text x={cx} y={cy + 3} textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#181c23" pointerEvents="none">
                            {truncateLabel(pt.label, 8)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {yLabel && (
                    <text
                      x={15}
                      y={padT + plotH / 2}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#5b6270"
                      transform={`rotate(-90 15 ${padT + plotH / 2})`}
                    >
                      {yLabel}
                    </text>
                  )}
                  {xLabel && (
                    <text x={padL + plotW / 2} y={height - 10} textAnchor="middle" fontSize="11" fill="#5b6270">
                      {xLabel}
                    </text>
                  )}
                </g>
              );
            })()
          ) : (
            (() => {
              const rawMax = Math.max(...points.map((p) => p.value), 0);
              const yMax = niceMax(rawMax);
              const ticks = 4;
              const lookup = new Map<string, number>();
              points.forEach((p) => lookup.set(`${p.label}|||${p.group}`, p.value));
              const slotW = plotW / Math.max(1, categories.length);
              const activeSeries = seriesNames.length ? seriesNames : ['Series 1'];
              const maxBarW = Math.min(48, (slotW * 0.72) / Math.max(1, activeSeries.length));
              const showEveryX = categories.length > 12 ? Math.ceil(categories.length / 10) : 1;

              return (
                <g>
                  {/* Gridlines & Y ticks */}
                  {Array.from({ length: ticks + 1 }).map((_, i) => {
                    const y = padT + plotH - (i / ticks) * plotH;
                    const v = (i / ticks) * yMax;
                    return (
                      <g key={i}>
                        <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="#ebe8e0" strokeWidth="1" />
                        <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#5b6270">
                          {fmtNum(v)}
                        </text>
                      </g>
                    );
                  })}
                  <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#cbc6bc" />
                  <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#cbc6bc" />

                  {chartType === 'bar' &&
                    categories.map((cat, ci) => {
                      const groupTotalW = maxBarW * activeSeries.length;
                      const startX = padL + ci * slotW + (slotW - groupTotalW) / 2;
                      return (
                        <g key={`cat-${cat}-${ci}`}>
                          {activeSeries.map((sn, si) => {
                            const val = lookup.get(`${cat}|||${sn}`) || 0;
                            const h = Math.max(0, (val / yMax) * plotH);
                            const x = startX + si * maxBarW;
                            const y = padT + plotH - h;
                            const color = colors[si % colors.length];
                            return (
                              <g key={`${cat}-${sn}`}>
                                <rect
                                  x={x + 1}
                                  y={y}
                                  width={Math.max(2, maxBarW - 2)}
                                  height={h}
                                  rx="2"
                                  fill={color}
                                  fillOpacity={activeLabel && activeLabel !== cat ? 0.3 : 1}
                                  stroke={activeLabel === cat ? '#0f172a' : 'none'}
                                  strokeWidth={activeLabel === cat ? 1.8 : 0}
                                  className="cursor-pointer transition-opacity hover:opacity-80"
                                  onClick={(e) => {
                                    if (onPointClick) {
                                      e.stopPropagation();
                                      onPointClick({ label: cat, group: sn, value: val });
                                    }
                                  }}
                                  onMouseMove={(e) => {
                                    const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                                    if (!rect) return;
                                    setHoverInfo({
                                      text: `${cat}${activeSeries.length > 1 ? ` · ${sn}` : ''}: ${fmtNum(val)}`,
                                      x: e.clientX - rect.left,
                                      y: e.clientY - rect.top,
                                    });
                                  }}
                                />
                                {showValues && h > 10 && (
                                  <text
                                    x={x + maxBarW / 2}
                                    y={y - 4}
                                    textAnchor="middle"
                                    fontSize="9"
                                    fontWeight="600"
                                    fill="#181c23"
                                  >
                                    {fmtNum(val)}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}

                  {(chartType === 'line' || chartType === 'area') &&
                    activeSeries.map((sn, si) => {
                      const color = colors[si % colors.length];
                      const coords = categories.map((cat, ci) => {
                        const val = lookup.get(`${cat}|||${sn}`) || 0;
                        const x =
                          categories.length === 1
                            ? padL + plotW / 2
                            : padL + ci * slotW + slotW / 2;
                        const y = padT + plotH - (val / yMax) * plotH;
                        return { x, y, val, cat };
                      });
                      const linePath = coords
                        .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`)
                        .join(' ');
                      const areaPath =
                        coords.length > 0
                          ? `${linePath} L ${coords[coords.length - 1].x} ${padT + plotH} L ${coords[0].x} ${padT + plotH} Z`
                          : '';
                      return (
                        <g key={`series-${sn}`}>
                          {chartType === 'area' && (
                            <path d={areaPath} fill={color} fillOpacity={0.18} />
                          )}
                          <path
                            d={linePath}
                            fill="none"
                            stroke={color}
                            strokeWidth="2.2"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                          {coords.map((c, idx) => (
                            <g key={idx}>
                              <circle
                                cx={c.x}
                                cy={c.y}
                                r={activeLabel === c.cat ? 5.6 : 3.8}
                                fill={color}
                                fillOpacity={activeLabel && activeLabel !== c.cat ? 0.35 : 1}
                                stroke="#ffffff"
                                strokeWidth="1.5"
                                className="cursor-pointer"
                                onClick={(e) => {
                                  if (onPointClick) {
                                    e.stopPropagation();
                                    onPointClick({ label: c.cat, group: sn, value: c.val });
                                  }
                                }}
                                onMouseMove={(e) => {
                                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                                  if (!rect) return;
                                  setHoverInfo({
                                    text: `${c.cat}${activeSeries.length > 1 ? ` · ${sn}` : ''}: ${fmtNum(c.val)}`,
                                    x: e.clientX - rect.left,
                                    y: e.clientY - rect.top,
                                  });
                                }}
                              />
                              {showValues && (
                                <text
                                  x={c.x}
                                  y={c.y - 8}
                                  textAnchor="middle"
                                  fontSize="9"
                                  fontWeight="600"
                                  fill="#181c23"
                                >
                                  {fmtNum(c.val)}
                                </text>
                              )}
                            </g>
                          ))}
                        </g>
                      );
                    })}

                  {/* X ticks */}
                  {categories.map((cat, ci) =>
                    ci % showEveryX === 0 ? (
                      <text
                        key={`xt-${cat}-${ci}`}
                        x={padL + ci * slotW + slotW / 2}
                        y={padT + plotH + 16}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#5b6270"
                      >
                        {truncateLabel(cat, 11)}
                      </text>
                    ) : null
                  )}

                  {yLabel && (
                    <text
                      x={15}
                      y={padT + plotH / 2}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#5b6270"
                      transform={`rotate(-90 15 ${padT + plotH / 2})`}
                    >
                      {yLabel}
                    </text>
                  )}
                  {xLabel && (
                    <text x={padL + plotW / 2} y={height - 10} textAnchor="middle" fontSize="11" fill="#5b6270">
                      {xLabel}
                    </text>
                  )}
                </g>
              );
            })()
          )}
        </svg>
      </div>

      {hoverInfo && (
        <div
          className="pointer-events-none absolute z-20 px-2.5 py-1 rounded bg-[#1c222d] text-white text-[11px] font-mono shadow-md whitespace-nowrap"
          style={{
            left: Math.min(Math.max(8, hoverInfo.x + 12), 460),
            top: Math.max(4, hoverInfo.y - 28),
          }}
        >
          {hoverInfo.text}
        </div>
      )}

      {showLegend && !['pie', 'doughnut', 'polar', 'heatmap', 'boxplot'].includes(chartType) && seriesNames.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-[#5b6270]">
          {seriesNames.map((sn, idx) => (
            <span key={sn} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: colors[idx % colors.length] }}
              />
              <span className="font-mono">{sn}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
