import { useEffect, useRef } from 'react';

export type CrtMode = 'stars' | 'scan' | 'telemetry' | 'blur' | 'pixelate' | 'blackout';

interface CrtScreenCanvasProps {
  mode: CrtMode;
  mouseNorm: { x: number; y: number };
}

/**
 * Renders live, subtle 60fps graphics inside the curved CRT glass of `/crt-host.jpg`.
 * Blends with `mix-blend-mode: screen` so the monitor's natural glass reflections stay visible.
 */
export function CrtScreenCanvas({ mode, mouseNorm }: CrtScreenCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef(mouseNorm);
  mouseRef.current = mouseNorm;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 360;
    const h = 300;
    canvas.width = w;
    canvas.height = h;

    // Seed delicate CRT stars/dust
    const stars = Array.from({ length: 68 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.15 + 0.3,
      alpha: Math.random() * 0.55 + 0.15,
      speed: Math.random() * 0.14 + 0.03,
      twinkle: Math.random() * Math.PI * 2,
    }));

    let raf = 0;
    let start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);

      // Extremely faint warm-cool CRT vignette glow following pointer
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;
      const glow = ctx.createRadialGradient(
        w * (0.35 + mx * 0.3),
        h * (0.35 + my * 0.3),
        6,
        w * 0.5,
        h * 0.5,
        w * 0.65
      );
      glow.addColorStop(0, 'rgba(180, 195, 220, 0.09)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      if (mode === 'stars') {
        for (const s of stars) {
          const px = (s.x + t * s.speed * 18 + (mx - 0.5) * -14 + w) % w;
          const py = (s.y + (my - 0.5) * -10 + h) % h;
          const a = s.alpha * (0.65 + 0.35 * Math.sin(t * 1.8 + s.twinkle));
          ctx.fillStyle = `rgba(235, 240, 250, ${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 'scan') {
        // Scrolling code lines with live scanning beam & redaction rectangles
        ctx.font = '500 13px "IBM Plex Mono", monospace';
        const rows = [
          { k: 'OPENAI=', secret: 'sk-proj-9kF2...', y: 54 },
          { k: 'NODE=', secret: 'production', y: 92, safe: true },
          { k: 'AWS_ID=', secret: 'AKIAIOSFODNN...', y: 130 },
          { k: 'EMAIL=', secret: 'maya@north.dev', y: 168 },
          { k: 'JWT=', secret: 'eyJhbGciOiJI...', y: 206 },
          { k: 'CARD=', secret: '4242 4242 4242', y: 244 },
        ];
        const scanY = ((t * 78) % (h + 40)) - 20;

        for (const r of rows) {
          ctx.fillStyle = 'rgba(220, 226, 236, 0.55)';
          ctx.fillText(r.k, 30, r.y);
          const kw = ctx.measureText(r.k).width;
          if (r.safe) {
            ctx.fillStyle = 'rgba(200, 208, 220, 0.65)';
            ctx.fillText(r.secret, 30 + kw + 4, r.y);
          } else {
            const passed = scanY > r.y - 6;
            if (passed) {
              ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
              ctx.fillRect(30 + kw + 2, r.y - 13, 182, 18);
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
              ctx.lineWidth = 1;
              ctx.strokeRect(30 + kw + 2, r.y - 13, 182, 18);
            } else {
              ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
              ctx.fillText(r.secret, 30 + kw + 4, r.y);
            }
          }
        }

        // Sweep line
        const sweep = ctx.createLinearGradient(0, scanY - 18, 0, scanY + 2);
        sweep.addColorStop(0, 'rgba(245, 158, 11, 0)');
        sweep.addColorStop(1, 'rgba(245, 158, 11, 0.45)');
        ctx.fillStyle = sweep;
        ctx.fillRect(0, scanY - 18, w, 20);
      } else if (mode === 'telemetry') {
        // Voice/audio-inspired oscilloscope waveform + crisp tabular metrics
        ctx.strokeStyle = 'rgba(235, 240, 248, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 28; x <= w - 28; x += 3) {
          const norm = (x - 28) / (w - 56);
          const env = Math.sin(norm * Math.PI);
          const wave =
            Math.sin(norm * 20 + t * 5.2) * 0.55 +
            Math.sin(norm * 43 - t * 3.1) * 0.28 +
            Math.sin(norm * 11 + t * 2.2) * 0.17;
          const y = h * 0.42 + wave * env * 44;
          if (x === 28) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.font = '500 13px "IBM Plex Mono", monospace';
        ctx.fillStyle = 'rgba(235, 240, 248, 0.72)';
        ctx.fillText('DIFF SKIP', 34, 214);
        ctx.fillText('LINES/SEC', 142, 214);
        ctx.fillText('IOU TRACK', 252, 214);

        ctx.font = '600 19px "IBM Plex Mono", monospace';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.fillText('82%', 34, 240);
        ctx.fillText('154K', 142, 240);
        ctx.fillText('30:1', 252, 240);
      } else {
        // Live Blur / Pixelate / Blackout demonstration inside the CRT
        ctx.font = '500 14px "IBM Plex Mono", monospace';
        ctx.fillStyle = 'rgba(235, 240, 248, 0.65)';
        ctx.fillText(`MODE // ${mode.toUpperCase()}`, 34, 62);

        const bars = [
          { y: 108, w: 256, label: 'sk-proj-9kF2mL8qX4' },
          { y: 158, w: 210, label: 'maya@northstar.dev' },
          { y: 208, w: 238, label: '4242 4242 4242 4242' },
        ];

        for (const b of bars) {
          if (mode === 'blur') {
            ctx.save();
            ctx.filter = 'blur(6px)';
            ctx.fillStyle = 'rgba(248, 180, 180, 0.85)';
            ctx.font = '500 18px "IBM Plex Mono", monospace';
            ctx.fillText(b.label, 34, b.y + 18);
            ctx.restore();
            ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            ctx.strokeRect(30, b.y - 4, b.w, 30);
          } else if (mode === 'pixelate') {
            const bs = 10;
            for (let px = 30; px < 30 + b.w; px += bs) {
              for (let py = b.y - 4; py < b.y + 24; py += bs) {
                const v = Math.sin(px * 0.13 + py * 0.27 + Math.floor(t * 3) * 0.4) * 0.5 + 0.5;
                ctx.fillStyle = `rgba(220, 228, 240, ${(0.18 + v * 0.52).toFixed(2)})`;
                ctx.fillRect(px, py, bs - 1, bs - 1);
              }
            }
          } else {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
            ctx.fillRect(30, b.y - 4, b.w, 30);
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(30, b.y - 4, b.w, 30);
            ctx.setLineDash([]);
          }
        }
      }

      // Ultra-subtle CRT scanlines across glass
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      for (let y = 0; y < h; y += 3) {
        ctx.fillRect(0, y, w, 1);
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute mix-blend-screen opacity-90"
      style={{
        left: '52.2%',
        top: '19.5%',
        width: '21.5%',
        height: '32.6%',
        borderRadius: '11% / 9%',
        transform: 'perspective(680px) rotateY(-8deg) rotateZ(-0.4deg)',
      }}
      aria-hidden="true"
    />
  );
}
