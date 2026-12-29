import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileJson, Loader2, X, Zap } from 'lucide-react';
import type {
  AudioRedactionSegment,
  RedactionSegment,
  RedactionStyle,
  ScanTelemetry,
  VideoMeta,
} from '../types';
import { buildAuditManifest } from '../engine/exporter';
import {
  checkWebCodecsSupport,
  exportRedactedVideoFast,
  type EnhancedExportArtifact,
} from '../engine/fastExporter';

interface ExportModalProps {
  meta: VideoMeta;
  segments: RedactionSegment[];
  audioSegments: AudioRedactionSegment[];
  globalStyle: RedactionStyle;
  intensity: number;
  telemetry: ScanTelemetry | null;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportModal({
  meta,
  segments,
  audioSegments,
  globalStyle,
  intensity,
  telemetry,
  onClose,
}: ExportModalProps) {
  const [status, setStatus] = useState<'ready' | 'exporting' | 'done' | 'error'>('ready');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('Ready to render redacted video in your browser.');
  const [artifact, setArtifact] = useState<EnhancedExportArtifact | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [webCodecsReady, setWebCodecsReady] = useState<boolean | null>(null);
  const [preferWebCodecs, setPreferWebCodecs] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  const activeCount = segments.filter((s) => s.enabled).length;
  const activeAudioCount = audioSegments.filter((s) => s.enabled).length;

  useEffect(() => {
    let alive = true;
    checkWebCodecsSupport(meta.width, meta.height).then((supported) => {
      if (!alive) return;
      setWebCodecsReady(supported);
      if (!supported) setPreferWebCodecs(false);
    });
    return () => {
      alive = false;
    };
  }, [meta.width, meta.height]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (artifact?.url) URL.revokeObjectURL(artifact.url);
    };
  }, [artifact]);

  const startExport = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('exporting');
    setProgress(0);
    setErrorMsg(null);

    try {
      const result = await exportRedactedVideoFast({
        meta,
        segments,
        audioSegments,
        globalStyle,
        intensity,
        preferWebCodecs,
        onProgress: (ratio, msg) => {
          setProgress(ratio);
          setMessage(msg);
        },
        signal: controller.signal,
      });
      setArtifact(result);
      setStatus('done');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setStatus('ready');
        setMessage('Export cancelled.');
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
      setStatus('error');
    }
  };

  const downloadManifest = () => {
    const json = buildAuditManifest(meta, segments, globalStyle, telemetry, audioSegments);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meta.name.replace(/\.[^.]+$/, '')}-audit-manifest.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copySummary = () => {
    const lines = [
      `Veil Redaction Summary (${meta.name})`,
      `• Resolution: ${meta.width}×${meta.height}, Duration: ${(meta.durationMs / 1000).toFixed(1)}s`,
      `• Visual masks: ${activeCount} (${globalStyle}), Audio masks: ${activeAudioCount}`,
      telemetry
        ? `• Frame-diff optimization: skipped ${telemetry.framesSkippedByDiff}/${telemetry.totalSampledFrames} frames (${telemetry.skipRatePercent}%) in ${(telemetry.scanDurationMs / 1000).toFixed(2)}s`
        : null,
      artifact
        ? `• Export: ${artifact.engine} (${artifact.speedMultiplier}x realtime, ${formatBytes(artifact.sizeBytes)})`
        : null,
    ].filter(Boolean);
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={() => status !== 'exporting' && onClose()}
    >
      <div
        className="modal-panel w-full max-w-[540px] rounded-xl border border-white/[0.12] bg-[#14161a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">Export redacted video</h2>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            className="rounded p-1 text-[#858d9b] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/[0.07] bg-[#101216] p-3 text-center">
            <div>
              <div className="font-mono-tabular text-[15px] font-semibold text-[#eceef2]">
                {activeCount}
              </div>
              <div className="text-[11px] text-[#7c8594]">Visual masks</div>
            </div>
            <div className="border-x border-white/[0.06]">
              <div className="font-mono-tabular text-[15px] font-semibold text-[#eceef2]">
                {activeAudioCount}
              </div>
              <div className="text-[11px] text-[#7c8594]">Audio masks</div>
            </div>
            <div>
              <div className="font-mono-tabular text-[15px] font-semibold text-emerald-400">
                0 B
              </div>
              <div className="text-[11px] text-[#7c8594]">Uploaded</div>
            </div>
          </div>

          {status === 'ready' && (
            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[#d4d8e0]">Export engine</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={webCodecsReady === false}
                  onClick={() => setPreferWebCodecs(true)}
                  className={`rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    preferWebCodecs
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-white/[0.08] bg-[#181b20] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#eceef2]">
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                    WebCodecs MP4
                  </div>
                  <p className="mt-1 text-[11px] text-[#858d9b]">
                    {webCodecsReady === false
                      ? 'H.264 unavailable in browser'
                      : 'Faster-than-realtime H.264 + AAC'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPreferWebCodecs(false)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    !preferWebCodecs
                      ? 'border-amber-500/60 bg-amber-500/10'
                      : 'border-white/[0.08] bg-[#181b20] hover:border-white/20'
                  }`}
                >
                  <div className="text-[12.5px] font-semibold text-[#eceef2]">MediaRecorder WebM</div>
                  <p className="mt-1 text-[11px] text-[#858d9b]">
                    Broad browser fallback (1× speed)
                  </p>
                </button>
              </div>
            </div>
          )}

          {status === 'exporting' && (
            <div className="space-y-2 py-2">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="flex items-center gap-2 text-[#e0e4ec]">
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                  {message}
                </span>
                <span className="font-mono-tabular text-amber-300">
                  {Math.round(progress * 100)}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-150"
                  style={{ width: `${Math.max(3, Math.round(progress * 100))}%` }}
                />
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-[13px] text-rose-300">
              {errorMsg}
            </div>
          )}

          {status === 'done' && artifact && (
            <div className="space-y-2.5">
              <video
                src={artifact.url}
                controls
                className="aspect-video w-full rounded-lg border border-white/[0.08] bg-black"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#98a0ad]">
                <span className="truncate font-mono-tabular text-[#d4d8e0]">
                  {artifact.filename}
                </span>
                <span className="font-mono-tabular">
                  {formatBytes(artifact.sizeBytes)} · {(artifact.elapsedMs / 1000).toFixed(1)}s ·{' '}
                  <span className="text-amber-300">{artifact.speedMultiplier}× realtime</span>
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadManifest}
                className="btn-press flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1b1e24] px-3 py-2 text-[12.5px] font-medium text-[#d4d8e0] hover:bg-[#232730]"
              >
                <FileJson className="h-3.5 w-3.5 text-amber-400" />
                Audit JSON
              </button>
              <button
                type="button"
                onClick={copySummary}
                className="btn-press flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1b1e24] px-3 py-2 text-[12.5px] font-medium text-[#d4d8e0] hover:bg-[#232730]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy stats'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {status === 'exporting' && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="btn-press rounded-lg border border-white/[0.14] px-3 py-2 text-[13px] font-medium text-[#d4d8e0] hover:bg-white/[0.08]"
                >
                  Cancel
                </button>
              )}

              {status === 'ready' || status === 'error' ? (
                <button
                  type="button"
                  onClick={startExport}
                  className="btn-press flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-[13px] font-semibold text-[#111214] hover:bg-amber-400"
                >
                  <Download className="h-4 w-4" />
                  Render & download
                </button>
              ) : null}

              {status === 'done' && artifact && (
                <a
                  href={artifact.url}
                  download={artifact.filename}
                  className="btn-press flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-[13px] font-semibold text-[#111214] hover:bg-amber-400"
                >
                  <Download className="h-4 w-4" />
                  Download {artifact.engine === 'webcodecs-mp4' ? 'MP4' : 'WebM'}
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
