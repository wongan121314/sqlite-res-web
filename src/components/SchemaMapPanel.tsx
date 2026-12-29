/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  LayoutGrid,
  Link2,
  Network,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { LibraryDef, RecordRow, isLayoutFieldType } from '../types/database';
import { LibraryIcon } from './LibraryIcon';

type EdgeKind = 'relation' | 'lookup' | 'rollup' | 'subform';
type MapLayout = 'circular' | 'grid' | 'grouped';

interface SchemaEdge {
  id: string;
  fromLibId: string;
  fromLibName: string;
  toLibId: string;
  toLibName: string;
  fieldLabel: string;
  fieldKey: string;
  kind: EdgeKind;
}

interface SchemaMapPanelProps {
  libraries: LibraryDef[];
  records: Record<string, RecordRow[]>;
  onOpenLibrary?: (libraryId: string) => void;
}

const EDGE_COLOR: Record<EdgeKind, string> = {
  relation: '#1d5ce0',
  lookup: '#0f766e',
  rollup: '#b45309',
  subform: '#7c3aed',
};

const EDGE_LABEL: Record<EdgeKind, string> = {
  relation: 'Relation',
  lookup: 'Lookup',
  rollup: 'Rollup',
  subform: 'Subform',
};

export function SchemaMapPanel({
  libraries,
  records,
  onOpenLibrary,
}: SchemaMapPanelProps) {
  const [selectedLibId, setSelectedLibId] = useState<string | null>(null);
  const [layout, setLayout] = useState<MapLayout>('circular');
  const [zoom, setZoom] = useState(1);
  const [search, setSearch] = useState('');
  const [showOrphans, setShowOrphans] = useState(true);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [showCounts, setShowCounts] = useState(true);
  const [enabledKinds, setEnabledKinds] = useState<Record<EdgeKind, boolean>>({
    relation: true,
    lookup: true,
    rollup: true,
    subform: true,
  });
  const svgRef = useRef<SVGSVGElement | null>(null);

  const allEdges = useMemo<SchemaEdge[]>(() => {
    const out: SchemaEdge[] = [];
    const byId = new Map(libraries.map((l) => [l.id, l]));
    libraries.forEach((lib) => {
      lib.fields.forEach((f) => {
        if (f.type === 'relation' && f.options?.targetLibraryId) {
          const target = byId.get(f.options.targetLibraryId);
          if (target) {
            out.push({
              id: `rel:${lib.id}:${f.id}`,
              fromLibId: lib.id,
              fromLibName: lib.name,
              toLibId: target.id,
              toLibName: target.name,
              fieldLabel: f.label,
              fieldKey: f.key,
              kind: 'relation',
            });
          }
        } else if (f.type === 'subform' && f.options?.subformLibraryId) {
          const target = byId.get(f.options.subformLibraryId);
          if (target) {
            out.push({
              id: `sub:${lib.id}:${f.id}`,
              fromLibId: lib.id,
              fromLibName: lib.name,
              toLibId: target.id,
              toLibName: target.name,
              fieldLabel: f.label,
              fieldKey: f.key,
              kind: 'subform',
            });
          }
        } else if (f.type === 'rollup' && f.options?.rollupLibraryId) {
          const target = byId.get(f.options.rollupLibraryId);
          if (target) {
            out.push({
              id: `rol:${lib.id}:${f.id}`,
              fromLibId: lib.id,
              fromLibName: lib.name,
              toLibId: target.id,
              toLibName: target.name,
              fieldLabel: f.label,
              fieldKey: f.key,
              kind: 'rollup',
            });
          }
        } else if (f.type === 'lookup' && f.options?.lookupRelationKey) {
          const relField = lib.fields.find((rf) => rf.key === f.options?.lookupRelationKey);
          const target = relField?.options?.targetLibraryId
            ? byId.get(relField.options.targetLibraryId)
            : undefined;
          if (target) {
            out.push({
              id: `lkp:${lib.id}:${f.id}`,
              fromLibId: lib.id,
              fromLibName: lib.name,
              toLibId: target.id,
              toLibName: target.name,
              fieldLabel: f.label,
              fieldKey: f.key,
              kind: 'lookup',
            });
          }
        }
      });
    });
    return out;
  }, [libraries]);

  const edges = useMemo(
    () => allEdges.filter((e) => enabledKinds[e.kind]),
    [allEdges, enabledKinds]
  );

  const connectedLibIds = useMemo(() => {
    const set = new Set<string>();
    edges.forEach((e) => {
      set.add(e.fromLibId);
      set.add(e.toLibId);
    });
    return set;
  }, [edges]);

  const visibleLibs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return libraries.filter((lib) => {
      if (!showOrphans && !connectedLibIds.has(lib.id)) return false;
      if (!q) return true;
      return (
        lib.name.toLowerCase().includes(q) ||
        (lib.group || '').toLowerCase().includes(q) ||
        lib.fields.some(
          (f) =>
            !isLayoutFieldType(f.type) &&
            (f.label.toLowerCase().includes(q) || f.key.toLowerCase().includes(q))
        )
      );
    });
  }, [libraries, search, showOrphans, connectedLibIds]);

  const visibleEdges = useMemo(() => {
    const ids = new Set(visibleLibs.map((l) => l.id));
    return edges.filter((e) => ids.has(e.fromLibId) && ids.has(e.toLibId));
  }, [edges, visibleLibs]);

  const canvasW = 860;
  const canvasH = useMemo(() => {
    if (layout === 'circular') return 470;
    const rows = Math.max(1, Math.ceil(visibleLibs.length / 4));
    return Math.max(360, rows * 125 + 90);
  }, [layout, visibleLibs.length]);

  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const count = visibleLibs.length;
    if (count === 0) return map;

    if (layout === 'grid') {
      const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(count))));
      const colW = (canvasW - 160) / Math.max(1, cols);
      visibleLibs.forEach((lib, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        map.set(lib.id, {
          x: 80 + colW * col + colW / 2,
          y: 78 + row * 120,
        });
      });
      return map;
    }

    if (layout === 'grouped') {
      const groups = new Map<string, LibraryDef[]>();
      visibleLibs.forEach((lib) => {
        const g = lib.group || 'My Libraries';
        groups.set(g, [...(groups.get(g) || []), lib]);
      });
      const entries = Array.from(groups.entries());
      const cols = Math.min(4, Math.max(1, entries.length));
      const colW = (canvasW - 100) / cols;
      entries.forEach(([, libs], gIdx) => {
        const col = gIdx % cols;
        const bandOffset = Math.floor(gIdx / cols) * 260;
        libs.forEach((lib, i) => {
          map.set(lib.id, {
            x: 50 + colW * col + colW / 2,
            y: 72 + bandOffset + i * 78,
          });
        });
      });
      return map;
    }

    // Circular layout (default)
    const cx = canvasW / 2;
    const cy = canvasH / 2;
    const rx = Math.min(315, Math.max(165, count * 28));
    const ry = Math.min(180, Math.max(120, count * 18));
    visibleLibs.forEach((lib, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      map.set(lib.id, {
        x: cx + rx * Math.cos(angle),
        y: cy + ry * Math.sin(angle),
      });
    });
    return map;
  }, [visibleLibs, layout, canvasW, canvasH]);

  const selectedLib = libraries.find((l) => l.id === selectedLibId) || null;
  const selectedEdges = useMemo(
    () =>
      selectedLib
        ? allEdges.filter((e) => e.fromLibId === selectedLib.id || e.toLibId === selectedLib.id)
        : [],
    [selectedLib, allEdges]
  );

  const toggleKind = (kind: EdgeKind) => {
    setEnabledKinds((prev) => ({ ...prev, [kind]: !prev[kind] }));
  };

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(svg);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fieldbase-schema-map-${new Date().toISOString().slice(0, 10)}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const schema = {
      exportedAt: new Date().toISOString(),
      libraries: libraries.map((l) => ({
        id: l.id,
        name: l.name,
        group: l.group,
        recordCount: (records[l.id] || []).length,
        fields: l.fields
          .filter((f) => !isLayoutFieldType(f.type))
          .map((f) => ({
            key: f.key,
            label: f.label,
            type: f.type,
            required: Boolean(f.required),
            hiddenInForm: Boolean(f.hiddenInForm),
            validationRulesCount: f.options?.validationRules?.length || 0,
          })),
      })),
      relationships: allEdges.map((e) => ({
        from: e.fromLibName,
        field: e.fieldLabel,
        fieldKey: e.fieldKey,
        kind: e.kind,
        to: e.toLibName,
      })),
    };
    const blob = new Blob([JSON.stringify(schema, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fieldbase-schema-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & stats */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[15.5px] font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Network className="w-4.5 h-4.5 text-[var(--accent)]" />
              Workspace Schema Map
            </h3>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
              {visibleLibs.length} of {libraries.length} libraries · {visibleEdges.length} active links. Click any node to inspect fields &amp; relationships.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportSvg}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
              title="Download map as SVG image"
            >
              <Download className="w-3.5 h-3.5" />
              SVG
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
              title="Export schema & relationships as JSON"
            >
              <FileJson className="w-3.5 h-3.5" />
              Schema JSON
            </button>
          </div>
        </div>

        {/* Toolbar: search, layout, zoom, toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[170px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search libraries or fields..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Layout switcher */}
          <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
            {(
              [
                { id: 'circular', label: 'Orbit' },
                { id: 'grid', label: 'Grid' },
                { id: 'grouped', label: 'Grouped' },
              ] as Array<{ id: MapLayout; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayout(opt.id)}
                className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  layout === opt.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.id === 'grid' && <LayoutGrid className="w-3 h-3" />}
                {opt.label}
              </button>
            ))}
          </div>

          {/* Zoom controls */}
          <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1 h-8">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
              className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
              className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="p-1 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              title="Reset zoom"
              aria-label="Reset zoom"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          {/* Display toggles */}
          <button
            type="button"
            onClick={() => setShowOrphans((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
              showOrphans
                ? 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                : 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
            }`}
            title="Show or hide libraries without relationships"
          >
            {showOrphans ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Orphans
          </button>
          <button
            type="button"
            onClick={() => setShowEdgeLabels((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-medium cursor-pointer ${
              showEdgeLabels
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
            }`}
          >
            Labels
          </button>
          <button
            type="button"
            onClick={() => setShowCounts((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-medium cursor-pointer ${
              showCounts
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
            }`}
          >
            Counts
          </button>
        </div>

        {/* Edge-kind filter buttons */}
        <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
          {(['relation', 'lookup', 'rollup', 'subform'] as EdgeKind[]).map((kind) => {
            const count = allEdges.filter((e) => e.kind === kind).length;
            const active = enabledKinds[kind];
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggleKind(kind)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-opacity ${
                  active
                    ? 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                    : 'border-dashed border-[var(--border-default)] bg-transparent text-[var(--text-faint)] opacity-60'
                }`}
              >
                <span
                  className="w-2.5 h-1 rounded-full shrink-0"
                  style={{ backgroundColor: EDGE_COLOR[kind] }}
                />
                <span>{EDGE_LABEL[kind]}</span>
                <span className="font-mono text-[10.5px] text-[var(--text-muted)]">({count})</span>
              </button>
            );
          })}
        </div>

        {/* SVG Canvas */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-auto max-h-[580px]">
          <div style={{ width: `${Math.max(100, Math.round(zoom * 100))}%`, minWidth: 680 }}>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${canvasW} ${canvasH}`}
              className="w-full h-auto block select-none"
            >
              <defs>
                {(Object.keys(EDGE_COLOR) as EdgeKind[]).map((k) => (
                  <marker
                    key={k}
                    id={`arrow-${k}`}
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="3"
                    orient="auto"
                  >
                    <path d="M0,0 L0,6 L7,3 z" fill={EDGE_COLOR[k]} />
                  </marker>
                ))}
              </defs>

              {visibleEdges.map((edge, idx) => {
                const a = nodePositions.get(edge.fromLibId);
                const b = nodePositions.get(edge.toLibId);
                if (!a || !b) return null;
                const isSelf = edge.fromLibId === edge.toLibId;
                const dim =
                  selectedLibId &&
                  edge.fromLibId !== selectedLibId &&
                  edge.toLibId !== selectedLibId;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.max(1, Math.hypot(dx, dy));
                const curve = (idx % 2 === 0 ? 1 : -1) * 20;
                const cx = mx - (dy / len) * curve;
                const cy = my + (dx / len) * curve;
                const d = isSelf
                  ? `M ${a.x} ${a.y - 26} C ${a.x + 58} ${a.y - 78}, ${a.x - 58} ${a.y - 78}, ${a.x} ${a.y - 26}`
                  : `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
                return (
                  <g key={edge.id} opacity={dim ? 0.14 : 0.9}>
                    <path
                      d={d}
                      fill="none"
                      stroke={EDGE_COLOR[edge.kind]}
                      strokeWidth={selectedLibId && !dim ? 2.5 : 1.75}
                      strokeDasharray={edge.kind === 'lookup' ? '5 4' : undefined}
                      markerEnd={`url(#arrow-${edge.kind})`}
                    />
                    {showEdgeLabels && (
                      <text
                        x={isSelf ? a.x : cx}
                        y={isSelf ? a.y - 68 : cy - 5}
                        textAnchor="middle"
                        fontSize="10"
                        fill={EDGE_COLOR[edge.kind]}
                        fontWeight="600"
                      >
                        {edge.fieldLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              {visibleLibs.map((lib) => {
                const pos = nodePositions.get(lib.id);
                if (!pos) return null;
                const isSelected = selectedLibId === lib.id;
                const fieldCount = lib.fields.filter((f) => !isLayoutFieldType(f.type)).length;
                const recCount = (records[lib.id] || []).length;
                const relCount = allEdges.filter(
                  (e) => e.fromLibId === lib.id || e.toLibId === lib.id
                ).length;
                const dim =
                  selectedLibId &&
                  !isSelected &&
                  !visibleEdges.some(
                    (e) =>
                      (e.fromLibId === selectedLibId && e.toLibId === lib.id) ||
                      (e.toLibId === selectedLibId && e.fromLibId === lib.id)
                  );
                return (
                  <g
                    key={lib.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => setSelectedLibId(isSelected ? null : lib.id)}
                    style={{ cursor: 'pointer' }}
                    opacity={dim ? 0.32 : 1}
                  >
                    <rect
                      x={-78}
                      y={-27}
                      width={156}
                      height={54}
                      rx={12}
                      fill="var(--bg-surface)"
                      stroke={isSelected ? lib.color || '#1d5ce0' : 'var(--border-strong)'}
                      strokeWidth={isSelected ? 2.5 : 1.25}
                    />
                    <circle cx={-56} cy={0} r={11} fill={lib.color || '#1d5ce0'} />
                    <text
                      x={-38}
                      y={showCounts ? -4 : 4}
                      fontSize="11.5"
                      fontWeight="700"
                      fill="var(--text-primary)"
                    >
                      {lib.name.length > 15 ? `${lib.name.slice(0, 14)}…` : lib.name}
                    </text>
                    {showCounts && (
                      <text
                        x={-38}
                        y={12}
                        fontSize="9.5"
                        fill="var(--text-muted)"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                      >
                        {fieldCount}f · {recCount}r · {relCount} rel
                      </text>
                    )}
                  </g>
                );
              })}

              {visibleLibs.length === 0 && (
                <text
                  x={canvasW / 2}
                  y={canvasH / 2}
                  textAnchor="middle"
                  fontSize="13"
                  fill="var(--text-muted)"
                >
                  No libraries match the current filters.
                </text>
              )}
            </svg>
          </div>
        </div>
      </div>

      {/* Selected library inspector */}
      {selectedLib && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white"
                style={{ backgroundColor: selectedLib.color || '#1d5ce0' }}
              >
                <LibraryIcon name={selectedLib.icon} className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[14px] font-bold text-[var(--text-primary)]">
                  {selectedLib.name}
                </div>
                <div className="text-[11.5px] text-[var(--text-muted)]">
                  {selectedLib.group} · {selectedLib.fields.filter((f) => !isLayoutFieldType(f.type)).length} fields · {(records[selectedLib.id] || []).length} records
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {onOpenLibrary && (
                <button
                  type="button"
                  onClick={() => onOpenLibrary(selectedLib.id)}
                  className="h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Library
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedLibId(null)}
                className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          {selectedEdges.length === 0 ? (
            <p className="text-[12.5px] text-[var(--text-muted)]">
              No Relation, Lookup, Rollup, or Subform links connected to this library yet.
            </p>
          ) : (
            <div className="space-y-1.5">
              {selectedEdges.map((e) => (
                <div
                  key={e.id}
                  className="px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-[12.5px]"
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: EDGE_COLOR[e.kind] }} />
                  <span className="font-semibold text-[var(--text-primary)]">{e.fromLibName}</span>
                  <span className="font-mono text-[11.5px] text-[var(--text-muted)]">.{e.fieldLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-faint)]" />
                  <button
                    type="button"
                    onClick={() => setSelectedLibId(e.toLibId === selectedLib.id ? e.fromLibId : e.toLibId)}
                    className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {e.toLibName}
                  </button>
                  <span
                    className="ml-auto text-[11px] font-semibold uppercase"
                    style={{ color: EDGE_COLOR[e.kind] }}
                  >
                    {e.kind}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Field summary chips */}
          <div className="pt-2 border-t border-[var(--border-subtle)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-2">
              Fields ({selectedLib.fields.filter((f) => !isLayoutFieldType(f.type)).length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedLib.fields
                .filter((f) => !isLayoutFieldType(f.type))
                .map((f) => (
                  <span
                    key={f.id}
                    className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-secondary)]"
                    title={`key: ${f.key}${f.hiddenInForm ? ' · hidden in form' : ''}`}
                  >
                    <strong className="text-[var(--text-primary)]">{f.label}</strong>{' '}
                    <span className="font-mono text-[10px] text-[var(--text-faint)]">{f.type}</span>
                    {f.hiddenInForm && (
                      <span className="ml-1 text-[9.5px] text-amber-600 font-semibold">hidden</span>
                    )}
                  </span>
                ))}
            </div>
          </div>
        </div>
      )}

      {allEdges.length === 0 && (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] px-4 py-3 text-[12.5px] text-[var(--text-muted)]">
          No cross-library links yet. Open <strong>Design Mode</strong> on any library and add a{' '}
          <strong>Relation</strong>, <strong>Lookup</strong>, <strong>Rollup</strong>, or <strong>Subform</strong> field to connect tables.
        </div>
      )}
    </div>
  );
}
