const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

// Keyboard polish: ESC to blur, ENTER to open focused link
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    (document.activeElement instanceof HTMLElement ? document.activeElement : null)?.blur?.();
  }
  if (e.key === "Enter" && document.activeElement instanceof HTMLAnchorElement) {
    document.activeElement.click();
  }
});

// Background: Matrix-ish, slightly more "alive" (still restrained)
const canvas = document.getElementById("bg");
const ctx = canvas?.getContext?.("2d", { alpha: true });

let w = 0;
let h = 0;
let dpr = 1;

const rand = (a = 1) => Math.random() * a;
const glyphs =
  "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン<>[]{}()$#@*+-=:_";

// Classic Matrix rain tuning
const COL_WIDTH = 17;
const STEP_MS = prefersReducedMotion ? 110 : 60; // ms between ticks (higher = slower)
const FADE_ALPHA = prefersReducedMotion ? 0.10 : 0.06; // lower = longer trails

let cols = 0;
let drops = [];
let speeds = [];
let progress = [];
let sizes = [];
let jitter = [];

function reseedMatrix() {
  cols = Math.max(1, Math.floor(w / COL_WIDTH));
  drops = new Array(cols).fill(0).map(() => rand(h));
  speeds = new Array(cols).fill(0).map(() => 0.45 + rand(0.55));
  progress = new Array(cols).fill(0).map(() => rand(1));
  sizes = new Array(cols).fill(0).map(() => 13 + Math.floor(rand(5)));
  jitter = new Array(cols).fill(0).map(() => rand(1));
}

function resize() {
  if (!canvas || !ctx) return;
  dpr = clamp(window.devicePixelRatio || 1, 1, 2);
  w = Math.max(1, Math.floor(window.innerWidth));
  h = Math.max(1, Math.floor(window.innerHeight));
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  reseedMatrix();
}

window.addEventListener("resize", resize, { passive: true });
resize();

let mx = 0.5;
window.addEventListener(
  "pointermove",
  (e) => {
    mx = e.clientX / Math.max(1, window.innerWidth);
  },
  { passive: true }
);

function clear() {
  if (!ctx) return;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = `rgba(0,0,0,${FADE_ALPHA})`;
  ctx.fillRect(0, 0, w, h);
}

function drawMatrix(t) {
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = "screen";

  const sway = (mx - 0.5) * 12;
  for (let i = 0; i < cols; i++) {
    progress[i] += speeds[i];
    if (progress[i] < 1) continue;
    progress[i] -= 1;

    const size = sizes[i];
    const rowStep = Math.round(size * 1.15);
    drops[i] += rowStep;

    const x = i * COL_WIDTH + sway;
    const y = drops[i];

    if (y >= -rowStep && y <= h + rowStep) {
      const alphaHead = 0.22 + jitter[i] * 0.14;
      const head = glyphs[(Math.random() * glyphs.length) | 0];

      ctx.font = `${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace`;
      ctx.shadowColor = "rgba(165,255,240,0.22)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = `rgba(210,255,245,${alphaHead})`;
      ctx.fillText(head, x, y);
    }

    if (drops[i] > h + 40) {
      drops[i] = -rand(h * 0.5);
      speeds[i] = 0.45 + rand(0.55);
      progress[i] = 0;
      sizes[i] = 13 + Math.floor(rand(5));
      jitter[i] = rand(1);
    }
  }

  if (((t / 1000) | 0) % 9 === 0 && Math.random() < 0.05) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(165,255,240,0.03)";
    const gy = rand(h);
    ctx.fillRect(0, gy, w, 2);
  }

  ctx.restore();
}

let raf = 0;
let lastStep = 0;
function frame(t) {
  if (!ctx) return;
  if (t - lastStep >= STEP_MS) {
    lastStep = t;
    clear();
    drawMatrix(t);
  }
  raf = requestAnimationFrame(frame);
}

raf = requestAnimationFrame(frame);

