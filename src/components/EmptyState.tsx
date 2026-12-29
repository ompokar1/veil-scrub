import { useRef, useState } from 'react';
import { Film, Loader2, Lock, Upload } from 'lucide-react';

interface EmptyStateProps {
  onSelectFile: (file: File) => void;
  onTrySample: () => void;
  isGeneratingSample: boolean;
  errorMessage: string | null;
}

export function EmptyState({
  onSelectFile,
  onTrySample,
  isGeneratingSample,
  errorMessage,
}: EmptyStateProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    onSelectFile(file);
  };

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-[680px]">
        <div className="mb-8 text-center">
          <h1 className="text-[32px] font-semibold leading-[1.15] tracking-[-0.025em] text-[#eceef2] sm:text-[40px]">
            Scrub secrets from video before you share it.
          </h1>
          <p className="mx-auto mt-3 max-w-[520px] text-[15px] leading-relaxed text-[#98a0ad]">
            Detect API keys, JWT tokens, emails, phone numbers, and payment cards inside screen
            recordings, then blur and export entirely in this browser tab.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`relative rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${
            isDragging
              ? 'border-amber-400 bg-amber-500/[0.06]'
              : 'border-white/[0.16] bg-[#14161a] hover:border-white/[0.26]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,video/*"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />

          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-white/[0.1] bg-[#1b1e24] text-[#c8cdd6]">
            <Upload className="h-5 w-5" />
          </div>

          <p className="text-[15px] font-medium text-[#eceef2]">
            Drop a video file here
          </p>
          <p className="mt-1 text-[13px] text-[#7f8794]">
            MP4, WebM, or MOV · Processed locally, never uploaded
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isGeneratingSample}
              className="btn-press rounded-lg bg-amber-500 px-4 py-2 text-[13.5px] font-semibold text-[#111214] hover:bg-amber-400 disabled:opacity-50"
            >
              Choose video file
            </button>

            <button
              type="button"
              onClick={onTrySample}
              disabled={isGeneratingSample}
              className="btn-press flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#1b1e24] px-4 py-2 text-[13.5px] font-medium text-[#e0e4ec] hover:border-white/25 hover:bg-[#22262e] disabled:opacity-50"
            >
              {isGeneratingSample ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                  <span>Generating sample…</span>
                </>
              ) : (
                <>
                  <Film className="h-4 w-4 text-amber-400" />
                  <span>Try sample clip</span>
                </>
              )}
            </button>
          </div>

          {errorMessage && (
            <p className="mt-4 text-[13px] text-rose-400">{errorMessage}</p>
          )}
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 text-left sm:grid-cols-3">
          <div className="rounded-lg border border-white/[0.06] bg-[#121418] p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#e4e7ed]">
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              Zero uploads
            </div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#858d9b]">
              Frames stay in memory inside your tab using Web Workers and Canvas.
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#121418] p-4">
            <div className="text-[13px] font-medium text-[#e4e7ed]">Frame-diff OCR</div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#858d9b]">
              Skips static frames automatically and validates cards with Luhn checks.
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#121418] p-4">
            <div className="text-[13px] font-medium text-[#e4e7ed]">Audit manifest</div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#858d9b]">
              Export redacted video alongside a hashed JSON report with no raw keys.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
