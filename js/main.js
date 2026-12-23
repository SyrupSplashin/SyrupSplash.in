const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
let prefersReducedMotion = Boolean(motionQuery?.matches);

// Keyboard polish: ESC to blur, ENTER to open focused link
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    (document.activeElement instanceof HTMLElement ? document.activeElement : null)?.blur?.();
  }
  if (e.key === "Enter" && document.activeElement instanceof HTMLAnchorElement) {
    document.activeElement.click();
  }
});

// Generate a tiny static 128x128 bitmap grain tile once (replaces expensive SVG <feTurbulence>)
(function initStaticGrain() {
  const noiseEl = document.querySelector(".noise");
  if (!noiseEl) return;
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const nCtx = c.getContext("2d");
  if (!nCtx) return;

  const img = nCtx.createImageData(size, size);
  const data = img.data;
  let s = 0x9e3779b9 >>> 0;
  for (let i = 0; i < data.length; i += 4) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const v = (s >>> 24) & 255;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  nCtx.putImageData(img, 0, 0);
  noiseEl.style.backgroundImage = `url("${c.toDataURL("image/png")}")`;
})();

// Lightweight Matrix Rain Engine
// - Pre-bakes glowing glyphs into an offscreen sprite atlas once (zero per-frame fillText / shadowBlur)
// - Uses sparse TypedArray ring buffers + clearRect so no full-screen CSS mix-blend-mode is needed
// - Caps internal resolution to <= 1x CSS px (<= 1920px) and pauses when tab is hidden
const canvas = document.getElementById("bg");
const ctx = canvas?.getContext?.("2d", { alpha: true });

const lowPower = (navigator.hardwareConcurrency || 8) <= 4;
const MAX_DIM = lowPower ? 1366 : 1920;

const glyphs =
  "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン<>[]{}()$#@*+-=:_";
const GLYPH_COUNT = glyphs.length;

const FONT_SIZES = [13, 15, 17];
const ROW_STEPS = [15, 17, 20];
const CELL_SIZE = 32;
const CELL_HALF = CELL_SIZE * 0.5;

const COL_WIDTH = lowPower ? 22 : 19;
const MAX_TRAIL = 28;
const BG_OPACITY = 0.85;

const rand = (a = 1) => Math.random() * a;

// Pre-rendered glyph sprite atlas (3 size rows x 68 glyph columns)
const glyphAtlas = document.createElement("canvas");
glyphAtlas.width = GLYPH_COUNT * CELL_SIZE;
glyphAtlas.height = FONT_SIZES.length * CELL_SIZE;

function buildGlyphAtlas() {
  const aCtx = glyphAtlas.getContext("2d");
  if (!aCtx) return;
  aCtx.clearRect(0, 0, glyphAtlas.width, glyphAtlas.height);
  aCtx.textAlign = "center";
  aCtx.textBaseline = "middle";
  aCtx.shadowColor = "rgba(165, 255, 240, 0.55)";
  aCtx.shadowBlur = 9;
  aCtx.fillStyle = "rgb(210, 255, 245)";

  for (let s = 0; s < FONT_SIZES.length; s++) {
    aCtx.font = `${FONT_SIZES[s]}px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace`;
    const cy = s * CELL_SIZE + CELL_HALF;
    for (let g = 0; g < GLYPH_COUNT; g++) {
      aCtx.fillText(glyphs[g], g * CELL_SIZE + CELL_HALF, cy);
    }
  }
}

buildGlyphAtlas();
document.fonts?.ready?.then(() => {
  buildGlyphAtlas();
  if (prefersReducedMotion) renderStaticFrame();
});

let w = 0;
let h = 0;
let scale = 1;
let renderW = 0;
let renderH = 0;

let cols = 0;
let drops = new Float32Array(0);
let speeds = new Float32Array(0);
let progress = new Float32Array(0);
let sizeIndices = new Uint8Array(0);
let jitter = new Float32Array(0);

let trailX = new Float32Array(0);
let trailY = new Float32Array(0);
let trailAlpha = new Float32Array(0);
let trailGlyph = new Uint8Array(0);
let trailHead = new Uint8Array(0);
let mx = 0.5;

function stepMatrixState(decay) {
  const sway = (mx - 0.5) * 12;

  for (let i = 0; i < cols; i++) {
    const base = i * MAX_TRAIL;
    for (let j = 0; j < MAX_TRAIL; j++) {
      const idx = base + j;
      if (trailAlpha[idx] >= 0.018) {
        trailAlpha[idx] *= decay;
      } else {
        trailAlpha[idx] = 0;
      }
    }

    progress[i] += speeds[i];
    if (progress[i] < 1) continue;
    progress[i] -= 1;

    const sIdx = sizeIndices[i];
    const rowStep = ROW_STEPS[sIdx];
    drops[i] += rowStep;
    const y = drops[i];

    if (y >= -rowStep && y <= h + rowStep) {
      const slot = base + trailHead[i];
      trailX[slot] = Math.round(i * COL_WIDTH + sway - CELL_HALF + 5);
      trailY[slot] = y - CELL_HALF - 4;
      trailAlpha[slot] = (0.22 + jitter[i] * 0.14) * BG_OPACITY;
      trailGlyph[slot] = (Math.random() * GLYPH_COUNT) | 0;
      trailHead[i] = (trailHead[i] + 1) % MAX_TRAIL;
    }

    if (drops[i] > h + 40) {
      drops[i] = -rand(h * 0.5);
      speeds[i] = 0.45 + rand(0.55);
      progress[i] = 0;
      sizeIndices[i] = (Math.random() * FONT_SIZES.length) | 0;
      jitter[i] = rand(1);
    }
  }
}

function reseedMatrix() {
  cols = Math.max(1, Math.floor(w / COL_WIDTH));
  drops = new Float32Array(cols);
  speeds = new Float32Array(cols);
  progress = new Float32Array(cols);
  sizeIndices = new Uint8Array(cols);
  jitter = new Float32Array(cols);

  const totalSlots = cols * MAX_TRAIL;
  trailX = new Float32Array(totalSlots);
  trailY = new Float32Array(totalSlots);
  trailAlpha = new Float32Array(totalSlots);
  trailGlyph = new Uint8Array(totalSlots);
  trailHead = new Uint8Array(cols);

  for (let i = 0; i < cols; i++) {
    drops[i] = rand(h);
    speeds[i] = 0.45 + rand(0.55);
    progress[i] = rand(1);
    sizeIndices[i] = (Math.random() * FONT_SIZES.length) | 0;
    jitter[i] = rand(1);
  }

  // Warm-start trails in <0.1ms so initial paint already has natural Matrix tails
  const decay = prefersReducedMotion ? 0.88 : 0.92;
  for (let tick = 0; tick < 26; tick++) {
    stepMatrixState(decay);
  }
}

function applySize() {
  if (!canvas || !ctx) return;
  w = Math.max(1, Math.floor(window.innerWidth));
  h = Math.max(1, Math.floor(window.innerHeight));
  scale = Math.min(1, MAX_DIM / Math.max(w, h, 1));
  renderW = Math.max(1, Math.round(w * scale));
  renderH = Math.max(1, Math.round(h * scale));

  canvas.width = renderW;
  canvas.height = renderH;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  reseedMatrix();
  renderCurrentTrails(0);
}

let resizeTimer = 0;
window.addEventListener(
  "resize",
  () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(applySize, 120);
  },
  { passive: true }
);

window.addEventListener(
  "pointermove",
  (e) => {
    mx = e.clientX / Math.max(1, window.innerWidth);
  },
  { passive: true }
);

function renderCurrentTrails(t) {
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  for (let i = 0; i < cols; i++) {
    const base = i * MAX_TRAIL;
    const sy = sizeIndices[i] * CELL_SIZE;

    for (let j = 0; j < MAX_TRAIL; j++) {
      const idx = base + j;
      const a = trailAlpha[idx];
      if (a < 0.018) continue;
      ctx.globalAlpha = a;
      ctx.drawImage(
        glyphAtlas,
        trailGlyph[idx] * CELL_SIZE,
        sy,
        CELL_SIZE,
        CELL_SIZE,
        trailX[idx],
        trailY[idx],
        CELL_SIZE,
        CELL_SIZE
      );
    }
  }

  if (t > 0 && ((t / 1000) | 0) % 9 === 0 && Math.random() < 0.05) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(165, 255, 240, 0.025)";
    ctx.fillRect(0, rand(h), w, 2);
  }

  ctx.globalAlpha = 1;
}

function renderStaticFrame() {
  renderCurrentTrails(0);
}

let raf = 0;
let lastStep = 0;

function stopLoop() {
  if (raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

function startLoop() {
  if (!ctx || raf || document.hidden || prefersReducedMotion) return;
  lastStep = performance.now();
  raf = requestAnimationFrame(frame);
}

function frame(t) {
  raf = 0;
  if (!ctx || document.hidden || prefersReducedMotion) return;

  const stepMs = 60;
  if (t - lastStep >= stepMs) {
    lastStep = t;
    stepMatrixState(0.92);
    renderCurrentTrails(t);
  }

  raf = requestAnimationFrame(frame);
}

applySize();
if (prefersReducedMotion) {
  renderStaticFrame();
} else {
  startLoop();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopLoop();
  } else {
    startLoop();
  }
});

motionQuery?.addEventListener?.("change", (e) => {
  prefersReducedMotion = e.matches;
  if (prefersReducedMotion) {
    stopLoop();
    renderStaticFrame();
  } else {
    startLoop();
  }
});
