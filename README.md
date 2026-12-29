# Veil — Browser-Only Video & Audio Privacy Scrubber

**Veil** detects and redacts sensitive secrets—API keys, JWT tokens, payment cards, emails, phone numbers, faces, and spoken PII—directly inside videos and screen recordings **100% client-side**. No video frames, audio tracks, or credentials ever leave the browser tab.

## Features

- **Zero-upload visual OCR:** Scans screen recordings with a `tesseract.js` Web Worker + `64×36` Rec. 709 grayscale **frame-diff deduplicator** to skip static frames automatically.
- **Multi-stage PII & credential engine (`src/engine/detectors.ts`):** Combines provider regexes (OpenAI, AWS, GitHub, Stripe, Slack, Google, JWT), **Luhn mod-10 card validation**, **Shannon entropy filtering**, and FNV-1a fingerprinting (no raw secrets saved in audit manifests).
- **Face blurring (`src/engine/faceEngine.ts`):** Lazy-loads `@mediapipe/tasks-vision` BlazeFace (WebGPU delegate) with frame-diff skipping and IoU track merging for webcam/meeting clips.
- **Audio PII redaction (`src/engine/audioEngine.ts`, `src/engine/whisperWorker.ts`):** Runs **Whisper-tiny** (`@huggingface/transformers`, `q8`) in a dedicated Web Worker with word-level timestamps + spoken-email/digit normalization (`"maya dot patel at northstar dot dev"` → `maya.patel@northstar.dev`), applying **mute** or **1 kHz bleep** masks live and during export. Includes a clearly labeled **Load sample transcript** option for instant testing.
- **Faster-than-realtime MP4 export (`src/engine/fastExporter.ts`):** Uses **WebCodecs (`VideoEncoder` / `AudioEncoder`) + `mp4-muxer`** for deterministic H.264 + AAC export with explicit `.close()` frame lifecycle cleanup, falling back cleanly to `MediaRecorder` WebM when unsupported.
- **Interactive studio UI:** Real-time Blur / Pixelate / Blackout canvas masks, draggable **Raw vs. Redacted Compare** wipe, drag/resize/draw bounding boxes, trimmable multi-track Timeline (including a dedicated Audio lane), Undo/Redo, and **Audit Manifest v2 JSON** export.

## Architecture

```mermaid
flowchart LR
  Video["Local Video File / Sample Clip"] --> Diff["Frame-Diff Deduplicator (64x36 L1)"]
  Diff --> OCR["Tesseract.js Worker (OCR)"]
  Diff --> Face["MediaPipe BlazeFace (GPU)"]
  Video --> AudioCtx["AudioContext (16kHz PCM)"] --> Whisper["Whisper-tiny Worker (ASR)"]
  OCR --> Det["Detectors (Regex + Luhn + Entropy)"]
  Whisper --> Det
  Det --> IoU["IoU Track Smoother"]
  Face --> IoU
  IoU --> Studio["Live Canvas Studio & Timeline"]
  Studio --> Export["WebCodecs + mp4-muxer (.mp4) / WebM Fallback"]
  Studio --> Audit["Audit Manifest v2 JSON (Hashed, No Raw Keys)"]
```

## Measured Benchmarks (`npm run benchmark`)

Measured locally on Node v24.19.0 (`scripts/benchmark.ts`):

| Component | Metric | Measured Result |
| --- | --- | --- |
| Secret/PII Detector (`12`-line synthetic corpus) | Precision / Recall | **100% / 100%** (`TP=9, FP=0, FN=0`) |
| Secret/PII Detector throughput (`6,000` line runs) | Lines / sec | **154,800 lines/sec** |
| Frame-Diff Deduplicator (`64×36` grayscale, `10,000` runs) | Cost per frame | **3.25 µs/frame** |
| Demo screen recording (`10s`, `1280×720`, `1 fps`) | Static frames skipped | **82%** (`2/11` frames analyzed) |
| IoU Track Smoother (`30` jittery frame hits) | Track compression | **30:1** (`30 → 1` smooth track) |

## Quick Start

```bash
npm install
npm run dev        # Start local Vite dev server (COOP/COEP enabled)
npm test           # Run Vitest suite (16 unit tests)
npm run benchmark  # Reproduce detector, frame-diff, and IoU benchmarks
npm run build      # Type-check and build production dist/
```

## Deploy to Vercel

`vercel.json` is pre-configured with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` headers so `SharedArrayBuffer` works out of the box:

```bash
npx vercel --prod
```

## Resume Bullet Points

- *Built **Veil**, a 100% client-side video & audio privacy scrubber (React, TypeScript, Web Workers, WebCodecs, WebAssembly) that detects and redacts API keys, JWTs, payment cards, faces, and spoken PII with zero server uploads.*
- *Engineered a layered PII detection pipeline (regex, Luhn mod-10 validation, Shannon entropy scoring, spoken-email normalization) benchmarked at **154.8k lines/sec** with **3.25 µs/frame** grayscale frame-diff deduplication (skipping **82%** of static screen-recording frames).*
- *Implemented **MediaPipe BlazeFace** face tracking and an in-browser **Whisper-tiny** Web Worker for word-timestamped audio muting/bleeping, unified via an **IoU track smoother** (**30:1** frame-hit compression).*
- *Built a deterministic **WebCodecs (`VideoEncoder`/`AudioEncoder`) + `mp4-muxer`** MP4 exporter with explicit `VideoFrame`/`AudioData` lifecycle cleanup, sample-level audio redaction, and hashed JSON audit manifests.*

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `←` / `→` | Step 1s (`Shift` for 5s) |
| `D` | Toggle manual box draw mode |
| `Delete` / `Backspace` | Remove selected region |
| `Ctrl/Cmd + Z` | Undo (`Shift` to redo) |
| `Esc` | Exit draw mode / deselect |
