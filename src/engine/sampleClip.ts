import type { VideoMeta } from '../types';

/**
 * Generates a realistic 10-second synthetic screen-recording WebM clip
 * entirely in the browser using Canvas + MediaRecorder.
 * All credentials shown in the clip are deliberately fake demo values.
 */
export async function generateSampleClip(): Promise<VideoMeta> {
  // Explicitly load every IBM Plex Mono weight/size used on the canvas before measuring text bounds
  if (typeof document !== 'undefined' && document.fonts?.load) {
    try {
      await Promise.all([
        document.fonts.load('500 22px "IBM Plex Mono"'),
        document.fonts.load('400 22px "IBM Plex Mono"'),
        document.fonts.load('500 28px "IBM Plex Mono"'),
        document.fonts.load('400 24px "IBM Plex Mono"'),
        document.fonts.load('600 20px "Inter"'),
      ]);
      await document.fonts.ready;
    } catch {
      // Fallback gracefully if offline
    }
  }

  const width = 1280;
  const height = 720;
  const durationMs = 10000;
  const fps = 30;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm;codecs=vp8';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_600_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const recordedHints: NonNullable<VideoMeta['sampleHints']> = [];
  const captureHint = (
    category: NonNullable<VideoMeta['sampleHints']>[number]['category'],
    label: string,
    maskedText: string,
    xPx: number,
    baselineYPx: number,
    textWidthPx: number,
    fontPx: number,
    startMs: number,
    endMs: number
  ) => {
    // Always record the latest measured bounds so late-loaded fonts never shrink a box
    const existingIdx = recordedHints.findIndex((h) => h.label === label && h.startMs === startMs);
    const topPx = baselineYPx - fontPx * 0.84;
    const heightPx = fontPx * 1.12;
    const extraW = Math.max(12, fontPx * 0.55);
    const entry = {
      category,
      label,
      maskedText,
      box: {
        x: Math.max(0, (xPx - 2) / width),
        y: Math.max(0, topPx / height),
        w: Math.min(1, (textWidthPx + extraW) / width),
        h: Math.min(1, heightPx / height),
      },
      startMs,
      endMs,
    };
    if (existingIdx >= 0) {
      recordedHints[existingIdx] = entry;
    } else {
      recordedHints.push(entry);
    }
  };

  const drawFrame = (tMs: number) => {
    // Background OS-like desktop
    ctx.fillStyle = '#121417';
    ctx.fillRect(0, 0, width, height);

    // Subtle grid dots
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let x = 32; x < width; x += 32) {
      for (let y = 32; y < height; y += 32) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // Scene 1 (0 - 5.4s): Terminal window showing fake .env keys & AWS token
    if (tMs < 5400) {
      drawWindow(ctx, 88, 74, 1104, 572, 'zsh — ~/apps/checkout-api/.env');
      ctx.font = '500 22px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#7e8794';
      ctx.fillText('$ cat .env.production', 132, 168);

      const lines: Array<{
        k: string;
        v: string;
        c: string;
        hint?: { category: NonNullable<VideoMeta['sampleHints']>[number]['category']; label: string; maskedText: string };
      }> = [
        { k: 'NODE_ENV', v: 'production', c: '#d1d5db' },
        { k: 'PORT', v: '8080', c: '#d1d5db' },
        {
          k: 'OPENAI_API_KEY',
          v: 'sk-proj-9kF2mL8qX4vB7nR1tY5wZ3pC6hD0jK',
          c: '#fca5a5',
          hint: { category: 'api_key', label: 'OpenAI Key', maskedText: 'sk-p…0jK' },
        },
        {
          k: 'AWS_ACCESS_KEY_ID',
          v: 'AKIAIOSFODNN7EXAMPLE',
          c: '#fca5a5',
          hint: { category: 'api_key', label: 'AWS Access Key', maskedText: 'AKIA…MPLE' },
        },
        {
          k: 'ADMIN_EMAIL',
          v: 'maya.patel@northstar.dev',
          c: '#93c5fd',
          hint: { category: 'email', label: 'Email', maskedText: 'ma••••@northstar.dev' },
        },
        {
          k: 'SUPPORT_PHONE',
          v: '+1 415-555-0194',
          c: '#5eead4',
          hint: { category: 'phone', label: 'Phone Number', maskedText: '•••••••0194' },
        },
        {
          k: 'AUTH_JWT',
          v: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123xyz',
          c: '#fdba74',
          hint: { category: 'jwt', label: 'JWT Token', maskedText: 'eyJh…3xyz' },
        },
      ];

      lines.forEach((row, i) => {
        const y = 232 + i * 54;
        ctx.fillStyle = '#9ca3af';
        const prefix = `${row.k}=`;
        ctx.fillText(prefix, 132, y);
        const offset = ctx.measureText(prefix).width;
        const valWidth = ctx.measureText(row.v).width;
        ctx.fillStyle = row.c;
        ctx.fillText(row.v, 132 + offset, y);

        if (row.hint) {
          captureHint(
            row.hint.category,
            row.hint.label,
            row.hint.maskedText,
            132 + offset,
            y,
            valWidth,
            22,
            0,
            5390
          );
        }
      });

      // Blinking cursor
      if (Math.floor(tMs / 450) % 2 === 0) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(132, 594, 13, 24);
      }

      ctx.font = '500 16px "Inter", sans-serif';
      ctx.fillStyle = 'rgba(236, 238, 242, 0.45)';
      ctx.fillText('DEMO RECORDING · FAKE VALUES ONLY', 88, 682);
    } else {
      // Scene 2 (5.4s - 10s): Browser billing panel with card + contact email
      drawWindow(ctx, 110, 82, 1060, 556, 'console.northstar.dev/billing');

      ctx.fillStyle = '#181b20';
      roundRect(ctx, 152, 154, 976, 120, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.stroke();

      ctx.font = '600 20px "Inter", sans-serif';
      ctx.fillStyle = '#eceef2';
      ctx.fillText('Billing Account', 184, 198);

      ctx.font = '400 22px "IBM Plex Mono", monospace';
      const ownerPrefix = 'owner: ';
      const ownerEmail = 'ops-billing@northstar.dev';
      const ownerPrefixW = ctx.measureText(ownerPrefix).width;
      const ownerEmailW = ctx.measureText(ownerEmail).width;
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(`${ownerPrefix}${ownerEmail}`, 184, 242);
      captureHint(
        'email',
        'Email',
        'op••••••@northstar.dev',
        184 + ownerPrefixW,
        242,
        ownerEmailW,
        22,
        5400,
        10000
      );

      // Payment card row
      ctx.fillStyle = '#181b20';
      roundRect(ctx, 152, 304, 976, 146, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 20px "Inter", sans-serif';
      ctx.fillStyle = '#eceef2';
      ctx.fillText('Saved Payment Method (Visa)', 184, 348);

      ctx.font = '500 28px "IBM Plex Mono", monospace';
      const cardText = '4242 4242 4242 4242';
      ctx.fillStyle = '#fda4af';
      ctx.fillText(cardText, 184, 404);
      captureHint(
        'card',
        'Payment Card',
        '•••• •••• •••• 4242',
        184,
        404,
        ctx.measureText(cardText).width,
        28,
        5400,
        10000
      );

      ctx.font = '400 20px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('EXP 09/29', 640, 402);

      // Recovery phone
      ctx.fillStyle = '#181b20';
      roundRect(ctx, 152, 480, 976, 114, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 18px "Inter", sans-serif';
      ctx.fillStyle = '#eceef2';
      ctx.fillText('2FA Recovery Phone', 184, 522);
      ctx.font = '400 24px "IBM Plex Mono", monospace';
      const phoneText = '+1 212-555-0148';
      ctx.fillStyle = '#5eead4';
      ctx.fillText(phoneText, 184, 566);
      captureHint(
        'phone',
        'Phone Number',
        '•••••••0148',
        184,
        566,
        ctx.measureText(phoneText).width,
        24,
        5400,
        10000
      );

      ctx.font = '500 16px "Inter", sans-serif';
      ctx.fillStyle = 'rgba(236, 238, 242, 0.45)';
      ctx.fillText('DEMO RECORDING · FAKE VALUES ONLY', 110, 676);
    }

    // Subtle playback progress line at bottom edge
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, height - 4, width, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, height - 4, (tMs / durationMs) * width, 4);
  };

  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.start();

    const start = performance.now();
    const step = () => {
      const elapsed = performance.now() - start;
      if (elapsed >= durationMs) {
        drawFrame(durationMs);
        recorder.stop();
        return;
      }
      drawFrame(elapsed);
      requestAnimationFrame(step);
    };
    drawFrame(0);
    // Guarantee Scene 2 hints are measured with the exact same canvas font state
    drawFrame(6000);
    drawFrame(0);
    requestAnimationFrame(step);
  });

  const blob = new Blob(chunks, { type: mimeType });
  const url = URL.createObjectURL(blob);

  return {
    name: 'sample-demo-recording.webm',
    url,
    width,
    height,
    durationMs,
    sizeBytes: blob.size,
    isSample: true,
    sampleHints: recordedHints,
  };
}

function drawWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string
) {
  ctx.fillStyle = '#0c0e11';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Titlebar
  ctx.fillStyle = '#15181d';
  roundRectTop(ctx, x, y, w, 46, 14);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y + 46);
  ctx.lineTo(x + w, y + 46);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  // Window dots
  ['#ef4444', '#f59e0b', '#22c55e'].forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x + 24 + idx * 20, y + 23, 6, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText(title, x + 94, y + 28);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function roundRectTop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
