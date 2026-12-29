import { useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Mic,
  ScanFace,
  ScanSearch,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CATEGORY_META,
  type AudioMaskMode,
  type AudioRedactionSegment,
  type RedactionCategory,
  type RedactionSegment,
  type RedactionStyle,
  type ScanConfig,
  type ScanTelemetry,
  type TranscriptWord,
} from '../types';

interface InspectorProps {
  segments: RedactionSegment[];
  audioSegments: AudioRedactionSegment[];
  transcriptWords: TranscriptWord[];
  selectedId: string | null;
  globalStyle: RedactionStyle;
  intensity: number;
  scanConfig: ScanConfig;
  telemetry: ScanTelemetry | null;
  isSample: boolean;
  isScanning: boolean;
  faceScanMessage: string | null;
  audioScanMessage: string | null;
  isDemoTranscript: boolean;
  onSelect: (id: string) => void;
  onJumpTo: (timeMs: number) => void;
  onToggleSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onSetSegmentStyle: (id: string, style: RedactionStyle | undefined) => void;
  onSetAllEnabled: (enabled: boolean) => void;
  onToggleAudioSegment: (id: string) => void;
  onSetAudioMode: (id: string, mode: AudioMaskMode) => void;
  onDeleteAudioSegment: (id: string) => void;
  onGlobalStyleChange: (style: RedactionStyle) => void;
  onIntensityChange: (value: number) => void;
  onScanConfigChange: (next: ScanConfig) => void;
  onRescan: (forceRealOcr?: boolean) => void;
  onScanFaces: () => void;
  onTranscribeAudio: () => void;
  onLoadDemoTranscript: () => void;
}

function fmtShort(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

export function Inspector({
  segments,
  audioSegments,
  transcriptWords,
  selectedId,
  globalStyle,
  intensity,
  scanConfig,
  telemetry,
  isSample,
  isScanning,
  faceScanMessage,
  audioScanMessage,
  isDemoTranscript,
  onSelect,
  onJumpTo,
  onToggleSegment,
  onDeleteSegment,
  onSetSegmentStyle,
  onSetAllEnabled,
  onToggleAudioSegment,
  onSetAudioMode,
  onDeleteAudioSegment,
  onGlobalStyleChange,
  onIntensityChange,
  onScanConfigChange,
  onRescan,
  onScanFaces,
  onTranscribeAudio,
  onLoadDemoTranscript,
}: InspectorProps) {
  const [tab, setTab] = useState<'detections' | 'audio' | 'settings'>('detections');
  const [filterCat, setFilterCat] = useState<RedactionCategory | 'all'>('all');

  const presentCategories = Array.from(new Set(segments.map((s) => s.category)));
  const filtered =
    filterCat === 'all' ? segments : segments.filter((s) => s.category === filterCat);
  const enabledCount = segments.filter((s) => s.enabled).length;

  const autoCategories = (
    ['api_key', 'jwt', 'card', 'secret', 'email', 'phone', 'ip', 'face'] as const
  );

  return (
    <aside className="flex h-[290px] w-full shrink-0 flex-col border-t border-white/[0.08] bg-[#14161a] lg:h-auto lg:w-[336px] lg:border-l lg:border-t-0">
      {/* Tab switcher */}
      <div className="flex h-11 shrink-0 border-b border-white/[0.08] px-1.5 pt-1.5">
        <button
          type="button"
          onClick={() => setTab('detections')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-t-md text-[12px] font-medium transition-colors ${
            tab === 'detections'
              ? 'border-b-2 border-amber-400 text-[#eceef2]'
              : 'text-[#858d9b] hover:text-[#cbd1db]'
          }`}
        >
          <span>Regions</span>
          <span className="rounded bg-white/[0.07] px-1.5 py-px font-mono-tabular text-[10.5px] text-[#c8cdd6]">
            {segments.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab('audio')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-t-md text-[12px] font-medium transition-colors ${
            tab === 'audio'
              ? 'border-b-2 border-amber-400 text-[#eceef2]'
              : 'text-[#858d9b] hover:text-[#cbd1db]'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
          <span>Audio</span>
          {audioSegments.length > 0 && (
            <span className="rounded bg-amber-500/20 px-1.5 py-px font-mono-tabular text-[10.5px] text-amber-300">
              {audioSegments.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`flex flex-1 items-center justify-center gap-1 rounded-t-md text-[12px] font-medium transition-colors ${
            tab === 'settings'
              ? 'border-b-2 border-amber-400 text-[#eceef2]'
              : 'text-[#858d9b] hover:text-[#cbd1db]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Scan</span>
        </button>
      </div>

      {/* Telemetry summary */}
      {telemetry && (
        <div className="grid grid-cols-3 border-b border-white/[0.07] bg-[#101216] px-3 py-2 text-center">
          <div>
            <div className="font-mono-tabular text-[13px] font-medium text-[#eceef2]">
              {telemetry.skipRatePercent}%
            </div>
            <div className="text-[10px] text-[#7c8594]">Diff-skipped</div>
          </div>
          <div className="border-x border-white/[0.06]">
            <div className="font-mono-tabular text-[13px] font-medium text-[#eceef2]">
              {telemetry.ocrFramesExecuted}/{telemetry.totalSampledFrames}
            </div>
            <div className="text-[10px] text-[#7c8594]">Frames run</div>
          </div>
          <div>
            <div className="font-mono-tabular text-[13px] font-medium text-[#eceef2]">
              {(telemetry.scanDurationMs / 1000).toFixed(1)}s
            </div>
            <div className="text-[10px] text-[#7c8594]">Scan time</div>
          </div>
        </div>
      )}

      {tab === 'detections' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Quick mask style & bulk toggles */}
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
            <div className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#101216] p-0.5">
              {(['blur', 'pixelate', 'blackout'] as RedactionStyle[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onGlobalStyleChange(st)}
                  className={`btn-press rounded px-2 py-1 text-[11px] font-medium capitalize ${
                    globalStyle === st
                      ? 'bg-[#252932] text-[#eceef2]'
                      : 'text-[#858d9b] hover:text-[#cbd1db]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {segments.length > 0 && (
              <button
                type="button"
                onClick={() => onSetAllEnabled(enabledCount < segments.length)}
                className="text-[11.5px] font-medium text-amber-400 hover:text-amber-300"
              >
                {enabledCount < segments.length ? 'Enable all' : 'Disable all'}
              </button>
            )}
          </div>

          {/* Filter pills */}
          {presentCategories.length > 1 && (
            <div className="flex flex-wrap gap-1 border-b border-white/[0.06] px-3 py-2">
              <button
                type="button"
                onClick={() => setFilterCat('all')}
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  filterCat === 'all'
                    ? 'bg-white/[0.14] text-white'
                    : 'bg-white/[0.04] text-[#858d9b] hover:text-[#cbd1db]'
                }`}
              >
                All
              </button>
              {presentCategories.map((c) => {
                const meta = CATEGORY_META[c];
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFilterCat(c)}
                    className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      filterCat === c
                        ? 'bg-white/[0.16] text-white'
                        : 'bg-white/[0.04] text-[#858d9b] hover:text-[#cbd1db]'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
                    {meta.short}
                  </button>
                );
              })}
            </div>
          )}

          {/* Regions list */}
          <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1.5">
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-[13px] font-medium text-[#b7beca]">No regions found</p>
                <p className="mt-1 text-[12px] text-[#77808f]">
                  Scan this clip or press <kbd className="rounded bg-white/[0.08] px-1">D</kbd> to draw a manual box.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRescan(false)}
                    disabled={isScanning}
                    className="btn-press inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-[12px] font-semibold text-[#111214] hover:bg-amber-400 disabled:opacity-45"
                  >
                    <ScanSearch className="h-3.5 w-3.5" />
                    Scan OCR
                  </button>
                  <button
                    type="button"
                    onClick={onScanFaces}
                    disabled={isScanning}
                    className="btn-press inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#1b1e24] px-3 py-1.5 text-[12px] font-medium text-[#e0e4ec] hover:bg-[#232730] disabled:opacity-45"
                  >
                    <ScanFace className="h-3.5 w-3.5 text-lime-400" />
                    Scan faces
                  </button>
                </div>
              </div>
            ) : (
              filtered.map((seg) => {
                const cat = CATEGORY_META[seg.category];
                const isSelected = seg.id === selectedId;
                return (
                  <div
                    key={seg.id}
                    onClick={() => {
                      onSelect(seg.id);
                      onJumpTo(seg.startMs + 80);
                    }}
                    className={`cursor-pointer rounded-lg border p-2.5 transition-colors ${
                      isSelected
                        ? 'border-amber-500/50 bg-[#1d2129]'
                        : 'border-white/[0.06] bg-[#181b20] hover:border-white/[0.14]'
                    } ${!seg.enabled ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="truncate text-[12.5px] font-medium text-[#e4e7ed]">
                            {seg.label}
                          </span>
                        </div>
                        <div className="mt-1 truncate font-mono-tabular text-[11.5px] text-[#98a0ad]">
                          {seg.maskedText}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSegment(seg.id);
                          }}
                          title={seg.enabled ? 'Hide redaction' : 'Enable redaction'}
                          className="rounded p-1 text-[#858d9b] hover:bg-white/[0.08] hover:text-white"
                        >
                          {seg.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSegment(seg.id);
                          }}
                          title="Delete region"
                          className="rounded p-1 text-[#858d9b] hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#77808f]">
                      <span className="font-mono-tabular">
                        {fmtShort(seg.startMs)} → {fmtShort(seg.endMs)}
                      </span>

                      <select
                        value={seg.style ?? ''}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onSetSegmentStyle(
                            seg.id,
                            e.target.value ? (e.target.value as RedactionStyle) : undefined
                          )
                        }
                        aria-label="Region mask style"
                        className="rounded border border-white/[0.08] bg-[#121418] px-1.5 py-0.5 text-[10.5px] text-[#c8cdd6] focus:border-amber-500 focus:outline-none"
                      >
                        <option value="">Default ({globalStyle})</option>
                        <option value="blur">Blur</option>
                        <option value="pixelate">Pixelate</option>
                        <option value="blackout">Blackout</option>
                      </select>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'audio' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 space-y-3">
          <div className="space-y-2">
            <button
              type="button"
              disabled={isScanning || Boolean(audioScanMessage)}
              onClick={onTranscribeAudio}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2 text-[12.5px] font-semibold text-[#111214] hover:bg-amber-400 disabled:opacity-50"
            >
              {audioScanMessage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="truncate px-1">{audioScanMessage}</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Transcribe audio (Whisper-tiny)</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isScanning}
              onClick={onLoadDemoTranscript}
              className="btn-press flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1b1e24] py-1.5 text-[12px] font-medium text-[#d4d8e0] hover:bg-[#232730] disabled:opacity-45"
            >
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <span>Load sample transcript</span>
            </button>

            <p className="text-[11px] leading-relaxed text-[#737c8c]">
              Whisper-tiny runs locally in a Web Worker with word timestamps to mute or bleep spoken
              emails, phone numbers, cards, and keys.
            </p>
          </div>

          {audioSegments.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#98a0ad]">
                <span className="font-medium text-[#d4d8e0]">Flagged audio intervals</span>
                {isDemoTranscript && (
                  <span className="rounded bg-white/[0.06] px-1.5 py-px text-[10px] text-[#98a0ad]">
                    Sample
                  </span>
                )}
              </div>

              {audioSegments.map((seg) => {
                const cat = CATEGORY_META[seg.category];
                return (
                  <div
                    key={seg.id}
                    onClick={() => onJumpTo(seg.startMs + 40)}
                    className={`cursor-pointer rounded-lg border border-white/[0.06] bg-[#181b20] p-2.5 hover:border-white/[0.16] ${
                      !seg.enabled ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="truncate text-[12px] font-medium text-[#e4e7ed]">
                          {seg.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleAudioSegment(seg.id);
                          }}
                          className="rounded p-1 text-[#858d9b] hover:bg-white/[0.08] hover:text-white"
                          title={seg.enabled ? 'Bypass audio mask' : 'Enable audio mask'}
                        >
                          {seg.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteAudioSegment(seg.id);
                          }}
                          className="rounded p-1 text-[#858d9b] hover:bg-rose-500/15 hover:text-rose-400"
                          title="Delete audio mask"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-1 truncate font-mono-tabular text-[11px] text-[#98a0ad]">
                      {seg.maskedText}
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <span className="font-mono-tabular text-[10.5px] text-[#77808f]">
                        {fmtShort(seg.startMs)} → {fmtShort(seg.endMs)}
                      </span>
                      <div className="flex rounded border border-white/[0.08] bg-[#101216] p-0.5">
                        {(['bleep', 'mute'] as AudioMaskMode[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSetAudioMode(seg.id, mode);
                            }}
                            className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium capitalize ${
                              seg.mode === mode
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-[#858d9b] hover:text-white'
                            }`}
                          >
                            {mode === 'mute' ? (
                              <VolumeX className="h-2.5 w-2.5" />
                            ) : (
                              <Volume2 className="h-2.5 w-2.5" />
                            )}
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {transcriptWords.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11.5px] font-medium text-[#d4d8e0]">Transcript</div>
              <div className="rounded-lg border border-white/[0.06] bg-[#101216] p-2.5 leading-relaxed text-[12px] text-[#b7beca]">
                {transcriptWords.map((w, i) => (
                  <button
                    key={`${w.startMs}_${i}`}
                    type="button"
                    onClick={() => onJumpTo(w.startMs)}
                    className={`mr-1 inline rounded px-0.5 transition-colors hover:bg-white/[0.1] ${
                      w.flaggedCategory
                        ? 'bg-rose-500/20 font-medium text-rose-200 underline decoration-rose-400/60'
                        : ''
                    }`}
                  >
                    {w.flaggedCategory ? '••••' : w.text}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-5">
          {/* Redaction appearance */}
          <div>
            <h3 className="text-[12px] font-medium text-[#d4d8e0]">Mask style</h3>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(['blur', 'pixelate', 'blackout'] as RedactionStyle[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => onGlobalStyleChange(st)}
                  className={`btn-press rounded-md border py-1.5 text-[12px] font-medium capitalize ${
                    globalStyle === st
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-white/[0.08] bg-[#181b20] text-[#a3abb8] hover:border-white/20'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {globalStyle !== 'blackout' && (
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[#98a0ad]">
                    {globalStyle === 'blur' ? 'Blur radius' : 'Pixel block size'}
                  </span>
                  <span className="font-mono-tabular text-[#d4d8e0]">{intensity}px</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={32}
                  value={intensity}
                  onChange={(e) => onIntensityChange(Number(e.target.value))}
                  className="mt-1.5 w-full"
                />
              </div>
            )}
          </div>

          <div className="h-px bg-white/[0.06]" />

          {/* Scanner parameters */}
          <div className="space-y-3">
            <h3 className="text-[12px] font-medium text-[#d4d8e0]">Scanner tuning</h3>

            <div>
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-[#98a0ad]">Sample rate</span>
                <span className="font-mono-tabular text-[#d4d8e0]">{scanConfig.fps} fps</span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1">
                {[0.5, 1, 2, 4].map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => onScanConfigChange({ ...scanConfig, fps })}
                    className={`btn-press rounded border py-1 font-mono-tabular text-[11px] ${
                      scanConfig.fps === fps
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                        : 'border-white/[0.08] bg-[#181b20] text-[#98a0ad] hover:border-white/20'
                    }`}
                  >
                    {fps}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-[#98a0ad]">Frame-diff skip threshold</span>
                <span className="font-mono-tabular text-[#d4d8e0]">{scanConfig.diffThreshold}</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={scanConfig.diffThreshold}
                onChange={(e) =>
                  onScanConfigChange({ ...scanConfig, diffThreshold: Number(e.target.value) })
                }
                className="mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-[#98a0ad]">Box safety padding</span>
                <span className="font-mono-tabular text-[#d4d8e0]">{scanConfig.paddingPx}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                value={scanConfig.paddingPx}
                onChange={(e) =>
                  onScanConfigChange({ ...scanConfig, paddingPx: Number(e.target.value) })
                }
                className="mt-1.5 w-full"
              />
            </div>
          </div>

          <div className="h-px bg-white/[0.06]" />

          {/* Category toggles */}
          <div>
            <h3 className="text-[12px] font-medium text-[#d4d8e0]">Detectors</h3>
            <div className="mt-2 space-y-1.5">
              {autoCategories.map((catKey) => {
                const cat = CATEGORY_META[catKey];
                const checked = scanConfig.enabledCategories[catKey];
                return (
                  <label
                    key={catKey}
                    className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.05] bg-[#181b20] px-2.5 py-1.5 hover:border-white/[0.12]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: cat.color }} />
                      <span className="truncate text-[12px] text-[#dde1e8]">{cat.label}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        onScanConfigChange({
                          ...scanConfig,
                          enabledCategories: {
                            ...scanConfig.enabledCategories,
                            [catKey]: e.target.checked,
                          },
                        })
                      }
                      className="h-3.5 w-3.5 accent-amber-500"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => onRescan(false)}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2 text-[12.5px] font-semibold text-[#111214] hover:bg-amber-400 disabled:opacity-45"
            >
              <ScanSearch className="h-4 w-4" />
              <span>Re-scan secrets (OCR)</span>
            </button>

            <button
              type="button"
              disabled={isScanning || Boolean(faceScanMessage)}
              onClick={onScanFaces}
              className="btn-press flex w-full items-center justify-center gap-2 rounded-lg border border-lime-500/30 bg-lime-500/10 py-2 text-[12.5px] font-medium text-lime-300 hover:bg-lime-500/20 disabled:opacity-45"
            >
              {faceScanMessage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="truncate px-1">{faceScanMessage}</span>
                </>
              ) : (
                <>
                  <ScanFace className="h-4 w-4" />
                  <span>Detect faces (MediaPipe)</span>
                </>
              )}
            </button>

            {isSample && (
              <button
                type="button"
                disabled={isScanning}
                onClick={() => onRescan(true)}
                className="btn-press flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1b1e24] py-2 text-[12px] font-medium text-[#d4d8e0] hover:bg-[#232730] disabled:opacity-45"
              >
                <Zap className="h-3.5 w-3.5 text-amber-400" />
                <span>Run real Tesseract OCR worker</span>
              </button>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
