/** In the browser: opening a photo upright, and drawing it smaller as a JPEG. */

export async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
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

/** The picture drawn at `scale`, to be saved as a JPEG at any quality; null where the browser gives no canvas. */
export function drawn(source: CanvasImageSource, width: number, height: number, scale: number): ((quality: number) => Promise<Blob | null>) | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  // A transparent PNG would turn black as a JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return (quality) => new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}
