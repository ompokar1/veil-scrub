import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  Pause,
  Play,
  PlusSquare,
  ScanSearch,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CATEGORY_META,
  type NormalizedBox,
  type RedactionSegment,
  type RedactionStyle,
  type VideoMeta,
} from '../types';
import { applyRedactionMask } from '../engine/exporter';
import { getActiveBoxAtTime } from '../engine/tracker';
import type { ScanProgress } from '../engine/ocrEngine';

interface VideoStageProps {
  meta: VideoMeta;
  videoRef: React.RefObject<HTMLVideoElement>;
  currentTimeMs: number;
  isPlaying: boolean;
  segments: RedactionSegment[];
  selectedId: string | null;
  globalStyle: RedactionStyle;
  intensity: number;
  drawMode: boolean;
  compareMode: boolean;
  showBoxes: boolean;
  scanProgress: ScanProgress | null;
  onTimeUpdate: (timeMs: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onSelectSegment: (id: string | null) => void;
  onUpdateBox: (id: string, box: NormalizedBox, commit?: boolean) => void;
  onCreateManualBox: (box: NormalizedBox) => void;
  onToggleDrawMode: () => void;
  onToggleCompareMode: () => void;
  onToggleShowBoxes: () => void;
  onCancelScan: () => void;
}

type DragState =
  | { kind: 'move'; id: string; startX: number; startY: number; orig: NormalizedBox }
  | { kind: 'resize'; id: string; corner: 'nw' | 'ne' | 'sw' | 'se'; startX: number; startY: number; orig: NormalizedBox }
  | { kind: 'draw'; startX: number; startY: number; currX: number; currY: number }
  | { kind: 'compare' };

function formatTime(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${tenths}`;
}

export function VideoStage({
  meta,
  videoRef,
  currentTimeMs,
  isPlaying,
  segments,
  selectedId,
  globalStyle,
  intensity,
  drawMode,
  compareMode,
  showBoxes,
  scanProgress,
  onTimeUpdate,
  onPlayingChange,
  onSelectSegment,
  onUpdateBox,
  onCreateManualBox,
  onToggleDrawMode,
  onToggleCompareMode,
  onToggleShowBoxes,
  onCancelScan,
}: VideoStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tempCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(false);
  const [splitX, setSplitX] = useState(0.5);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 960, h: 540 });

  // Measure available stage space so canvas matches video aspect ratio cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const pad = 28;
      const availW = Math.max(240, rect.width - pad);
      const availH = Math.max(160, rect.height - pad);
      const aspect = meta.width / Math.max(1, meta.height);
      let w = availW;
      let h = w / aspect;
      if (h > availH) {
        h = availH;
        w = h * aspect;
      }
      setStageSize({ w: Math.round(w), h: Math.round(h) });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [meta.width, meta.height]);

  // Draw live video frame + redaction masks onto canvas
  const renderFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(stageSize.w * dpr));
    const ch = Math.max(1, Math.round(stageSize.h * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!tempCanvasRef.current) {
      tempCanvasRef.current = document.createElement('canvas');
    }

    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(video, 0, 0, cw, ch);

    const tMs = video.currentTime * 1000;

    // Apply redactions (clipped to right side if compare wipe is enabled)
    ctx.save();
    if (compareMode) {
      ctx.beginPath();
      ctx.rect(cw * splitX, 0, cw * (1 - splitX), ch);
      ctx.clip();
    }

    for (const seg of segments) {
      const box = getActiveBoxAtTime(seg, tMs);
      if (!box) continue;
      applyRedactionMask(
        ctx,
        video,
        box,
        cw,
        ch,
        seg.style ?? globalStyle,
        intensity * dpr,
        tempCanvasRef.current
      );
    }
    ctx.restore();

    // Draw split wipe line & labels
    if (compareMode) {
      const lx = Math.round(cw * splitX);
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(2, dpr * 1.5);
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, ch);
      ctx.stroke();

      ctx.font = `600 ${Math.round(11 * dpr)}px "Inter", sans-serif`;
      const padX = 8 * dpr;
      const boxH = 22 * dpr;
      const y = 12 * dpr;

      // ORIGINAL label
      if (lx > 90 * dpr) {
        ctx.fillStyle = 'rgba(14, 15, 17, 0.8)';
        ctx.fillRect(12 * dpr, y, 68 * dpr, boxH);
        ctx.fillStyle = '#eceef2';
        ctx.fillText('RAW', 12 * dpr + padX, y + 15 * dpr);
      }
      // REDACTED label
      if (cw - lx > 100 * dpr) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
        ctx.fillRect(lx + 10 * dpr, y, 76 * dpr, boxH);
        ctx.fillStyle = '#111214';
        ctx.fillText('REDACTED', lx + 10 * dpr + padX, y + 15 * dpr);
      }
      ctx.restore();
    }

    // Draw draft manual box while user is dragging
    if (drag?.kind === 'draw') {
      const x = Math.min(drag.startX, drag.currX) * cw;
      const y = Math.min(drag.startY, drag.currY) * ch;
      const w = Math.abs(drag.currX - drag.startX) * cw;
      const h = Math.abs(drag.currY - drag.startY) * ch;
      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  }, [videoRef, stageSize, segments, globalStyle, intensity, compareMode, splitX, drag]);

  // Continuous render loop while playing
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      renderFrame();
      const v = videoRef.current;
      if (v && !v.paused && !v.ended) {
        onTimeUpdate(v.currentTime * 1000);
        raf = requestAnimationFrame(loop);
      }
    };
    if (isPlaying) {
      raf = requestAnimationFrame(loop);
    } else {
      renderFrame();
    }
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, renderFrame, videoRef, onTimeUpdate]);

  // Re-render canvas on seek or state changes
  useEffect(() => {
    renderFrame();
  }, [currentTimeMs, segments, globalStyle, intensity, splitX, compareMode, drag, stageSize, renderFrame]);

  const toNorm = (e: ReactPointerEvent<HTMLElement>): { x: number; y: number } => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = toNorm(e);

    if (drawMode) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'draw', startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y });
      return;
    }

    if (compareMode && Math.abs(pt.x - splitX) < 0.03) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ kind: 'compare' });
      return;
    }

    onSelectSegment(null);
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const pt = toNorm(e);

    if (drag.kind === 'compare') {
      setSplitX(Math.max(0.05, Math.min(0.95, pt.x)));
      return;
    }

    if (drag.kind === 'draw') {
      setDrag({ ...drag, currX: pt.x, currY: pt.y });
      return;
    }

    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;

    if (drag.kind === 'move') {
      const next: NormalizedBox = {
        x: Math.max(0, Math.min(1 - drag.orig.w, drag.orig.x + dx)),
        y: Math.max(0, Math.min(1 - drag.orig.h, drag.orig.y + dy)),
        w: drag.orig.w,
        h: drag.orig.h,
      };
      onUpdateBox(drag.id, next, false);
      return;
    }

    if (drag.kind === 'resize') {
      let { x, y, w, h } = drag.orig;
      const right = x + w;
      const bottom = y + h;
      const minSize = 0.025;

      if (drag.corner.includes('w')) {
        x = Math.max(0, Math.min(right - minSize, drag.orig.x + dx));
        w = right - x;
      }
      if (drag.corner.includes('e')) {
        w = Math.max(minSize, Math.min(1 - x, drag.orig.w + dx));
      }
      if (drag.corner.includes('n')) {
        y = Math.max(0, Math.min(bottom - minSize, drag.orig.y + dy));
        h = bottom - y;
      }
      if (drag.corner.includes('s')) {
        h = Math.max(minSize, Math.min(1 - y, drag.orig.h + dy));
      }

      onUpdateBox(drag.id, { x, y, w, h }, false);
    }
  };

  const handleStagePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (drag.kind === 'draw') {
      const x = Math.min(drag.startX, drag.currX);
      const y = Math.min(drag.startY, drag.currY);
      const w = Math.abs(drag.currX - drag.startX);
      const h = Math.abs(drag.currY - drag.startY);
      if (w >= 0.02 && h >= 0.02) {
        onCreateManualBox({ x, y, w, h });
      }
    } else if (drag.kind === 'move' || drag.kind === 'resize') {
      const seg = segments.find((s) => s.id === drag.id);
      if (seg) onUpdateBox(drag.id, seg.box, true);
    }

    setDrag(null);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      v.play().then(() => onPlayingChange(true)).catch(() => {});
    } else {
      v.pause();
      onPlayingChange(false);
    }
  };

  const stepBy = (deltaSec: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    onPlayingChange(false);
    const next = Math.max(0, Math.min(v.duration || 0, v.currentTime + deltaSec));
    v.currentTime = next;
    // Wait for `seeked` event to update currentTimeMs so DOM outlines and canvas masks stay in lockstep
  };

  const tMsForDom = videoRef.current && !Number.isNaN(videoRef.current.currentTime)
    ? videoRef.current.currentTime * 1000
    : currentTimeMs;
  const visibleSegments = segments.filter(
    (s) => tMsForDom >= s.startMs && tMsForDom <= s.endMs
  );

  return (
    <div className="flex min-h-[300px] min-w-0 flex-1 flex-col bg-[#0b0c0e] lg:min-h-0">
      {/* Canvas area */}
      <div
        ref={containerRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden select-none"
      >
        <video
          ref={videoRef}
          src={meta.url}
          muted={muted}
          playsInline
          preload="auto"
          className="pointer-events-none fixed h-0 w-0 opacity-0"
          onLoadedData={() => renderFrame()}
          onSeeked={() => {
            if (videoRef.current) onTimeUpdate(videoRef.current.currentTime * 1000);
            renderFrame();
          }}
          onEnded={() => onPlayingChange(false)}
        />

        <div
          style={{ width: stageSize.w, height: stageSize.h }}
          className={`relative rounded-md bg-black shadow-2xl ring-1 ring-white/[0.08] ${
            drawMode ? 'cursor-crosshair' : 'cursor-default'
          }`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
        >
          <canvas
            ref={canvasRef}
            style={{ width: stageSize.w, height: stageSize.h }}
            className="block rounded-md"
          />

          {/* Interactive overlay boxes */}
          {showBoxes && !drawMode && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-md">
              {visibleSegments.map((seg) => {
                const isSelected = seg.id === selectedId;
                const cat = CATEGORY_META[seg.category];
                return (
                  <div
                    key={seg.id}
                    style={{
                      left: `${seg.box.x * 100}%`,
                      top: `${seg.box.y * 100}%`,
                      width: `${seg.box.w * 100}%`,
                      height: `${seg.box.h * 100}%`,
                      borderColor: seg.enabled ? cat.color : 'rgba(148,163,184,0.45)',
                    }}
                    className={`group pointer-events-auto absolute border transition-shadow ${
                      isSelected
                        ? 'border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]'
                        : seg.enabled
                          ? 'border-dashed opacity-60 hover:opacity-100'
                          : 'border-dotted opacity-45 hover:opacity-80'
                    } cursor-move`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const pt = toNorm(e);
                      onSelectSegment(seg.id);
                      e.currentTarget.parentElement?.parentElement?.setPointerCapture(e.pointerId);
                      setDrag({
                        kind: 'move',
                        id: seg.id,
                        startX: pt.x,
                        startY: pt.y,
                        orig: { ...seg.box },
                      });
                    }}
                  >
                    <span
                      style={{ backgroundColor: seg.enabled ? cat.color : '#475569' }}
                      className={`pointer-events-none absolute right-0 top-0 whitespace-nowrap rounded-bl-sm px-1.5 py-px font-mono-tabular text-[9.5px] font-semibold text-[#0b0c0e] transition-opacity ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {cat.short}
                      {!seg.enabled ? ' · OFF' : ''}
                    </span>

                    {isSelected && (
                      <>
                        {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                          <button
                            key={corner}
                            type="button"
                            aria-label={`Resize ${corner}`}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              const pt = toNorm(e);
                              e.currentTarget.parentElement?.parentElement?.parentElement?.setPointerCapture(
                                e.pointerId
                              );
                              setDrag({
                                kind: 'resize',
                                id: seg.id,
                                corner,
                                startX: pt.x,
                                startY: pt.y,
                                orig: { ...seg.box },
                              });
                            }}
                            style={{ borderColor: cat.color }}
                            className={`absolute h-2.5 w-2.5 rounded-full border-2 bg-[#0e0f11] ${
                              corner === 'nw'
                                ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                                : corner === 'ne'
                                  ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                                  : corner === 'sw'
                                    ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                                    : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                            }`}
                          />
                        ))}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Compare wipe grip handle */}
          {compareMode && (
            <div
              style={{ left: `${splitX * 100}%` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                setDrag({ kind: 'compare' });
              }}
              className="absolute inset-y-0 w-4 -translate-x-1/2 cursor-ew-resize"
            >
              <div className="absolute left-1/2 top-1/2 flex h-8 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-amber-400 bg-[#0e0f11] text-amber-400 shadow-lg">
                <Columns2 className="h-3 w-3" />
              </div>
            </div>
          )}

          {/* Live scan overlay */}
          {scanProgress && scanProgress.phase !== 'done' && scanProgress.phase !== 'cancelled' && (
            <div className="pointer-events-auto absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-lg border border-amber-500/30 bg-[#121418]/95 px-3.5 py-2.5 shadow-xl backdrop-blur">
              <ScanSearch className="h-4 w-4 shrink-0 animate-pulse text-amber-400" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="truncate font-medium text-[#eceef2]">{scanProgress.message}</span>
                  <span className="font-mono-tabular ml-2 text-amber-300">
                    {Math.round(scanProgress.progress * 100)}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full bg-amber-500 transition-[width] duration-150"
                    style={{ width: `${Math.max(4, Math.round(scanProgress.progress * 100))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={onCancelScan}
                className="btn-press rounded border border-white/[0.12] px-2.5 py-1 text-[11.5px] font-medium text-[#d4d8e0] hover:bg-white/[0.08]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Transport strip */}
      <div className="flex h-12 shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#121418] px-4">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => stepBy(-1)}
            title="Back 1s (←)"
            className="btn-press rounded p-1.5 text-[#98a0ad] hover:bg-white/[0.07] hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            title="Play / Pause (Space)"
            className="btn-press flex h-8 w-8 items-center justify-center rounded-md bg-[#1f232a] text-[#eceef2] ring-1 ring-white/[0.1] hover:bg-[#272c35]"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-px" />}
          </button>

          <button
            type="button"
            onClick={() => stepBy(1)}
            title="Forward 1s (→)"
            className="btn-press rounded p-1.5 text-[#98a0ad] hover:bg-white/[0.07] hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="ml-2 font-mono-tabular text-[12.5px] text-[#e0e4ec]">
            {formatTime(currentTimeMs)}
            <span className="mx-1.5 text-[#5b6472]">/</span>
            <span className="text-[#858d9b]">{formatTime(meta.durationMs)}</span>
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Unmute preview' : 'Mute preview'}
            className="btn-press ml-1 rounded p-1.5 text-[#858d9b] hover:bg-white/[0.07] hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleDrawMode}
            title="Draw manual redaction region (D)"
            className={`btn-press flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] font-medium ${
              drawMode
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-white/[0.08] bg-[#181b20] text-[#b7beca] hover:border-white/20 hover:text-white'
            }`}
          >
            {drawMode ? <Square className="h-3.5 w-3.5" /> : <PlusSquare className="h-3.5 w-3.5" />}
            <span>{drawMode ? 'Drawing box…' : 'Draw box'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleCompareMode}
            title="Compare raw vs redacted frame"
            className={`btn-press flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] font-medium ${
              compareMode
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-white/[0.08] bg-[#181b20] text-[#b7beca] hover:border-white/20 hover:text-white'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Compare</span>
          </button>

          <button
            type="button"
            onClick={onToggleShowBoxes}
            title="Toggle region outlines"
            className={`btn-press flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] font-medium ${
              showBoxes
                ? 'border-white/[0.14] bg-[#1b1e24] text-[#e0e4ec]'
                : 'border-white/[0.08] bg-[#14161a] text-[#77808f] hover:text-[#b7beca]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Outlines</span>
          </button>
        </div>
      </div>
    </div>
  );
}
