/**
 * A photo taken as proof, made small on the phone before it is sent: at most 1600px on its long
 * side and about 300 KB, so it uploads on a slow connection and costs little to keep.
 * Returns null when the picture cannot be read.
 */
export async function shrinkPhoto(file: File, maxBytes = 320_000): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    let last: Blob | null = null;
    for (const [side, quality] of [
      [1600, 0.8],
      [1400, 0.72],
      [1200, 0.65],
      [1000, 0.6],
      [800, 0.55],
    ] as const) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      // A see-through picture is put on white, as JPEG has no transparency.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob || blob.size < 100) return null;
      last = blob;
      if (blob.size <= maxBytes) return blob;
    }
    return last;
  } finally {
    bitmap.close();
  }
}
