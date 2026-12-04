/**
 * Ambient mode: a tiny canvas (32×18) repainted from the video a little more than once a second,
 * scaled up and blurred behind the player. Drawing a cross-origin frame taints the canvas but
 * still displays it; the pixels are never read back.
 */
export function startAmbient(video: HTMLVideoElement, container: HTMLElement): () => void {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 18;
  const ctx = canvas.getContext('2d', { alpha: false });
  container.replaceChildren(canvas);
  const ac = new AbortController();
  let timer: ReturnType<typeof setInterval> | undefined;

  const draw = (): void => {
    if (!ctx || video.readyState < 2) return;
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    } catch {
      /* frame not available yet */
    }
  };
  const start = (): void => {
    timer ??= setInterval(draw, 750);
    draw();
  };
  const stop = (): void => {
    clearInterval(timer);
    timer = undefined;
  };

  video.addEventListener('play', start, { signal: ac.signal });
  video.addEventListener('pause', () => (stop(), draw()), { signal: ac.signal });
  video.addEventListener('seeked', draw, { signal: ac.signal });
  video.addEventListener('loadeddata', draw, { signal: ac.signal });
  if (video.paused) draw();
  else start();

  return () => {
    stop();
    ac.abort();
    container.replaceChildren();
  };
}
