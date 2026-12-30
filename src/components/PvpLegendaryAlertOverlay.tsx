import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { playSfx } from '../utils/sfx';

export interface PvpLegendaryAlertOverlayProps {
  opponentName: string;
  eyebrow?: string;
  message?: string;
  onDone: () => void;
}

// 16x16 pixel-art party popper cone pointing up-right
const CONE_SPRITE = [
  '..........yy....',
  '.........yGGy...',
  '........yGyyGy..',
  '.......yGrrrrGy.',
  '......yGrWWWWry.',
  '.....yGrWbbbbry.',
  '....yGrWbWWWWry.',
  '...yGrWbrrrrry..',
  '..yGrWbrWWWWy...',
  '..yGrrbrbbby....',
  '.yGrWbrWWby.....',
  '.yGrrrbbby......',
  'yGrrWWbby.......',
  'yGrrrrby........',
  'yGGGGby.........',
  '.yyyyy..........',
];

// 12x9 pixel-art clapping hands icon (open & clap frames)
const CLAP_OPEN = [
  '..yy....yy..',
  '.yPPy..yPPy.',
  '.yPPy..yPPy.',
  'yPPPy..yPPPy',
  'yPPPy..yPPPy',
  'yPPy....yPPy',
  'yPPy....yPPy',
  '.yPy....yPy.',
  '..yy....yy..',
];

const CLAP_CLOSED = [
  '....y..y....',
  '..w..yy..w..',
  '....yPPy....',
  '...yPPPPy...',
  '...yPPPPy...',
  '...yPPPPy...',
  '....yPPy....',
  '....yPPy....',
  '.....yy.....',
];

const PALETTE: Record<string, string> = {
  y: '#3b1d0a',
  G: '#f59e0b',
  r: '#ef4444',
  W: '#fef3c7',
  b: '#38bdf8',
  P: '#fcd34d',
  w: '#ffffff',
};

const CONFETTI_COLORS = [
  '#fbbf24',
  '#38bdf8',
  '#f43f5e',
  '#34d399',
  '#c084fc',
  '#fde047',
  '#fb923c',
];

const CROWD_CALLOUTS = [
  { text: 'BOO!!', color: '#fb7185', side: -1, delay: 0.35 },
  { text: 'CLAP!', color: '#fde047', side: 1, delay: 0.55 },
  { text: 'NO WAY!', color: '#38bdf8', side: -1, delay: 0.95 },
  { text: 'BOOOO!', color: '#f43f5e', side: 1, delay: 1.35 },
  { text: 'SO LUCKY!', color: '#c084fc', side: -1, delay: 1.75 },
];

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vrot: number;
  isStar: boolean;
  isRibbon: boolean;
  life: number;
  age: number;
}

export function PvpLegendaryAlertOverlay({
  opponentName,
  eyebrow = '★ LEGENDARY PULL ★',
  message,
  onDone,
}: PvpLegendaryAlertOverlayProps) {
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const cleanName = (opponentName.trim() || 'Rival').slice(0, 18);
  const airText = message ?? `${cleanName} got a 5★!`;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    playSfx('rival_legendary', sfxEnabled);
  }, [sfxEnabled]);

  useEffect(() => {
    if (prefersReducedMotion) {
      const id = window.setTimeout(() => onDoneRef.current(), 2600);
      return () => window.clearTimeout(id);
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let W = 560;
    let H = 260;

    const getTextMetrics = () => {
      const textSize = W < 440 ? 14 : 18;
      ctx.font = `900 ${textSize}px Georgia, "Times New Roman", serif`;
      const metrics = ctx.measureText(airText);
      const padX = 16;
      const boxW = Math.min(W - 96, metrics.width + padX * 2);
      const boxH = textSize + 18;
      return { textSize, boxW, boxH };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      W = Math.max(320, Math.round(rect.width));
      H = Math.max(220, Math.round(rect.height));
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };

    resize();

    const { boxW: initBoxW } = getTextMetrics();
    const initConeOffsetX = Math.min(W * 0.36, initBoxW / 2 + 28);
    const leftX = W * 0.5 - initConeOffsetX;
    const rightX = W * 0.5 + initConeOffsetX;
    const baseY = H * 0.56;

    const particles: ConfettiParticle[] = [];
    for (let side = 0; side < 2; side++) {
      const ox = side === 0 ? leftX + 14 : rightX - 14;
      const dir = side === 0 ? 1 : -1;
      for (let i = 0; i < 32; i++) {
        const angle = -Math.PI * (0.2 + Math.random() * 0.44);
        const speed = 155 + Math.random() * 225;
        const isStar = i % 6 === 0;
        particles.push({
          x: ox,
          y: baseY - 12,
          vx: Math.cos(angle) * speed * dir,
          vy: Math.sin(angle) * speed,
          size: isStar ? 3.5 : 4 + Math.floor(Math.random() * 3),
          color: isStar ? '#fde047' : CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 11,
          isStar,
          isRibbon: !isStar && i % 3 === 0,
          life: 2.2 + Math.random() * 1.3,
          age: 0,
        });
      }
    }

    const callouts = CROWD_CALLOUTS.map((c, idx) => ({
      ...c,
      x: W * 0.5 + c.side * Math.min(W * 0.32, initBoxW * 0.48 + (idx % 2) * 26),
      y: H * 0.58 - (idx % 3) * 14,
    }));

    const drawPixelGrid = (
      grid: string[],
      x: number,
      y: number,
      pixelSize: number,
      flipX = false,
      rot = 0,
      scale = 1
    ) => {
      const rows = grid.length;
      const cols = grid[0].length;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(flipX ? -scale : scale, scale);
      const ox = (-cols * pixelSize) / 2;
      const oy = (-rows * pixelSize) / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ch = grid[r][c];
          if (ch === '.') continue;
          ctx.fillStyle = PALETTE[ch] || '#fff';
          ctx.fillRect(
            Math.round(ox + c * pixelSize),
            Math.round(oy + r * pixelSize),
            pixelSize,
            pixelSize
          );
        }
      }
      ctx.restore();
    };

    const drawPixelStar = (cx: number, cy: number, size: number, color: string, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = color;
      const s = Math.max(2, Math.round(size));
      ctx.fillRect(cx - s * 0.5, cy - s * 1.5, s, s * 3);
      ctx.fillRect(cx - s * 1.5, cy - s * 0.5, s * 3, s);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - s * 0.35, cy - s * 0.35, s * 0.7, s * 0.7);
      ctx.restore();
    };

    const startTime = performance.now();
    let lastTime = startTime;

    const drawFrame = (now: number) => {
      const t = (now - startTime) / 1000;
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      ctx.clearRect(0, 0, W, H);

      const { textSize, boxW, boxH } = getTextMetrics();
      const driftY = Math.min(20, t * 7);
      const centerY = H * 0.52 - driftY;
      const coneOffsetX = Math.min(W * 0.36, boxW / 2 + 28);

      // Golden burst flash ring at t = 0..0.65s
      if (t < 0.65) {
        const p = t / 0.65;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.5;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(W * 0.5, centerY, 26 + p * 145, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Party popper cones tucked closely beside the air text
      const recoil = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) : 0;
      const coneScale = 1 + recoil * 0.22;
      const coneAlpha = t > 3.2 ? Math.max(0, 1 - (t - 3.2) / 0.6) : 1;
      ctx.save();
      ctx.globalAlpha = coneAlpha;
      drawPixelGrid(
        CONE_SPRITE,
        W * 0.5 - coneOffsetX - recoil * 7,
        centerY + 14 + recoil * 5,
        2.8,
        false,
        -0.15 - recoil * 0.18,
        coneScale
      );
      drawPixelGrid(
        CONE_SPRITE,
        W * 0.5 + coneOffsetX + recoil * 7,
        centerY + 14 + recoil * 5,
        2.8,
        true,
        0.15 + recoil * 0.18,
        coneScale
      );

      // Rhythmic pixel clapping hands flanking closely above the banner
      if (t > 0.12 && t < 3.4) {
        const clapClosed = Math.floor(t / 0.18) % 2 === 0;
        const clapSprite = clapClosed ? CLAP_CLOSED : CLAP_OPEN;
        const bob = clapClosed ? -3 : 0;
        const clapAlpha = t > 2.9 ? Math.max(0, 1 - (t - 2.9) / 0.5) : 1;
        const clapOffsetX = Math.min(W * 0.32, boxW / 2 + 8);
        ctx.globalAlpha = clapAlpha;
        drawPixelGrid(
          clapSprite,
          W * 0.5 - clapOffsetX,
          centerY - boxH / 2 - 20 + bob,
          2.5,
          false,
          -0.1,
          1
        );
        drawPixelGrid(
          clapSprite,
          W * 0.5 + clapOffsetX,
          centerY - boxH / 2 - 20 + bob,
          2.5,
          true,
          0.1,
          1
        );
      }
      ctx.restore();

      // Update & draw confetti + pixel stars
      for (const p of particles) {
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vy += 290 * dt;
        p.vx *= Math.pow(0.986, dt * 60);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        const alpha = p.age > p.life - 0.5 ? Math.max(0, (p.life - p.age) / 0.5) : 1;
        if (p.isStar) {
          drawPixelStar(p.x, p.y, p.size, p.color, alpha);
        } else {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          const w = p.isRibbon ? p.size * 2.1 : p.size;
          const h = p.isRibbon ? Math.max(2, p.size * 0.55) : p.size;
          ctx.fillRect(-w / 2, -h / 2, w, h);
          ctx.restore();
        }
      }

      // Floating playful crowd callouts ("BOO!!", "CLAP!", "NO WAY!")
      for (const c of callouts) {
        const age = t - c.delay;
        if (age < 0 || age > 1.45) continue;
        const prog = age / 1.45;
        const pop = age < 0.14 ? 0.6 + (age / 0.14) * 0.5 : 1.0;
        const alpha = prog > 0.7 ? Math.max(0, 1 - (prog - 0.7) / 0.3) : 1;
        const y = c.y - prog * 54;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(c.x, y);
        ctx.scale(pop, pop);
        ctx.font = '800 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#090d1a';
        ctx.strokeText(c.text, 0, 0);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);
        ctx.restore();
      }

      // Center air text: "[OPPONENT NAME] got a 5★!"
      const textEnter = Math.min(1, t / 0.24);
      const bounce = textEnter < 1 ? 0.55 + Math.sin(textEnter * Math.PI * 0.72) * 0.55 : 1;
      const textAlpha = t > 3.1 ? Math.max(0, 1 - (t - 3.1) / 0.7) : 1;

      if (textAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = textAlpha;
        ctx.translate(W * 0.5, centerY);
        ctx.scale(bounce, bounce);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(eyebrow, 0, -boxH / 2 - 11);

        ctx.font = `900 ${textSize}px Georgia, "Times New Roman", serif`;
        const tGrad = ctx.createLinearGradient(0, -10, 0, 10);
        tGrad.addColorStop(0, '#fef08a');
        tGrad.addColorStop(0.55, '#fbbf24');
        tGrad.addColorStop(1, '#f59e0b');
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#1e1b4b';
        ctx.strokeText(airText, 0, 1);
        ctx.fillStyle = tGrad;
        ctx.fillText(airText, 0, 1);
        ctx.restore();
      }

      if (t >= 3.85) {
        onDoneRef.current();
        return;
      }
      rafId = window.requestAnimationFrame(drawFrame);
    };

    window.addEventListener('resize', resize);
    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [airText, eyebrow, prefersReducedMotion]);

  if (prefersReducedMotion) {
    return (
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-20 z-50 flex justify-center px-4"
      >
        <div className="rounded-xl border-2 border-amber-400 bg-slate-950/95 px-4 py-2.5 text-center shadow-2xl">
          <div className="font-mono text-[10px] font-bold tracking-wider text-sky-400">
            {eyebrow}
          </div>
          <div className="font-display text-base font-extrabold text-amber-300">{airText}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-12 sm:top-16 z-50 flex justify-center px-2"
    >
      <canvas ref={canvasRef} className="w-full max-w-[640px] h-[260px] block" />
    </div>
  );
}
