import { Download, FolderOpen, Redo2, ShieldCheck, Undo2 } from 'lucide-react';
import type { VideoMeta } from '../types';

interface HeaderProps {
  video: VideoMeta | null;
  canUndo: boolean;
  canRedo: boolean;
  isBusy: boolean;
  activeCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onNewVideo: () => void;
  onOpenExport: () => void;
}

export function Header({
  video,
  canUndo,
  canRedo,
  isBusy,
  activeCount,
  onUndo,
  onRedo,
  onNewVideo,
  onOpenExport,
}: HeaderProps) {
  return (
    <header className="flex h-13 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#121418] px-4">
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-500/15 text-amber-400">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="3" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
              <line x1="4.5" y1="8" x2="11.5" y2="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-[#eceef2]">Veil</span>
        </div>

        <span className="hidden h-4 w-px bg-white/10 sm:block" />

        <div
          className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-medium text-emerald-300 sm:flex"
          title="All OCR scanning, redaction, and export run locally inside your browser tab."
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Local only</span>
        </div>

        {video && (
          <>
            <span className="hidden h-4 w-px bg-white/10 md:block" />
            <div className="hidden min-w-0 items-center gap-2 md:flex">
              <span className="truncate text-[13px] text-[#c8cdd6] max-w-[240px]">{video.name}</span>
              <span className="font-mono-tabular text-[11px] text-[#6e7785]">
                {video.width}×{video.height}
              </span>
            </div>
          </>
        )}
      </div>

      {video && (
        <div className="flex items-center gap-2">
          <div className="mr-1 flex items-center gap-0.5 rounded-md border border-white/[0.08] bg-[#181b20] p-0.5">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo || isBusy}
              title="Undo (Ctrl+Z)"
              className="btn-press rounded px-2 py-1 text-[#b7beca] hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo || isBusy}
              title="Redo (Ctrl+Shift+Z)"
              className="btn-press rounded px-2 py-1 text-[#b7beca] hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onNewVideo}
            disabled={isBusy}
            className="btn-press flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#181b20] px-3 py-1.5 text-[13px] font-medium text-[#d4d8e0] hover:border-white/20 hover:bg-[#1f232a] disabled:opacity-45"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Change clip</span>
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            disabled={isBusy}
            className="btn-press flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-1.5 text-[13px] font-semibold text-[#111214] hover:bg-amber-400 disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
            {activeCount > 0 && (
              <span className="ml-0.5 rounded bg-black/20 px-1.5 py-px font-mono-tabular text-[11px]">
                {activeCount}
              </span>
            )}
          </button>
        </div>
      )}
    </header>
  );
}
