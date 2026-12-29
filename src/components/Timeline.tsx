import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CATEGORY_META, type AudioRedactionSegment, type RedactionSegment } from '../types';

interface TimelineProps {
  durationMs: number;
  currentTimeMs: number;
  segments: RedactionSegment[];
  audioSegments: AudioRedactionSegment[];
  selectedId: string | null;
  onSeek: (timeMs: number) => void;
  onSelect: (id: string) => void;
  onTrimSegment: (id: string, startMs: number, endMs: number, commit?: boolean) => void;
}

type DragMode =
  | { kind: 'scrub' }
  | { kind: 'trim-start'; id: string; origStart: number; origEnd: number }
  | { kind: 'trim-end'; id: string; origStart: number; origEnd: number };

function formatTick(ms: number): string {
  const sec = Math.round(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function Timeline({
  durationMs,
  currentTimeMs,
  segments,
  audioSegments,
  selectedId,
  onSeek,
  onSelect,
  onTrimSegment,
}: TimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragMode | null>(null);

  const safeDur = Math.max(1000, durationMs);
  const playheadPct = Math.max(0, Math.min(100, (currentTimeMs / safeDur) * 100));

  const clientXToMs = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * safeDur;
  };

  // Compute clean ruler ticks
  const tickCount = Math.min(10, Math.max(4, Math.round(safeDur / 2000)));
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => (safeDur * i) / tickCount);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ kind: 'scrub' });
    onSeek(clientXToMs(e.clientX));
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const ms = clientXToMs(e.clientX);
    if (drag.kind === 'scrub') {
      onSeek(ms);
      return;
    }
    const minSpan = 250;
    if (drag.kind === 'trim-start') {
      onTrimSegment(drag.id, Math.max(0, Math.min(drag.origEnd - minSpan, ms)), drag.origEnd, false);
    } else if (drag.kind === 'trim-end') {
      onTrimSegment(drag.id, drag.origStart, Math.min(safeDur, Math.max(drag.origStart + minSpan, ms)), false);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (drag.kind === 'trim-start' || drag.kind === 'trim-end') {
      const seg = segments.find((s) => s.id === drag.id);
      if (seg) onTrimSegment(drag.id, seg.startMs, seg.endMs, true);
    }
    setDrag(null);
  };

  return (
    <section className="flex h-[156px] shrink-0 flex-col border-t border-white/[0.08] bg-[#101216] select-none">
      <div className="flex h-7 items-center justify-between border-b border-white/[0.06] px-4 text-[11px] text-[#7c8594]">
        <span className="font-medium text-[#a3abb8]">Timeline</span>
        <span className="font-mono-tabular">
          {segments.filter((s) => s.enabled).length} active / {segments.length} total
        </span>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative flex-1 overflow-y-auto px-4 pt-6 pb-3 cursor-pointer"
      >
        {/* Ruler ticks */}
        <div className="pointer-events-none absolute inset-x-4 top-0 flex h-5 items-end justify-between border-b border-white/[0.06]">
          {ticks.map((t, i) => (
            <div key={i} className="flex flex-col items-center">
              <span className="font-mono-tabular text-[10px] text-[#666f7d]">{formatTick(t)}</span>
              <span className="mt-0.5 h-1.5 w-px bg-white/[0.12]" />
            </div>
          ))}
        </div>

        {/* Segment lanes */}
        <div className="relative space-y-1 pt-0.5">
          {segments.length === 0 ? (
            <div className="flex h-16 items-center justify-center rounded border border-dashed border-white/[0.08] text-[12px] text-[#666f7d]">
              No redaction regions yet — run a scan or draw a box directly on the video.
            </div>
          ) : (
            segments.slice(0, 8).map((seg) => {
              const leftPct = (seg.startMs / safeDur) * 100;
              const widthPct = Math.max(1.5, ((seg.endMs - seg.startMs) / safeDur) * 100);
              const cat = CATEGORY_META[seg.category];
              const isSelected = seg.id === selectedId;

              return (
                <div key={seg.id} className="relative h-5 w-full rounded bg-white/[0.025]">
                  <div
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSelect(seg.id);
                      onSeek(seg.startMs + 50);
                    }}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor: seg.enabled ? `${cat.color}28` : 'rgba(100,116,139,0.16)',
                      borderColor: isSelected ? cat.color : seg.enabled ? `${cat.color}80` : 'rgba(148,163,184,0.35)',
                    }}
                    className={`group absolute inset-y-0 flex items-center overflow-hidden rounded border px-2 transition-colors ${
                      isSelected ? 'ring-1 ring-white/25' : ''
                    } ${!seg.enabled ? 'opacity-50' : ''}`}
                  >
                    {/* Left trim handle */}
                    <span
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        trackRef.current?.setPointerCapture(e.pointerId);
                        onSelect(seg.id);
                        setDrag({
                          kind: 'trim-start',
                          id: seg.id,
                          origStart: seg.startMs,
                          origEnd: seg.endMs,
                        });
                      }}
                      className="absolute inset-y-0 left-0 w-2 cursor-ew-resize hover:bg-white/25"
                    />

                    <span
                      className="pointer-events-none truncate font-mono-tabular text-[10.5px] font-medium"
                      style={{ color: seg.enabled ? '#f3f4f6' : '#94a3b8' }}
                    >
                      {cat.short} · {seg.maskedText}
                    </span>

                    {/* Right trim handle */}
                    <span
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        trackRef.current?.setPointerCapture(e.pointerId);
                        onSelect(seg.id);
                        setDrag({
                          kind: 'trim-end',
                          id: seg.id,
                          origStart: seg.startMs,
                          origEnd: seg.endMs,
                        });
                      }}
                      className="absolute inset-y-0 right-0 w-2 cursor-ew-resize hover:bg-white/25"
                    />
                  </div>
                </div>
              );
            })
          )}
          {segments.length > 8 && (
            <p className="pt-0.5 text-center font-mono-tabular text-[10.5px] text-[#6e7785]">
              + {segments.length - 8} more regions visible in the Inspector
            </p>
          )}

          {/* Dedicated Audio PII lane */}
          {audioSegments.length > 0 && (
            <div className="relative mt-1.5 h-5 w-full rounded bg-amber-500/[0.04] ring-1 ring-inset ring-amber-500/15">
              {audioSegments.map((aseg) => {
                const leftPct = (aseg.startMs / safeDur) * 100;
                const widthPct = Math.max(2, ((aseg.endMs - aseg.startMs) / safeDur) * 100);
                return (
                  <div
                    key={aseg.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSeek(aseg.startMs + 40);
                    }}
                    title={`${aseg.label} (${aseg.mode})`}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`absolute inset-y-0 flex items-center overflow-hidden rounded border border-dashed px-1.5 font-mono-tabular text-[9.5px] font-medium ${
                      aseg.enabled
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                        : 'border-white/20 bg-white/[0.05] text-[#858d9b] opacity-50'
                    }`}
                  >
                    <span className="truncate uppercase">
                      {aseg.mode} · {CATEGORY_META[aseg.category].short}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Playhead */}
        <div
          className="pointer-events-none absolute inset-y-0 z-20"
          style={{ left: `calc(1rem + (100% - 2rem) * ${playheadPct / 100})` }}
        >
          <div className="absolute -translate-x-1/2 top-0 h-2.5 w-2.5 rounded-sm bg-amber-400 rotate-45 -mt-1 shadow" />
          <div className="absolute inset-y-0 -translate-x-1/2 w-[1.5px] bg-amber-400/90" />
        </div>
      </div>
    </section>
  );
}
