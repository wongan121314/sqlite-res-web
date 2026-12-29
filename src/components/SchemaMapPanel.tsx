/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { ArrowRight, Link2, Network } from 'lucide-react';
import { LibraryDef, RecordRow, isLayoutFieldType } from '../types/database';
import { LibraryIcon } from './LibraryIcon';

interface SchemaEdge {
  id: string;
  fromLibId: string;
  fromLibName: string;
  toLibId: string;
  toLibName: string;
  fieldLabel: string;
  kind: 'relation' | 'lookup' | 'rollup' | 'subform';
}

interface SchemaMapPanelProps {
  libraries: LibraryDef[];
  records: Record<string, RecordRow[]>;
}

const EDGE_COLOR: Record<SchemaEdge['kind'], string> = {
  relation: '#1d5ce0',
  lookup: '#0f766e',
  rollup: '#b45309',
  subform: '#7c3aed',
};

export function SchemaMapPanel({ libraries, records }: SchemaMapPanelProps) {
  const [selectedLibId, setSelectedLibId] = useState<string | null>(null);

  const edges = useMemo<SchemaEdge[]>(() => {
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
              kind: 'rollup',
            });
          }
        } else if (f.type === 'lookup' && f.options?.lookupRelationKey) {
          const relField = lib.fields.find((x) => x.key === f.options?.lookupRelationKey);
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
              kind: 'lookup',
            });
          }
        }
      });
    });
    return out;
  }, [libraries]);

  // Compute deterministic circular SVG layout for node graph
  const graph = useMemo(() => {
    const count = Math.max(1, libraries.length);
    const width = 820;
    const height = Math.max(360, Math.min(540, 260 + count * 28));
    const cx = width / 2;
    const cy = height / 2;
    const rx = Math.max(170, Math.min(310, width * 0.36));
    const ry = Math.max(115, Math.min(185, height * 0.35));
    const pos = new Map<string, { x: number; y: number }>();

    if (libraries.length === 1) {
      pos.set(libraries[0].id, { x: cx, y: cy });
    } else if (libraries.length === 2) {
      pos.set(libraries[0].id, { x: cx - 190, y: cy });
      pos.set(libraries[1].id, { x: cx + 190, y: cy });
    } else {
      libraries.forEach((lib, i) => {
        const angle = (i / libraries.length) * Math.PI * 2 - Math.PI / 2;
        pos.set(lib.id, {
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
        });
      });
    }
    return { width, height, pos };
  }, [libraries]);

  const relatedEdges = selectedLibId
    ? edges.filter((e) => e.fromLibId === selectedLibId || e.toLibId === selectedLibId)
    : edges;

  const selectedLib = selectedLibId ? libraries.find((l) => l.id === selectedLibId) || null : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
        <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
              <Network className="w-4 h-4 text-[var(--accent)]" />
              Schema Relationship Map
            </h3>
            <p className="text-[12px] text-[var(--text-muted)]">
              {libraries.length} libraries · {edges.length} link{edges.length === 1 ? '' : 's'} detected (relations, lookups, rollups, subforms). Click a table node to inspect.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
            {(Object.keys(EDGE_COLOR) as SchemaEdge['kind'][]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1 capitalize">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: EDGE_COLOR[k] }} />
                {k}
              </span>
            ))}
          </div>
        </div>

        {/* SVG Graph */}
        <div className="overflow-x-auto bg-[var(--bg-canvas)] p-3">
          <svg
            viewBox={`0 0 ${graph.width} ${graph.height}`}
            className="w-full min-w-[600px] h-auto block"
            role="img"
            aria-label="Library relationship map"
          >
            <defs>
              {(Object.keys(EDGE_COLOR) as SchemaEdge['kind'][]).map((k) => (
                <marker
                  key={k}
                  id={`arrow-${k}`}
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                >
                  <path d="M0,0 L8,4 L0,8 Z" fill={EDGE_COLOR[k]} />
                </marker>
              ))}
            </defs>

            {/* Edges */}
            {edges.map((edge, i) => {
              const p1 = graph.pos.get(edge.fromLibId);
              const p2 = graph.pos.get(edge.toLibId);
              if (!p1 || !p2) return null;
              const isHighlighted =
                !selectedLibId || edge.fromLibId === selectedLibId || edge.toLibId === selectedLibId;
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              const offset = ((i % 3) - 1) * 18 + 20;
              const cx = mx - (dy / len) * offset;
              const cy = my + (dx / len) * offset;
              const color = EDGE_COLOR[edge.kind];
              return (
                <g key={edge.id} opacity={isHighlighted ? 0.95 : 0.16}>
                  <path
                    d={`M ${p1.x} ${p1.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={isHighlighted ? 2.2 : 1.5}
                    strokeDasharray={edge.kind === 'lookup' ? '5 4' : undefined}
                    markerEnd={`url(#arrow-${edge.kind})`}
                  />
                  {isHighlighted && (
                    <text
                      x={cx}
                      y={cy - 4}
                      textAnchor="middle"
                      fill={color}
                      fontSize="10"
                      fontWeight="600"
                    >
                      {edge.fieldLabel}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {libraries.map((lib) => {
              const p = graph.pos.get(lib.id);
              if (!p) return null;
              const isSelected = selectedLibId === lib.id;
              const recCount = (records[lib.id] || []).length;
              const fieldCount = lib.fields.filter((f) => !isLayoutFieldType(f.type)).length;
              const w = 152;
              const h = 58;
              return (
                <g
                  key={lib.id}
                  transform={`translate(${p.x - w / 2}, ${p.y - h / 2})`}
                  onClick={() => setSelectedLibId((prev) => (prev === lib.id ? null : lib.id))}
                  className="cursor-pointer"
                >
                  <rect
                    width={w}
                    height={h}
                    rx={12}
                    fill="var(--bg-surface)"
                    stroke={isSelected ? lib.color || '#1d5ce0' : 'var(--border-default)'}
                    strokeWidth={isSelected ? 2.5 : 1.2}
                  />
                  <rect width={6} height={h} rx={3} fill={lib.color || '#1d5ce0'} />
                  <text
                    x={16}
                    y={24}
                    fill="var(--text-primary)"
                    fontSize="12.5"
                    fontWeight="700"
                  >
                    {lib.name.length > 16 ? `${lib.name.slice(0, 15)}…` : lib.name}
                  </text>
                  <text x={16} y={42} fill="var(--text-muted)" fontSize="10.5">
                    {fieldCount} fields · {recCount} rows
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Selected Library / Connections list */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
        <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between">
          <span className="text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            {selectedLib ? `Connections for ${selectedLib.name}` : 'All Relationships'} ({relatedEdges.length})
          </span>
          {selectedLib && (
            <button
              type="button"
              onClick={() => setSelectedLibId(null)}
              className="text-[11.5px] text-[var(--accent)] hover:underline cursor-pointer"
            >
              Show all
            </button>
          )}
        </div>
        {relatedEdges.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-[var(--text-muted)]">
            No relational links found yet. Add a <strong>Link to library</strong>, <strong>Lookup</strong>, <strong>Rollup</strong>, or <strong>Subform</strong> field in Field Designer to connect libraries.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {relatedEdges.map((edge) => (
              <div key={edge.id} className="px-4 py-2.5 flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="font-semibold text-[var(--text-primary)]">{edge.fromLibName}</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">({edge.fieldLabel})</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-faint)]" />
                <span className="font-semibold text-[var(--text-primary)]">{edge.toLibName}</span>
                <span
                  className="ml-auto px-2 py-0.5 rounded text-[10.5px] font-semibold uppercase tracking-wide text-white"
                  style={{ backgroundColor: EDGE_COLOR[edge.kind] }}
                >
                  {edge.kind}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Compact library grid cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {libraries.map((lib) => {
          const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));
          return (
            <div
              key={lib.id}
              onClick={() => setSelectedLibId((prev) => (prev === lib.id ? null : lib.id))}
              className={`rounded-xl border p-3.5 bg-[var(--bg-surface)] cursor-pointer transition-colors ${
                selectedLibId === lib.id
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/30'
                  : 'border-[var(--border-default)] hover:border-[var(--accent)]/60'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: lib.color || '#1d5ce0' }}
                >
                  <LibraryIcon name={lib.icon} className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {lib.name}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {dataFields.length} fields · {(records[lib.id] || []).length} records
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {dataFields.slice(0, 6).map((f) => (
                  <span
                    key={f.id}
                    className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10.5px] font-mono text-[var(--text-secondary)]"
                  >
                    {f.key}
                  </span>
                ))}
                {dataFields.length > 6 && (
                  <span className="px-1.5 py-0.5 text-[10.5px] text-[var(--text-faint)]">
                    +{dataFields.length - 6}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
