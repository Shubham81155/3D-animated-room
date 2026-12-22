// Entry point of ar.html. WebXR tiers come later; every device gets camera mode for now.
import { createCameraMode } from './camera-mode.js';

const $ = (id) => document.getElementById(id);
const button = $('start');
const mode = createCameraMode({
  stage: $('stage'), video: $('cam'), status: $('status'), messages: $('messages'), caption: $('caption'),
});

navigator.xr?.isSessionSupported('immersive-ar')
  .then((ok) => { if (ok) mode.note('xr', 'Full AR mode for this device is coming next — using camera mode'); })
  .catch(() => {});

button.addEventListener('click', async () => {
  button.hidden = true;
  try {
    if (!(await mode.start())) button.hidden = false; // no camera: allow another try
  } catch (e) {
    console.error(e);
    mode.error('fatal', `Camera mode could not start: ${e.message || e}. Reload the page.`);
  }
});
