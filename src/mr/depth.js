// Monocular depth via Depth Anything V2 (small) running fully in the browser.
// Requires an import map entry: "@huggingface/transformers" -> jsdelivr dist/transformers.js (pinned).
import { pipeline, env } from '@huggingface/transformers';

const MODEL = 'onnx-community/depth-anything-v2-small';
const MAX_W = 640;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
const context = (c) => c.getContext('2d', { willReadFrequently: true });

/** Run the pipeline on a canvas; returns normalised depth. Throws if the output is not finite. */
async function infer(pipe, canvas) {
  const { predicted_depth: t } = await pipe(canvas);
  const dims = t.dims;
  const h = dims[dims.length - 2], w = dims[dims.length - 1];
  const src = t.data; // relative inverse depth: bigger = nearer
  const data = new Float32Array(w * h);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < data.length; i++) {
    const v = src[i];
    if (!Number.isFinite(v)) throw new Error('Depth model produced non-finite output');
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = max - min || 1;
  for (let i = 0; i < data.length; i++) data[i] = (src[i] - min) / range;
  return { data, w, h };
}

const release = async (pipe) => {
  try { await pipe?.dispose?.(); } catch (e) { console.warn('Depth pipeline dispose failed:', e); }
};

/** WebGPU pipeline that has survived a warm-up inference, or null. `onFail` is called if WebGPU was tried and broke. */
async function tryWebGPU(progress_callback, onFail) {
  if (typeof navigator === 'undefined' || !navigator.gpu) return null;
  let pipe = null;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    const dtype = adapter.features.has('shader-f16') ? 'fp16' : 'fp32';
    pipe = await pipeline('depth-estimation', MODEL, { device: 'webgpu', dtype, progress_callback });
    const c = makeCanvas(64, 64), g = context(c);
    const grad = g.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0, '#222'); grad.addColorStop(1, '#ddd');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    await infer(pipe, c);
    return { pipe, backend: 'webgpu', dtype };
  } catch (e) {
    console.warn('WebGPU depth failed, falling back to WASM:', e);
    await release(pipe);
    onFail();
    return null;
  }
}

/**
 * WASM pipeline. After a WebGPU failure the shared onnxruntime instance can stay broken (the retry then fails with
 * the same GPU error), so `fresh` loads a second copy of the library, with its own runtime, under another URL.
 */
async function loadWasm(progress_callback, fresh) {
  let lib = { pipeline, env };
  if (fresh) {
    lib = await import(import.meta.resolve('@huggingface/transformers') + '?wasm-fallback');
    lib.env.allowLocalModels = false;
  } else {
    // Run inference in a worker so the page keeps animating. Not after WebGPU: that runtime is already set up.
    env.backends.onnx.wasm.proxy = true;
  }
  const pipe = await lib.pipeline('depth-estimation', MODEL, { device: 'wasm', dtype: 'q8', progress_callback });
  return { pipe, backend: 'wasm', dtype: 'q8' };
}

/** Draw the current frame once, at most MAX_W wide, aspect kept. A new canvas per call, so calls cannot race. */
function snapshot(source) {
  const sw = source.videoWidth || source.width, sh = source.videoHeight || source.height;
  if (!sw || !sh) throw new Error('Video has no frame yet');
  const w = Math.min(MAX_W, sw), h = Math.max(1, Math.round(sh * (w / sw)));
  const canvas = makeCanvas(w, h);
  context(canvas).drawImage(source, 0, 0, w, h);
  return canvas;
}

/** Mean and standard deviation of luma (0..255). */
function lumaStats(rgba) {
  const n = rgba.length / 4;
  let sum = 0, sq = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const y = 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
    sum += y; sq += y * y;
  }
  const lumaMean = sum / n;
  return { lumaMean, lumaStd: Math.sqrt(Math.max(0, sq / n - lumaMean * lumaMean)) };
}

/**
 * `backend` and `dtype` are live: they change if a WebGPU failure makes `estimate` switch to WASM.
 * `rgba` is the analysed snapshot resampled to w×h, so colours and depth always match.
 * @returns {Promise<{backend:'webgpu'|'wasm', dtype:'fp16'|'fp32'|'q8',
 *   estimate:(source:HTMLVideoElement|HTMLCanvasElement)=>Promise<{data:Float32Array,w:number,h:number,
 *     rgba:Uint8ClampedArray, stats:{lumaMean:number,lumaStd:number}}>,
 *   dispose:()=>Promise<void>}>}
 */
export async function loadDepth(onProgress) {
  env.allowLocalModels = false;
  const progress_callback = (p) => { if (onProgress) onProgress(p); };

  let gpuBroke = false;
  let active = await tryWebGPU(progress_callback, () => { gpuBroke = true; })
    || await loadWasm(progress_callback, gpuBroke);
  let switching = null, disposed = false;

  function fallBack() {
    switching ||= (async () => {
      await release(active.pipe);
      const next = await loadWasm(progress_callback, true);
      if (disposed) await release(next.pipe);
      active = next;
    })().catch((e) => { switching = null; throw e; }); // a failed WASM load may be retried
    return switching;
  }

  async function estimate(source) {
    if (disposed) throw new Error('Depth loader was disposed');
    const canvas = snapshot(source);
    const pixels = context(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    const stats = lumaStats(pixels);

    let result;
    const used = active;
    try {
      if (switching) await switching;
      result = await infer(active.pipe, canvas);
    } catch (e) {
      if (used.backend !== 'webgpu' || disposed) throw e;
      console.warn('WebGPU depth failed, retrying on WASM:', e);
      await fallBack();
      result = await infer(active.pipe, canvas);
    }

    const { data, w, h } = result;
    let rgba = pixels;
    if (w !== canvas.width || h !== canvas.height) {
      const g = context(makeCanvas(w, h));
      g.drawImage(canvas, 0, 0, w, h);
      rgba = g.getImageData(0, 0, w, h).data;
    }
    return { data, w, h, rgba, stats };
  }

  return {
    get backend() { return active.backend; },
    get dtype() { return active.dtype; },
    estimate,
    async dispose() {
      if (disposed) return;
      disposed = true;
      await release(active.pipe);
    },
  };
}
