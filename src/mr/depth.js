// Monocular depth via Depth Anything V2 (small) running fully in the browser.
// Requires an import map entry: "@huggingface/transformers" -> jsdelivr dist/transformers.js (pinned).
import { pipeline, env } from '@huggingface/transformers';

const MODEL = 'onnx-community/depth-anything-v2-small';

/** @returns {Promise<{backend:'webgpu'|'wasm', estimate:(source:HTMLVideoElement|HTMLCanvasElement)=>Promise<{data:Float32Array,w:number,h:number}>}>} */
export async function loadDepth(onProgress) {
  env.allowLocalModels = false;
  const progress_callback = (p) => { if (onProgress) onProgress(p); };

  let pipe = null, backend = 'wasm';
  if (typeof navigator !== 'undefined' && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        pipe = await pipeline('depth-estimation', MODEL, { device: 'webgpu', dtype: 'fp32', progress_callback });
        backend = 'webgpu';
      }
    } catch (e) {
      console.warn('WebGPU depth failed, falling back to WASM:', e);
      pipe = null;
    }
  }
  if (!pipe) {
    pipe = await pipeline('depth-estimation', MODEL, { device: 'wasm', dtype: 'q8', progress_callback });
    backend = 'wasm';
  }

  let canvas = null, ctx = null;
  async function estimate(source) {
    let input = source;
    if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
      const w = source.videoWidth, h = source.videoHeight;
      if (!w || !h) throw new Error('Video has no frame yet');
      if (!canvas) { canvas = document.createElement('canvas'); ctx = canvas.getContext('2d'); }
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.drawImage(source, 0, 0, w, h);
      input = canvas;
    }
    const url = (typeof HTMLCanvasElement !== 'undefined' && input instanceof HTMLCanvasElement) ? input.toDataURL('image/jpeg', 0.92) : input;
    const result = await pipe(url);
    const t = result.predicted_depth; // Tensor [1,H,W] (or [H,W]); relative inverse depth: bigger = nearer
    const dims = t.dims;
    const h = dims[dims.length - 2], w = dims[dims.length - 1];
    const src = t.data;
    const data = new Float32Array(w * h);
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < data.length; i++) { const v = src[i]; if (v < min) min = v; if (v > max) max = v; }
    const range = max - min || 1;
    for (let i = 0; i < data.length; i++) data[i] = (src[i] - min) / range;
    return { data, w, h };
  }
  return { backend, estimate };
}
