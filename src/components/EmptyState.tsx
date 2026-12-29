import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Columns2, Film, Loader2, Upload } from 'lucide-react';
import type { RedactionStyle } from '../types';

interface EmptyStateProps {
  onSelectFile: (file: File) => void;
  onTrySample: () => void;
  isGeneratingSample: boolean;
  errorMessage: string | null;
}

interface SpecimenRow {
  envKey: string;
  value: string;
  tag: string;
  colorClass: string;
  pixelClass: string;
  dotColor: string;
}

const SPECIMEN_ROWS: SpecimenRow[] = [
  {
    envKey: 'OPENAI_API_KEY',
    value: 'sk-proj-9kF2mL8qX4vB7nR1tY5wZ3',
    tag: 'API Key',
    colorClass: 'text-rose-300',
    pixelClass: 'specimen-pixelate',
    dotColor: '#ef4444',
  },
  {
    envKey: 'AWS_ACCESS_KEY',
    value: 'AKIAIOSFODNN7EXAMPLE',
    tag: 'API Key',
    colorClass: 'text-rose-300',
    pixelClass: 'specimen-pixelate',
    dotColor: '#ef4444',
  },
  {
    envKey: 'ADMIN_EMAIL',
    value: 'maya.patel@northstar.dev',
    tag: 'Email',
    colorClass: 'text-sky-300',
    pixelClass: 'specimen-pixelate-blue',
    dotColor: '#38bdf8',
  },
  {
    envKey: 'AUTH_JWT',
    value: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWI...',
    tag: 'JWT',
    colorClass: 'text-orange-300',
    pixelClass: 'specimen-pixelate-amber',
    dotColor: '#f97316',
  },
  {
    envKey: 'TEST_CARD',
    value: '4242 4242 4242 4242',
    tag: 'Luhn valid',
    colorClass: 'text-rose-200',
    pixelClass: 'specimen-pixelate',
    dotColor: '#f43f5e',
  },
];

export function EmptyState({
  onSelectFile,
  onTrySample,
  isGeneratingSample,
  errorMessage,
}: EmptyStateProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const specimenRef = useRef<HTMLDivElement>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [splitPct, setSplitPct] = useState(38);
  const [draggingWipe, setDraggingWipe] = useState(false);
  const [previewStyle, setPreviewStyle] = useState<RedactionStyle>('blur');

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    onSelectFile(file);
  };

  const updateWipe = (clientX: number) => {
    const rect = specimenRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(8, Math.min(92, pct)));
  };

  const onWipeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingWipe(true);
    updateWipe(e.clientX);
  };

  const onWipeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingWipe) return;
    updateWipe(e.clientX);
  };

  const onWipeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingWipe) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingWipe(false);
  };

  const renderSpecimenContent = (redacted: boolean) => (
    <div className="flex h-full flex-col bg-[#0f1115]">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#14171c] px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white/[0.16]" />
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white/[0.16]" />
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white/[0.16]" />
          <span className="ml-2 truncate font-mono-tabular text-[11.5px] text-[#8d95a4]">
            ~/apps/checkout-api/.env
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap font-mono-tabular text-[10.5px] font-medium text-[#707988]">
          {redacted ? `${previewStyle.toUpperCase()} ON` : 'RAW'}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-center space-y-3 px-4 py-5 font-mono-tabular text-[11.5px] sm:space-y-3.5 sm:px-5 sm:py-6 sm:text-[13px]">
        <div className="text-[#697282]">$ cat .env.production</div>
        <div className="text-[#b8beca]">
          <span className="text-[#7d8696]">NODE_ENV=</span>production
        </div>

        {SPECIMEN_ROWS.map((row) => (
          <div key={row.envKey} className="flex items-center gap-1 overflow-hidden">
            <span className="shrink-0 text-[#7d8696]">{row.envKey}=</span>
            <span className="relative inline-flex min-w-0 items-center">
              <span
                className={`truncate ${row.colorClass} ${
                  redacted && previewStyle === 'blur' ? 'select-none blur-[6px] opacity-85' : ''
                } ${redacted && previewStyle !== 'blur' ? 'select-none opacity-0' : ''}`}
              >
                {row.value}
              </span>

              {redacted && previewStyle === 'pixelate' && (
                <span
                  aria-hidden="true"
                  className={`absolute inset-0 rounded-[2px] ${row.pixelClass}`}
                />
              )}

              {redacted && previewStyle === 'blackout' && (
                <span
                  aria-hidden="true"
                  className="absolute -inset-x-0.5 inset-y-0 rounded-[2px] bg-[#060708]"
                />
              )}
            </span>
          </div>
        ))}
      </div>

      <div className="flex h-8 shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#111317] px-4 text-[10.5px] text-[#788191]">
        <span className="flex items-center gap-3 font-mono-tabular">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />2 keys
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />1 email
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />1 JWT
          </span>
          <span className="hidden items-center gap-1.5 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />1 card
          </span>
        </span>
        <span className="font-mono-tabular text-[#67707e]">00:02.4 / 00:10.0</span>
      </div>
    </div>
  );

  return (
    <main className="flex flex-1 flex-col overflow-y-auto bg-[#0b0c0e]">
      {/* Asymmetric hero opening */}
      <div className="mx-auto flex w-full max-w-[1260px] flex-1 flex-col justify-center px-6 py-10 lg:px-10 lg:py-12">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left column: Clear statement + action surface */}
          <div className="lg:col-span-5">
            <h1 className="text-[38px] font-semibold leading-[1.06] tracking-[-0.032em] text-[#edeff3] sm:text-[48px] lg:text-[52px]">
              Redact video before it leaves your machine.
            </h1>

            <p className="mt-5 max-w-[440px] text-[15.5px] leading-[1.6] text-[#9aa2b0]">
              Veil scans screen recordings and webcam clips inside this browser tab to blur API
              keys, JWTs, payment cards, faces, and spoken PII—then exports MP4 directly with zero
              uploads.
            </p>

            {/* Primary drop / launch surface */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={`mt-8 rounded-lg border border-dashed p-5 transition-colors ${
                isDraggingFile
                  ? 'border-amber-400 bg-amber-500/[0.06]'
                  : 'border-white/[0.16] bg-[#111317] hover:border-white/[0.26]'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={isGeneratingSample}
                  className="btn-press inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2.5 text-[13.5px] font-semibold text-[#0e0f11] hover:bg-amber-400 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  Choose video file
                </button>

                <button
                  type="button"
                  onClick={onTrySample}
                  disabled={isGeneratingSample}
                  className="btn-press inline-flex items-center gap-2 rounded-md border border-white/[0.14] bg-[#181b21] px-4 py-2.5 text-[13.5px] font-medium text-[#edeff3] hover:border-white/28 hover:bg-[#20242c] disabled:opacity-50"
                >
                  {isGeneratingSample ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                      <span>Generating…</span>
                    </>
                  ) : (
                    <>
                      <Film className="h-4 w-4 text-amber-400" />
                      <span>Try sample clip</span>
                    </>
                  )}
                </button>
              </div>

              <p className="mt-3 text-[12.5px] text-[#778090]">
                Drop MP4, WebM, or MOV here. Runs offline via Web Workers & WebCodecs.
              </p>

              {errorMessage && (
                <p className="mt-2.5 text-[12.5px] text-rose-400">{errorMessage}</p>
              )}
            </div>
          </div>

          {/* Right column: Live interactive Raw vs. Redacted wipe specimen */}
          <div className="lg:col-span-7">
            <div
              ref={specimenRef}
              onPointerDown={onWipeDown}
              onPointerMove={onWipeMove}
              onPointerUp={onWipeUp}
              className="relative w-full overflow-hidden rounded-xl border border-white/[0.12] bg-[#0f1115] shadow-2xl select-none cursor-ew-resize"
              aria-label="Interactive redaction comparison preview"
            >
              {/* Raw base layer sets natural height so mobile never clips rows */}
              <div className="relative">{renderSpecimenContent(false)}</div>

              {/* Redacted overlay clipped by wipe position */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
              >
                {renderSpecimenContent(true)}
              </div>

              {/* Draggable amber split handle */}
              <div
                style={{ left: `${splitPct}%` }}
                className="pointer-events-none absolute inset-y-0 z-10 w-[2px] -translate-x-1/2 bg-amber-400"
              >
                <div className="absolute left-1/2 top-1/2 flex h-9 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-amber-400 bg-[#0b0c0e] text-amber-400 shadow-lg">
                  <Columns2 className="h-3.5 w-3.5" />
                </div>
              </div>
            </div>

            {/* Minimal control bar directly beneath the specimen */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#111317] p-0.5">
                {(['blur', 'pixelate', 'blackout'] as RedactionStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPreviewStyle(st)}
                    className={`btn-press rounded px-2.5 py-1 text-[11.5px] font-medium capitalize ${
                      previewStyle === st
                        ? 'bg-[#232730] text-[#edeff3]'
                        : 'text-[#808898] hover:text-[#cbd1db]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <span className="font-mono-tabular text-[11.5px] text-[#707988]">
                Sample values only · Drag divider to compare
              </span>
            </div>
          </div>
        </div>

        {/* Hairline-ruled benchmark ledger (no boxed cards) */}
        <div className="mt-12 grid grid-cols-1 border-t border-white/[0.08] pt-6 sm:grid-cols-3 sm:divide-x sm:divide-white/[0.08]">
          <div className="pb-5 sm:pb-0 sm:pr-8">
            <div className="font-mono-tabular text-[22px] font-medium tracking-tight text-[#edeff3]">
              82% skipped
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[#858d9c]">
              Frame-diff deduplication skips static screen frames before OCR runs (64×36 grayscale check).
            </p>
          </div>

          <div className="border-t border-white/[0.08] py-5 sm:border-t-0 sm:px-8 sm:py-0">
            <div className="font-mono-tabular text-[22px] font-medium tracking-tight text-[#edeff3]">
              154k lines/s
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[#858d9c]">
              Layered regex, Luhn card checks, and Shannon entropy filters with hashed JSON manifests.
            </p>
          </div>

          <div className="border-t border-white/[0.08] pt-5 sm:border-t-0 sm:pl-8 sm:pt-0">
            <div className="font-mono-tabular text-[22px] font-medium tracking-tight text-[#edeff3]">
              MP4 + Audio
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[#858d9c]">
              MediaPipe face blur, Whisper-tiny spoken PII bleep/mute, and WebCodecs MP4 export.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
