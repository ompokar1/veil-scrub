/// <reference lib="webworker" />
import { pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

let transcriber: AutomaticSpeechRecognitionPipeline | null = null;

interface WorkerRequest {
  type: 'transcribe';
  audio: Float32Array;
  model?: string;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== 'transcribe') return;

  const modelId = msg.model ?? 'Xenova/whisper-tiny.en';

  try {
    if (!transcriber) {
      self.postMessage({
        type: 'progress',
        progress: 0.08,
        message: 'Loading Whisper-tiny model (cached locally after first run)…',
      });

      transcriber = await pipeline('automatic-speech-recognition', modelId, {
        dtype: 'q8',
        progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
          if (info.status === 'progress' && typeof info.progress === 'number') {
            self.postMessage({
              type: 'progress',
              progress: Math.min(0.65, 0.08 + (info.progress / 100) * 0.55),
              message: `Downloading ${info.file ?? 'model'} (${Math.round(info.progress)}%)`,
            });
          }
        },
      });
    }

    self.postMessage({
      type: 'progress',
      progress: 0.72,
      message: 'Transcribing speech with word timestamps…',
    });

    const output = await transcriber(msg.audio, {
      chunk_length_s: 20,
      stride_length_s: 4,
      return_timestamps: 'word',
    });

    const result = Array.isArray(output) ? output[0] : output;
    const chunks = (result?.chunks ?? []) as Array<{
      text: string;
      timestamp: [number, number | null];
    }>;

    self.postMessage({
      type: 'done',
      text: result?.text ?? '',
      chunks,
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'Whisper transcription failed.',
    });
  }
};
