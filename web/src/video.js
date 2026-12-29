// Reading videos in the page: a still picture of one, and a few seconds of it that a model can use as a reference.
import { ask } from './ask.js';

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

const RECORDINGS = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
// These places let a page show their videos but not read them, so the app passes them on. The online version has no server for that.
const THROUGH = /^https:\/\/([\w-]+\.)*(archive\.org|pexels\.com)\//;
const readable = (src) => (THROUGH.test(src) ? `/far?url=${encodeURIComponent(src)}` : src);

/** Stores the few seconds of a video that a model may see. This takes as long as they last. */
export async function cutClip({ video: whole, clip, from = 0, duration }) {
  // A short one of your own goes as it is.
  if (whole?.startsWith('/files/') && duration && duration <= CLIP) return whole;
  const video = await openVideo(readable(whole ?? clip), from);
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
