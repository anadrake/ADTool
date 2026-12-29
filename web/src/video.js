// Reading videos in the page: a still picture of one, and a few seconds of it that a model can use as a reference.
import { ask, readable } from './ask.js';

/** What the file pickers take. */
export const PICTURES = 'image/jpeg,image/png,image/webp';
export const MEDIA = `${PICTURES},video/mp4,video/webm,video/quicktime`;
/** What fits a prompt: images for an image, images and videos for a video. */
export const mediaFor = (make) => (make === 'video' ? MEDIA : PICTURES);
export function fitting(files, make) {
  const fit = [...files].filter((f) => f.type.startsWith('image/') || (make === 'video' && f.type.startsWith('video/')));
  if (!fit.length && files.length) throw new Error(make === 'video' ? 'Add images or videos here' : 'An image prompt takes images only. Switch to video to add videos');
  return fit;
}

/** Google takes at most 3 seconds of a moving reference. */
export const CLIP = 3;
const LARGEST = 1280;

const event = (el, name, wait = 20_000) => new Promise((done, fail) => {
  const timer = setTimeout(() => fail(new Error('This video took too long to load')), wait);
  el.addEventListener(name, () => { clearTimeout(timer); done(); }, { once: true });
  el.addEventListener('error', () => { clearTimeout(timer); fail(new Error('This video could not be read. Use an MP4 or WebM video')); }, { once: true });
});

async function openVideo(src, at) {
  const video = Object.assign(document.createElement('video'), { crossOrigin: 'anonymous', muted: true, playsInline: true, preload: 'auto' });
  video.src = src;
  await event(video, 'loadeddata');
  const start = Math.max(0, Math.min(at, (Number.isFinite(video.duration) ? video.duration : 0) - 0.1));
  if (start) {
    video.currentTime = start;
    await event(video, 'seeked');
  }
  return video;
}
const close = (video) => {
  video.removeAttribute('src');
  video.load();
};

function canvasFor(video) {
  const by = Math.min(1, LARGEST / Math.max(video.videoWidth, video.videoHeight));
  // Video encoders want even sizes.
  const [width, height] = [video.videoWidth, video.videoHeight].map((n) => Math.max(2, Math.round((n * by) / 2) * 2));
  return Object.assign(document.createElement('canvas'), { width, height });
}
const keep = async (blob) => (await ask('/api/files', { method: 'POST', body: blob })).url;

/** Stores a still picture of a video. */
export async function makeStill(src, at = 0.1) {
  const video = await openVideo(src, at);
  try {
    const canvas = canvasFor(video);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.86); });
    return { url: await keep(blob), width: video.videoWidth, height: video.videoHeight, duration: Number.isFinite(video.duration) ? video.duration : null };
  } finally {
    close(video);
  }
}

/** Draws a row of the video's own frames, from start to end, until `signal` stops it. */
export async function drawStrip(src, canvas, signal) {
  const video = await openVideo(src, 0);
  try {
    const { width, height } = canvas.getBoundingClientRect();
    if (signal.aborted || !width || !Number.isFinite(video.duration)) return;
    const sharp = Math.min(2, devicePixelRatio);
    Object.assign(canvas, { width: Math.round(width * sharp), height: Math.round(height * sharp) });
    const shape = Math.min(1.4, video.videoWidth / video.videoHeight);
    const count = Math.max(3, Math.min(14, Math.round(width / height / shape)));
    const each = canvas.width / count;
    const by = Math.max(each / video.videoWidth, canvas.height / video.videoHeight);
    const [w, h] = [each / by, canvas.height / by]; // the middle part of a frame that fills its place
    for (let i = 0; i < count && !signal.aborted; i += 1) {
      const seeked = event(video, 'seeked');
      video.currentTime = ((i + 0.5) / count) * video.duration;
      await seeked;
      canvas.getContext('2d').drawImage(video, (video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, i * each, 0, each, canvas.height);
    }
  } finally {
    close(video);
  }
}

const RECORDINGS = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
/** Stores the few seconds of a video that a model may see. This takes as long as they last. */
export async function cutClip({ video: whole, clip, from = 0, duration }) {
  // A short one of your own goes as it is.
  if (whole?.startsWith('/files/') && duration && duration <= CLIP) return whole;
  const src = await readable(whole ?? clip);
  const video = await openVideo(src, from);
  try {
    const canvas = canvasFor(video);
    const paint = canvas.getContext('2d');
    const draw = () => paint.drawImage(video, 0, 0, canvas.width, canvas.height);
    draw();
    const recorder = new MediaRecorder(canvas.captureStream(24), { mimeType: RECORDINGS.find((t) => MediaRecorder.isTypeSupported(t)), videoBitsPerSecond: 5_000_000 });
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const stopped = event(recorder, 'stop', 40_000);
    const end = Math.min(from + CLIP - 0.1, Number.isFinite(video.duration) ? video.duration : Infinity);
    recorder.start();
    await video.play();
    await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error('This video took too long to load')), 30_000);
      const step = () => {
        draw();
        if (video.ended || video.currentTime >= end) {
          clearTimeout(timer);
          done();
        } else requestAnimationFrame(step);
      };
      step();
    });
    recorder.stop();
    await stopped;
    return await keep(new Blob(parts, { type: recorder.mimeType.split(';')[0] }));
  } finally {
    close(video);
  }
}

/** 75 seconds as 1:15 */
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
