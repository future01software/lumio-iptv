// Samsung TV: a live channel moves between the full-screen player and the guide's preview
// without being closed. The running <video> itself is handed over, so the picture shrinks
// into the preview (or grows out of it) instead of reconnecting, which this TV and
// single-connection accounts take seconds for.

export type LiveStream = {
  src: string;
  video: HTMLVideoElement;
  destroy: () => void;
  /** The current owner's error handler (the stream itself keeps recovering by itself). */
  link: { onFatal: (message: string) => void };
};

const MOVE_MS = 240;
const UNCLAIMED_MS = 5000;
const FILL = "position:absolute;top:0;left:0;width:100%;height:100%;object-fit:contain;background:#000";

let waiting: { stream: LiveStream; layer: HTMLElement; timer: ReturnType<typeof setTimeout> } | null = null;

export function closeStream(s: LiveStream) {
  try { s.destroy(); } catch {}
  try {
    s.video.pause();
    s.video.removeAttribute("src");
    s.video.load();
  } catch {}
  s.video.remove();
}

/**
 * Takes the video out of its screen, which is about to go, and keeps showing it in the same
 * place. Has to run before React removes the screen: a video that leaves the page pauses.
 */
export function offerStream(stream: LiveStream) {
  drop();
  const from = stream.video.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.style.cssText = `position:fixed;top:0;left:0;width:${innerWidth}px;height:${innerHeight}px;transform-origin:0 0;pointer-events:none;z-index:9999;will-change:transform`;
  layer.style.transform = over(from);
  stream.link.onFatal = () => {};
  layer.appendChild(stream.video);
  stream.video.style.cssText = FILL;
  document.body.appendChild(layer);
  waiting = { stream, layer, timer: setTimeout(drop, UNCLAIMED_MS) };
}

function drop() {
  if (!waiting) return;
  const { stream, layer, timer } = waiting;
  waiting = null;
  clearTimeout(timer);
  closeStream(stream);
  layer.remove();
}

const over = (r: { left: number; top: number; width: number; height: number }) =>
  `translate(${r.left}px,${r.top}px) scale(${r.width / innerWidth || 1},${r.height / innerHeight || 1})`;

/** The handed-over stream if it is this one. Another one is closed: only one may run. */
export function takeStream(src: string): { stream: LiveStream; moveInto: (box: HTMLElement) => void } | null {
  if (!waiting) return null;
  if (waiting.stream.src !== src) {
    drop();
    return null;
  }
  const { stream, layer, timer } = waiting;
  waiting = null;
  clearTimeout(timer);
  return {
    stream,
    moveInto: (box) => {
      const land = () => {
        // Closed, or handed over again, on the way.
        if (stream.video.parentElement !== layer) return layer.remove();
        if (box.isConnected) box.appendChild(stream.video);
        layer.remove();
      };
      // One frame for the new screen to be laid out.
      requestAnimationFrame(() => {
        const to = box.getBoundingClientRect();
        if (!to.width || !box.isConnected) return land();
        layer.style.transition = `transform ${MOVE_MS}ms ease-out`;
        layer.style.transform = over(to);
        setTimeout(land, MOVE_MS + 40);
      });
    },
  };
}
