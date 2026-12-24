import { RECEIPT_READABLE_LONG_EDGE, RECEIPT_READABLE_PIXELS, RECEIPT_THUMBNAIL_LONG_EDGE } from "@/src/receipts/model";

/**
 * In the browser: a readable JPEG and a thumbnail from a photo, upright, without changing the original. HEIC is turned
 * into JPEG where the browser can open it; where it cannot, both are null and the original is kept as it is.
 */

export type Copies = { readable: Blob | null; thumbnail: Blob | null };

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  try {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
  } catch {
    // Some browsers open in an <img> what createImageBitmap will not.
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, done: () => URL.revokeObjectURL(url) };
  }
}

function jpeg(source: CanvasImageSource, width: number, height: number, scale: number, quality: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  // A transparent PNG would turn black as a JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function copiesOf(original: Blob): Promise<Copies> {
  try {
    const { source, width, height, done } = await decode(original);
    try {
      if (!width || !height) return { readable: null, thumbnail: null };
      const long = Math.max(width, height);
      const readable = await jpeg(source, width, height, Math.min(1, RECEIPT_READABLE_LONG_EDGE / long, Math.sqrt(RECEIPT_READABLE_PIXELS / (width * height))), 0.85);
      const thumbnail = await jpeg(source, width, height, Math.min(1, RECEIPT_THUMBNAIL_LONG_EDGE / long), 0.7);
      return { readable, thumbnail };
    } finally {
      done();
    }
  } catch {
    return { readable: null, thumbnail: null };
  }
}
