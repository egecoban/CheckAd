const MAX_PNG_BYTES = 4 * 1024 * 1024;

/**
 * Browser only. Shrinks an image so its longest edge is at most `maxEdge` px
 * (spec §6.1: 1600px) and returns it as a PNG File (JPEG if the PNG exceeds 4 MB).
 */
export async function resizeImage(file: File, maxEdge = 1600): Promise<{
  file: File;
  url: string;
  width: number;
  height: number;
}> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas desteklenmiyor.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const toBlob = (type: string, quality?: number) =>
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Görsel dönüştürülemedi."))), type, quality),
    );
  // PNG keeps small text sharp; photos can get too large as PNG, so fall back to JPEG.
  let blob = await toBlob("image/png");
  if (blob.size > MAX_PNG_BYTES) blob = await toBlob("image/jpeg", 0.92);
  const ext = blob.type === "image/png" ? ".png" : ".jpg";
  const name = file.name.replace(/\.[^.]+$/, "") + ext;
  const out = new File([blob], name, { type: blob.type });
  return { file: out, url: URL.createObjectURL(out), width, height };
}
