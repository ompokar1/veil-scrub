import { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyState } from './components/EmptyState';
import { ExportModal } from './components/ExportModal';
import { Header } from './components/Header';
import { Inspector } from './components/Inspector';
import { Timeline } from './components/Timeline';
import { VideoStage } from './components/VideoStage';
import {
  detectSpokenSecrets,
  getDemoSpokenChunks,
  transcribeVideoAudio,
} from './engine/audioEngine';
import { DEFAULT_ENABLED_CATEGORIES } from './engine/detectors';
import { scanVideoForFaces } from './engine/faceEngine';
import { scanVideoForSecrets, type ScanProgress } from './engine/ocrEngine';
import { generateSampleClip } from './engine/sampleClip';
import type {
  AudioMaskMode,
  AudioRedactionSegment,
  NormalizedBox,
  RedactionSegment,
  RedactionStyle,
  ScanConfig,
  ScanTelemetry,
  TranscriptWord,
  VideoMeta,
} from './types';

const INITIAL_SCAN_CONFIG: ScanConfig = {
  fps: 1,
  diffThreshold: 3,
  enabledCategories: { ...DEFAULT_ENABLED_CATEGORIES },
  paddingPx: 8,
};

function readVideoMeta(file: File): Promise<VideoMeta> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.src = url;
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      if (!v.duration || !Number.isFinite(v.duration)) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read video duration. Try an MP4 or WebM file.'));
        return;
      }
      resolve({
        name: file.name,
        url,
        width: v.videoWidth || 1280,
        height: v.videoHeight || 720,
        durationMs: Math.round(v.duration * 1000),
        sizeBytes: file.size,
        isSample: false,
      });
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unsupported video format in this browser.'));
    };
  });
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const faceAbortRef = useRef<AbortController | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);
  const bleepCtxRef = useRef<AudioContext | null>(null);
  const bleepOscRef = useRef<OscillatorNode | null>(null);

  const [video, setVideo] = useState<VideoMeta | null>(null);
  const [segments, setSegments] = useState<RedactionSegment[]>([]);
  const [audioSegments, setAudioSegments] = useState<AudioRedactionSegment[]>([]);
  const [transcriptWords, setTranscriptWords] = useState<TranscriptWord[]>([]);
  const [isDemoTranscript, setIsDemoTranscript] = useState(false);

  const [past, setPast] = useState<RedactionSegment[][]>([]);
  const [future, setFuture] = useState<RedactionSegment[][]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [globalStyle, setGlobalStyle] = useState<RedactionStyle>('blur');
  const [intensity, setIntensity] = useState(14);
  const [drawMode, setDrawMode] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [showBoxes, setShowBoxes] = useState(true);

  const [scanConfig, setScanConfig] = useState<ScanConfig>(INITIAL_SCAN_CONFIG);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [faceScanMessage, setFaceScanMessage] = useState<string | null>(null);
  const [audioScanMessage, setAudioScanMessage] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<ScanTelemetry | null>(null);

  const [isGeneratingSample, setIsGeneratingSample] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isScanning =
    (scanProgress !== null &&
      scanProgress.phase !== 'done' &&
      scanProgress.phase !== 'cancelled') ||
    Boolean(faceScanMessage);

  // Stop any live bleep oscillator cleanly
  const stopBleep = useCallback(() => {
    try {
      bleepOscRef.current?.stop();
    } catch {
      // ignore
    }
    bleepOscRef.current = null;
  }, []);

  // Live preview audio mute/bleep while video plays
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !isPlaying || audioSegments.length === 0) {
      if (v) v.volume = 1;
      stopBleep();
      return;
    }
    const active = audioSegments.find(
      (a) => a.enabled && currentTimeMs >= a.startMs && currentTimeMs <= a.endMs
    );
    if (!active) {
      v.volume = 1;
      stopBleep();
      return;
    }
    v.volume = 0;
    if (active.mode === 'bleep' && !bleepOscRef.current) {
      try {
        if (!bleepCtxRef.current) bleepCtxRef.current = new AudioContext();
        const ctx = bleepCtxRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 1000;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        bleepOscRef.current = osc;
      } catch {
        // ignore autoplay restrictions
      }
    } else if (active.mode === 'mute') {
      stopBleep();
    }
  }, [isPlaying, currentTimeMs, audioSegments, stopBleep]);

  const commitSegments = useCallback(
    (next: RedactionSegment[]) => {
      setPast((prev) => [...prev.slice(-24), segments]);
      setFuture([]);
      setSegments(next);
    },
    [segments]
  );

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setFuture((f) => [segments, ...f.slice(0, 24)]);
      setSegments(previous);
      return prev.slice(0, -1);
    });
  }, [segments]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p.slice(-24), segments]);
      setSegments(next);
      return prev.slice(1);
    });
  }, [segments]);

  const runScan = useCallback(
    async (target: VideoMeta, config: ScanConfig, forceOcrOnSample = false) => {
      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;
      setErrorMsg(null);

      try {
        const result = await scanVideoForSecrets(
          target,
          config,
          (progress) => setScanProgress(progress),
          controller.signal,
          { forceOcrOnSample }
        );
        setSegments((prev) => {
          const keep = prev.filter((s) => s.category === 'manual' || s.category === 'face');
          return [...result.segments, ...keep].sort((a, b) => a.startMs - b.startMs);
        });
        setPast([]);
        setFuture([]);
        setTelemetry((prev) => ({
          ...result.telemetry,
          facesDetected: prev?.facesDetected,
          audioRegionsDetected: prev?.audioRegionsDetected,
        }));
        setTimeout(() => setScanProgress(null), 900);
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          setScanProgress(null);
          return;
        }
        setScanProgress(null);
        setErrorMsg(err instanceof Error ? err.message : 'Scan failed.');
      }
    },
    []
  );

  const handleScanFaces = useCallback(async () => {
    if (!video) return;
    faceAbortRef.current?.abort();
    const controller = new AbortController();
    faceAbortRef.current = controller;
    setErrorMsg(null);
    setFaceScanMessage('Loading BlazeFace…');

    try {
      const result = await scanVideoForFaces(
        video,
        {
          fps: Math.max(1, scanConfig.fps),
          diffThreshold: scanConfig.diffThreshold,
          paddingPx: scanConfig.paddingPx,
        },
        (p) => setFaceScanMessage(p.message),
        controller.signal
      );
      setSegments((prev) => {
        const nonFace = prev.filter((s) => s.category !== 'face');
        return [...nonFace, ...result.segments].sort((a, b) => a.startMs - b.startMs);
      });
      setTelemetry((prev) =>
        prev
          ? { ...prev, facesDetected: result.facesDetected }
          : {
              totalSampledFrames: 0,
              ocrFramesExecuted: 0,
              framesSkippedByDiff: 0,
              skipRatePercent: 0,
              scanDurationMs: 0,
              videoDurationMs: video.durationMs,
              detectionsRaw: result.facesDetected,
              tracksMerged: result.facesDetected,
              scanFps: scanConfig.fps,
              facesDetected: result.facesDetected,
            }
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Face detection failed.');
      }
    } finally {
      setFaceScanMessage(null);
    }
  }, [video, scanConfig]);

  const handleTranscribeAudio = useCallback(async () => {
    if (!video) return;
    audioAbortRef.current?.abort();
    const controller = new AbortController();
    audioAbortRef.current = controller;
    setErrorMsg(null);
    setIsDemoTranscript(false);
    setAudioScanMessage('Preparing audio…');

    try {
      const result = await transcribeVideoAudio(video.url, {
        enabledCategories: scanConfig.enabledCategories,
        defaultMode: 'bleep',
        onProgress: (_ratio, msg) => setAudioScanMessage(msg),
        signal: controller.signal,
      });
      setTranscriptWords(result.words);
      setAudioSegments(result.segments);
      setTelemetry((prev) =>
        prev ? { ...prev, audioRegionsDetected: result.segments.length } : prev
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Audio transcription failed.');
      }
    } finally {
      setAudioScanMessage(null);
    }
  }, [video, scanConfig.enabledCategories]);

  const handleLoadDemoTranscript = useCallback(() => {
    const detected = detectSpokenSecrets(getDemoSpokenChunks(), {
      enabled: scanConfig.enabledCategories,
      defaultMode: 'bleep',
    });
    setTranscriptWords(detected.words);
    setAudioSegments(detected.segments);
    setIsDemoTranscript(true);
    setTelemetry((prev) =>
      prev ? { ...prev, audioRegionsDetected: detected.segments.length } : prev
    );
  }, [scanConfig.enabledCategories]);

  const loadVideo = useCallback(
    (meta: VideoMeta) => {
      if (video?.url) URL.revokeObjectURL(video.url);
      stopBleep();
      setVideo(meta);
      setSegments([]);
      setAudioSegments([]);
      setTranscriptWords([]);
      setIsDemoTranscript(false);
      setPast([]);
      setFuture([]);
      setSelectedId(null);
      setCurrentTimeMs(0);
      setIsPlaying(false);
      setTelemetry(null);
      setErrorMsg(null);
      setDrawMode(false);
      setCompareMode(false);
      void runScan(meta, scanConfig, false);
    },
    [video, scanConfig, runScan, stopBleep]
  );

  const handleSelectFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const meta = await readVideoMeta(file);
      loadVideo(meta);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not open video file.');
    }
  };

  const handleTrySample = async () => {
    setErrorMsg(null);
    setIsGeneratingSample(true);
    try {
      const meta = await generateSampleClip();
      loadVideo(meta);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate sample video.');
    } finally {
      setIsGeneratingSample(false);
    }
  };

  const handleSeek = useCallback((timeMs: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.max(0, Math.min((v.duration || 0) * 1000, timeMs));
    v.currentTime = clamped / 1000;
    setCurrentTimeMs(clamped);
  }, []);

  const handleCreateManualBox = (box: NormalizedBox) => {
    if (!video) return;
    const id = `manual_${Date.now().toString(36)}`;
    const startMs = Math.max(0, currentTimeMs - 2000);
    const endMs = Math.min(video.durationMs, currentTimeMs + 3000);
    const next: RedactionSegment = {
      id,
      category: 'manual',
      label: 'Manual Region',
      maskedText: 'Custom mask',
      fingerprint: id,
      confidence: 1,
      box,
      startMs,
      endMs: Math.max(endMs, Math.min(video.durationMs, startMs + 1000)),
      enabled: true,
    };
    commitSegments([...segments, next].sort((a, b) => a.startMs - b.startMs));
    setSelectedId(id);
    setDrawMode(false);
  };

  const handleUpdateBox = (id: string, box: NormalizedBox, commit = false) => {
    const updated = segments.map((s) => (s.id === id ? { ...s, box } : s));
    if (commit) commitSegments(updated);
    else setSegments(updated);
  };

  const handleTrimSegment = (id: string, startMs: number, endMs: number, commit = false) => {
    const updated = segments.map((s) => (s.id === id ? { ...s, startMs, endMs } : s));
    if (commit) commitSegments(updated);
    else setSegments(updated);
  };

  const handleToggleSegment = (id: string) => {
    commitSegments(segments.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)));
  };

  const handleDeleteSegment = useCallback(
    (id: string) => {
      commitSegments(segments.filter((s) => s.id !== id));
      setSelectedId((curr) => (curr === id ? null : curr));
    },
    [commitSegments, segments]
  );

  const handleSetSegmentStyle = (id: string, style: RedactionStyle | undefined) => {
    commitSegments(segments.map((s) => (s.id === id ? { ...s, style } : s)));
  };

  const handleSetAllEnabled = (enabled: boolean) => {
    commitSegments(segments.map((s) => ({ ...s, enabled })));
  };

  const handleToggleAudioSegment = (id: string) => {
    setAudioSegments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
    );
  };

  const handleSetAudioMode = (id: string, mode: AudioMaskMode) => {
    setAudioSegments((prev) => prev.map((a) => (a.id === id ? { ...a, mode } : a)));
  };

  const handleDeleteAudioSegment = (id: string) => {
    setAudioSegments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleNewVideo = () => {
    scanAbortRef.current?.abort();
    faceAbortRef.current?.abort();
    audioAbortRef.current?.abort();
    stopBleep();
    if (video?.url) URL.revokeObjectURL(video.url);
    setVideo(null);
    setSegments([]);
    setAudioSegments([]);
    setTranscriptWords([]);
    setTelemetry(null);
    setScanProgress(null);
    setFaceScanMessage(null);
    setAudioScanMessage(null);
    setSelectedId(null);
    setIsPlaying(false);
  };

  // Global keyboard shortcuts
  useEffect(() => {
    if (!video) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        const v = videoRef.current;
        if (!v) return;
        if (v.paused || v.ended) {
          if (v.ended) v.currentTime = 0;
          v.play().then(() => setIsPlaying(true)).catch(() => {});
        } else {
          v.pause();
          setIsPlaying(false);
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(currentTimeMs - (e.shiftKey ? 5000 : 1000));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSeek(currentTimeMs + (e.shiftKey ? 5000 : 1000));
      } else if (e.key.toLowerCase() === 'd') {
        setDrawMode((d) => !d);
      } else if (e.key === 'Escape') {
        setDrawMode(false);
        setSelectedId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSegment(selectedId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [video, currentTimeMs, selectedId, handleSeek, handleUndo, handleRedo, handleDeleteSegment]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      faceAbortRef.current?.abort();
      audioAbortRef.current?.abort();
      stopBleep();
      void bleepCtxRef.current?.close();
    };
  }, [stopBleep]);

  const activeMaskTotal =
    segments.filter((s) => s.enabled).length + audioSegments.filter((a) => a.enabled).length;

  return (
    <div className={`flex h-full min-h-0 flex-col ${video ? 'bg-[#0e0f11] text-[#eceef2]' : 'bg-[#b5b6b9] text-[#111214]'}`}>
      {video && (
        <Header
          video={video}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          isBusy={isScanning}
          activeCount={activeMaskTotal}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onNewVideo={handleNewVideo}
          onOpenExport={() => {
            videoRef.current?.pause();
            setIsPlaying(false);
            stopBleep();
            setExportOpen(true);
          }}
        />
      )}

      {!video ? (
        <EmptyState
          onSelectFile={handleSelectFile}
          onTrySample={handleTrySample}
          isGeneratingSample={isGeneratingSample}
          errorMessage={errorMsg}
        />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col">
          {errorMsg && (
            <div className="border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-[12.5px] text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <VideoStage
              meta={video}
              videoRef={videoRef}
              currentTimeMs={currentTimeMs}
              isPlaying={isPlaying}
              segments={segments}
              selectedId={selectedId}
              globalStyle={globalStyle}
              intensity={intensity}
              drawMode={drawMode}
              compareMode={compareMode}
              showBoxes={showBoxes}
              scanProgress={scanProgress}
              onTimeUpdate={setCurrentTimeMs}
              onPlayingChange={setIsPlaying}
              onSelectSegment={setSelectedId}
              onUpdateBox={handleUpdateBox}
              onCreateManualBox={handleCreateManualBox}
              onToggleDrawMode={() => setDrawMode((d) => !d)}
              onToggleCompareMode={() => setCompareMode((c) => !c)}
              onToggleShowBoxes={() => setShowBoxes((b) => !b)}
              onCancelScan={() => scanAbortRef.current?.abort()}
            />

            <Inspector
              segments={segments}
              audioSegments={audioSegments}
              transcriptWords={transcriptWords}
              selectedId={selectedId}
              globalStyle={globalStyle}
              intensity={intensity}
              scanConfig={scanConfig}
              telemetry={telemetry}
              isSample={video.isSample}
              isScanning={isScanning}
              faceScanMessage={faceScanMessage}
              audioScanMessage={audioScanMessage}
              isDemoTranscript={isDemoTranscript}
              onSelect={setSelectedId}
              onJumpTo={handleSeek}
              onToggleSegment={handleToggleSegment}
              onDeleteSegment={handleDeleteSegment}
              onSetSegmentStyle={handleSetSegmentStyle}
              onSetAllEnabled={handleSetAllEnabled}
              onToggleAudioSegment={handleToggleAudioSegment}
              onSetAudioMode={handleSetAudioMode}
              onDeleteAudioSegment={handleDeleteAudioSegment}
              onGlobalStyleChange={setGlobalStyle}
              onIntensityChange={setIntensity}
              onScanConfigChange={setScanConfig}
              onRescan={(forceRealOcr) => runScan(video, scanConfig, forceRealOcr)}
              onScanFaces={handleScanFaces}
              onTranscribeAudio={handleTranscribeAudio}
              onLoadDemoTranscript={handleLoadDemoTranscript}
            />
          </div>

          <Timeline
            durationMs={video.durationMs}
            currentTimeMs={currentTimeMs}
            segments={segments}
            audioSegments={audioSegments}
            selectedId={selectedId}
            onSeek={handleSeek}
            onSelect={setSelectedId}
            onTrimSegment={handleTrimSegment}
          />
        </main>
      )}

      {exportOpen && video && (
        <ExportModal
          meta={video}
          segments={segments}
          audioSegments={audioSegments}
          globalStyle={globalStyle}
          intensity={intensity}
          telemetry={telemetry}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
