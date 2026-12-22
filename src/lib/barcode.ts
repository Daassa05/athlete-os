// Barcode reading (ZXing compiled to WebAssembly, served from this app so it also works offline) and how codes are matched.

/** One stable key per product.
 *  - UPC (12 digits) and EAN-13 are the same number with a leading 0.
 *  - Codes starting with 2 or 02 are printed in the shop (bakery, meat, cheese): the last digits hold that pack's price
 *    or weight and change every time, so only the product part is kept. */
export function barcodeKey(raw: string): string {
  let c = raw.replace(/\D/g, "");
  if (c.length === 12) c = "0" + c;
  return isShopCode(c) ? `shop:${c.slice(0, 7)}` : c;
}
export const isShopCode = (c: string) => c.length === 13 && /^(2|02)/.test(c);

const FORMATS = ["EAN13", "EAN8", "UPCA", "UPCE"] as const;
let engine: Promise<typeof import("zxing-wasm/reader")> | null = null;
function load() {
  return (engine ??= (async () => {
    const [m, { default: url }] = await Promise.all([import("zxing-wasm/reader"), import("zxing-wasm/reader/zxing_reader.wasm?url")]);
    await m.prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith(".wasm") ? url : prefix + p) }, fireImmediately: true });
    return m;
  })().catch((e) => { engine = null; throw e; }));
}

/** Read a barcode from a photo or a camera frame. Returns its digits, or null. */
export async function readBarcode(img: Blob | ImageData): Promise<string | null> {
  const m = await load();
  const res = await m.readBarcodes(img, { formats: [...FORMATS], tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, maxNumberOfSymbols: 1 });
  return res.find((r) => r.isValid && /^\d{8,14}$/.test(r.text))?.text ?? null;
}

/** Watch the camera until the same code is read twice in a row (one read can be a misread). */
export async function scanCamera(video: HTMLVideoElement, onCode: (code: string) => void): Promise<{ stop: () => void; torch?: (on: boolean) => Promise<void> }> {
  const [stream] = await Promise.all([
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }),
  ]);
  let live = true;
  const stop = () => { live = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  try {
    video.srcObject = stream;
    await video.play();
    await load();
  } catch (e) { stop(); throw e; }
  const track = stream.getVideoTracks()[0];
  const caps: any = track.getCapabilities?.() ?? {};
  if (caps.focusMode?.includes("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" } as any] }).catch(() => {});

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  let last = "";
  (async () => {
    while (live) {
      if (video.videoWidth) {
        // Only the middle band, at full sharpness: that's where the frame on screen is.
        const w = video.videoWidth, h = Math.round(video.videoHeight * 0.6);
        canvas.width = w; canvas.height = h;
        ctx.drawImage(video, 0, (video.videoHeight - h) / 2, w, h, 0, 0, w, h);
        const code = await readBarcode(ctx.getImageData(0, 0, w, h)).catch(() => null);
        if (!live) return;
        if (code && code === last) { stop(); onCode(code); return; }
        if (code) last = code;
      }
      await new Promise((r) => setTimeout(r, 60));
    }
  })();
  return { stop, torch: caps.torch ? (on) => track.applyConstraints({ advanced: [{ torch: on } as any] }) : undefined };
}
