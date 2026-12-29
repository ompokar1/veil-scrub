import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, RotateCcw, Upload, Volume2, VolumeX } from 'lucide-react';
import { CrtScreenCanvas, type CrtMode } from './CrtScreenCanvas';

interface EmptyStateProps {
  onSelectFile: (file: File) => void;
  onTrySample: () => void;
  isGeneratingSample: boolean;
  errorMessage: string | null;
}

type DialogueNodeId = 'intro' | 'how' | 'benchmarks' | 'masks';

interface DialogueNode {
  id: DialogueNodeId;
  prompt: string;
  crtMode: CrtMode;
  progress: number;
  actions: Array<{
    label: string;
    kind: 'sample' | 'upload' | 'goto' | 'crt';
    target?: DialogueNodeId;
    crt?: CrtMode;
  }>;
}

const DIALOGUE_NODES: Record<DialogueNodeId, DialogueNode> = {
  intro: {
    id: 'intro',
    prompt:
      "If you need to share a screen recording without leaking keys, faces, or spoken emails, I'm here. What are we scrubbing?",
    crtMode: 'stars',
    progress: 0.16,
    actions: [
      { label: 'Try sample clip', kind: 'sample' },
      { label: 'Upload a video', kind: 'upload' },
      { label: 'How it works', kind: 'goto', target: 'how' },
      { label: 'See benchmarks', kind: 'goto', target: 'benchmarks' },
    ],
  },
  how: {
    id: 'how',
    prompt:
      'Zero uploads. I sample frames with a 64×36 diff check, run OCR and BlazeFace locally, transcribe audio with Whisper-tiny, and export MP4 via WebCodecs.',
    crtMode: 'scan',
    progress: 0.45,
    actions: [
      { label: 'Try sample clip', kind: 'sample' },
      { label: 'Upload a video', kind: 'upload' },
      { label: 'Preview mask styles', kind: 'goto', target: 'masks' },
      { label: 'See benchmarks', kind: 'goto', target: 'benchmarks' },
    ],
  },
  benchmarks: {
    id: 'benchmarks',
    prompt:
      'Measured locally: 154k lines/sec secret detection, 100% precision and recall on the synthetic corpus, 82% static frames skipped, and 30:1 IoU track merging.',
    crtMode: 'telemetry',
    progress: 0.74,
    actions: [
      { label: 'Try sample clip', kind: 'sample' },
      { label: 'Upload a video', kind: 'upload' },
      { label: 'Preview mask styles', kind: 'goto', target: 'masks' },
      { label: 'How it works', kind: 'goto', target: 'how' },
    ],
  },
  masks: {
    id: 'masks',
    prompt:
      'Pick how I hide sensitive regions inside the monitor—Gaussian blur, mosaic pixelation, or clean blackout. Audio gets muted or 1 kHz bleeped.',
    crtMode: 'blur',
    progress: 0.92,
    actions: [
      { label: 'Blur', kind: 'crt', crt: 'blur' },
      { label: 'Pixelate', kind: 'crt', crt: 'pixelate' },
      { label: 'Blackout', kind: 'crt', crt: 'blackout' },
      { label: 'Try sample clip', kind: 'sample' },
    ],
  },
};

const INITIAL_HISTORY =
  "I'm Veil, a browser-only video and audio privacy scrubber. Everything stays right inside this tab.";

export function EmptyState({
  onSelectFile,
  onTrySample,
  isGeneratingSample,
  errorMessage,
}: EmptyStateProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const soundCtxRef = useRef<AudioContext | null>(null);

  const [nodeId, setNodeId] = useState<DialogueNodeId>('intro');
  const [crtOverride, setCrtOverride] = useState<CrtMode | null>(null);
  const [historyText, setHistoryText] = useState<string>(INITIAL_HISTORY);
  const [typedLength, setTypedLength] = useState<number>(0);
  const [soundOn, setSoundOn] = useState<boolean>(false);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [copiedNote, setCopiedNote] = useState<boolean>(false);
  const [mouseNorm, setMouseNorm] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  const node = DIALOGUE_NODES[nodeId];
  const activeCrtMode = crtOverride ?? node.crtMode;
  const displayedPrompt = node.prompt.slice(0, typedLength);

  const playTick = useCallback(
    (freq = 640, dur = 0.03) => {
      if (!soundOn) return;
      try {
        if (!soundCtxRef.current) soundCtxRef.current = new AudioContext();
        const ctx = soundCtxRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.value = 0.018;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + dur);
      } catch {
        // ignore autoplay restrictions
      }
    },
    [soundOn]
  );

  // Subtle typewriter reveal for the active assistant line
  useEffect(() => {
    setTypedLength(0);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setTypedLength(node.prompt.length);
      return;
    }

    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 2;
      if (idx >= node.prompt.length) {
        setTypedLength(node.prompt.length);
        window.clearInterval(timer);
      } else {
        setTypedLength(idx);
      }
    }, 18);

    return () => window.clearInterval(timer);
  }, [node]);

  useEffect(() => {
    return () => {
      void soundCtxRef.current?.close();
    };
  }, []);

  const handleGoTo = (target: DialogueNodeId) => {
    playTick(520, 0.04);
    setHistoryText(node.prompt);
    setCrtOverride(null);
    setNodeId(target);
  };

  const handleReset = () => {
    playTick(380, 0.05);
    setHistoryText(INITIAL_HISTORY);
    setCrtOverride(null);
    setNodeId('intro');
  };

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    onSelectFile(file);
  };

  const handleCopyPrivacyNote = () => {
    playTick(760, 0.03);
    navigator.clipboard
      ?.writeText('https://github.com/ompokar1/veil-scrub')
      .then(() => {
        setCopiedNote(true);
        setTimeout(() => setCopiedNote(false), 1600);
      })
      .catch(() => {});
  };

  return (
    <div
      onMouseMove={(e) => {
        setMouseNorm({
          x: Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth))),
          y: Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight))),
        });
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        handleFiles(e.dataTransfer.files);
      }}
      className="relative flex min-h-full w-full flex-col overflow-hidden bg-[#b5b6b9] text-[#111214] lg:h-full"
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {/* Minimal transparent floating header */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between px-6 lg:px-10">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={handleReset}
            className="text-[18px] font-semibold tracking-[-0.03em] text-[#111214] hover:opacity-70 transition-opacity"
          >
            Veil<sup className="ml-0.5 text-[10px] font-medium">®</sup>
          </button>

          {/* Subtle minimalist redaction emblem */}
          <svg
            width="28"
            height="18"
            viewBox="0 0 28 18"
            fill="none"
            className="hidden text-[#111214] sm:block"
            aria-hidden="true"
          >
            <path d="M2 14C6 4 22 4 26 14" stroke="currentColor" strokeWidth="1.4" />
            <line x1="6" y1="9" x2="22" y2="9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="9" cy="9" r="1.6" fill="currentColor" />
            <circle cx="19" cy="9" r="1.6" fill="currentColor" />
          </svg>
        </div>

        <button
          type="button"
          onClick={() => {
            playTick(700, 0.035);
            inputRef.current?.click();
          }}
          disabled={isGeneratingSample}
          className="btn-press flex items-center gap-2 text-[15px] font-medium text-[#111214] hover:opacity-65 disabled:opacity-45"
        >
          <Upload className="h-4 w-4 sm:hidden" />
          <span>Open clip</span>
        </button>
      </header>

      {/* Studio backdrop + CRT host figure + live screen overlay */}
      <div className="relative flex flex-1 flex-col lg:static lg:block">
        {/* Desktop full-bleed studio stage / Mobile top showcase framing CRT dead-center */}
        <div className="pointer-events-none relative h-[46vh] min-h-[290px] w-full overflow-hidden lg:absolute lg:inset-0 lg:h-auto lg:min-h-0">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 60% 42%, #cccdcf 0%, #b5b6b9 55%, #97989c 100%)',
            }}
          />

          {/* Aspect-locked image + live CRT screen canvas so coordinates NEVER drift */}
          <div className="absolute inset-0 flex items-start justify-end overflow-hidden lg:items-end lg:justify-center">
            <div className="relative aspect-[16/9] h-full shrink-0 translate-x-[12%] sm:translate-x-[6%] lg:min-h-full lg:min-w-full lg:h-auto lg:translate-x-0">
              <img
                src="/crt-host.jpg"
                alt="Veil interactive CRT studio figure"
                className="block h-full w-full select-none object-cover object-center"
                draggable={false}
              />
              <CrtScreenCanvas mode={activeCrtMode} mouseNorm={mouseNorm} />
            </div>
          </div>
        </div>

        {/* Left guided dialogue column on desktop / clean full-bleed white panel on mobile */}
        <div className="relative z-20 flex flex-1 flex-col justify-center rounded-t-2xl bg-white px-6 py-7 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] lg:pointer-events-none lg:absolute lg:inset-y-0 lg:left-0 lg:w-[440px] lg:flex-none lg:rounded-none lg:bg-transparent lg:px-10 lg:py-0 lg:shadow-none">
          <div className="pointer-events-auto max-w-[330px]">
            {/* Previous message blurred above active prompt */}
            <p
              aria-hidden="true"
              className="mb-5 text-[15px] leading-[1.4] text-[#1a1c20]/65 blur-[3.5px] select-none transition-opacity duration-300"
            >
              {historyText}
            </p>

            {/* Active typewriter message with block cursor */}
            <p className="min-h-[78px] text-[17px] font-normal leading-[1.38] tracking-[-0.01em] text-[#111214]">
              {displayedPrompt}
              <span
                className="ml-1 inline-block h-[15px] w-[7px] translate-y-[2px] bg-[#111214] animate-pulse"
                aria-hidden="true"
              />
            </p>

            {/* Rounded white guided dialogue pills */}
            <div className="mt-5 flex flex-wrap gap-2">
              {node.actions.map((action) => {
                const isPrimary = action.kind === 'sample';
                const isActiveCrt = action.kind === 'crt' && activeCrtMode === action.crt;

                return (
                  <button
                    key={action.label}
                    type="button"
                    disabled={isGeneratingSample}
                    onClick={() => {
                      if (action.kind === 'sample') {
                        playTick(720, 0.045);
                        onTrySample();
                      } else if (action.kind === 'upload') {
                        playTick(660, 0.04);
                        inputRef.current?.click();
                      } else if (action.kind === 'goto' && action.target) {
                        handleGoTo(action.target);
                      } else if (action.kind === 'crt' && action.crt) {
                        playTick(600, 0.035);
                        setCrtOverride(action.crt);
                      }
                    }}
                    className={`btn-press inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors disabled:opacity-55 ${
                      isActiveCrt || isPrimary
                        ? 'bg-[#111214] text-white hover:bg-[#24262b]'
                        : 'border border-black/[0.08] bg-white text-[#111214] hover:bg-[#111214] hover:text-white'
                    }`}
                  >
                    {isPrimary && isGeneratingSample && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>{isPrimary && isGeneratingSample ? 'Generating…' : action.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Subtle frosted metadata/link pill */}
            <button
              type="button"
              onClick={handleCopyPrivacyNote}
              className="btn-press mt-2.5 inline-flex items-center gap-2 rounded-full bg-black/[0.08] px-3.5 py-1.5 text-[11.5px] text-[#2a2d33] hover:bg-black/[0.13] lg:bg-white/45 lg:backdrop-blur-xs"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              <span>Local only · github.com/ompokar1/veil-scrub</span>
              {copiedNote ? (
                <Check className="h-3 w-3 text-emerald-700" />
              ) : (
                <Copy className="h-3 w-3 opacity-60" />
              )}
            </button>

            {errorMessage && (
              <p className="mt-3 text-[12.5px] font-medium text-rose-700">{errorMessage}</p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom corner controls (reset + audio toggle) */}
      <button
        type="button"
        onClick={handleReset}
        title="Reset conversation"
        aria-label="Reset conversation"
        className="btn-press fixed bottom-5 left-5 z-30 hidden h-9 w-9 items-center justify-center rounded-full bg-[#111214] text-white shadow-md hover:bg-[#262930] lg:flex"
      >
        <RotateCcw className="h-4 w-4" />
      </button>

      <div
        className="fixed bottom-5 right-5 z-30 hidden flex-col items-center gap-1 rounded-full bg-[#111214] p-1 shadow-md lg:flex"
        role="group"
        aria-label="UI sound toggle"
      >
        <button
          type="button"
          onClick={() => setSoundOn(true)}
          title="Enable subtle UI clicks"
          aria-label="Enable sound"
          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            soundOn ? 'bg-white text-[#111214]' : 'text-white/60 hover:text-white'
          }`}
        >
          <Volume2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setSoundOn(false)}
          title="Mute UI clicks"
          aria-label="Mute sound"
          className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            !soundOn ? 'bg-white text-[#111214]' : 'text-white/60 hover:text-white'
          }`}
        >
          <VolumeX className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Razor-thin bottom progress line */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 hidden h-[2.5px] bg-black/[0.08] lg:block">
        <div
          className="h-full bg-[#111214] transition-[width] duration-500 ease-out"
          style={{ width: `${Math.round(node.progress * 100)}%` }}
        />
      </div>

      {/* Full-viewport drag-drop overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#b5b6b9]/85 backdrop-blur-sm">
          <div className="rounded-2xl border border-dashed border-[#111214] bg-white/90 px-8 py-6 text-center shadow-xl">
            <p className="text-[18px] font-semibold tracking-tight text-[#111214]">
              Drop video to open Veil Studio
            </p>
            <p className="mt-1 text-[13px] text-[#555b66]">
              Processed locally inside this browser tab — zero uploads.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
