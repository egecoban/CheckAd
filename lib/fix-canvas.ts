import { labelLayout, type LabelLayout } from "./fix";

/**
 * Browser only. Draws the disclosure label on the story (spec §9): white bold text on a 72% black
 * pill, which keeps contrast ≥ 7:1 on any background. Returns the new PNG and where the label went.
 */
export async function drawDisclosureLabel(
  src: string,
  text: string,
  name: string,
): Promise<{ file: File; url: string; layout: LabelLayout; width: number; height: number }> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const width = img.naturalWidth;
  const height = img.naturalHeight;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas desteklenmiyor.");
  ctx.drawImage(img, 0, 0);

  // The app's own typeface (next/font sets the family on <body>); make sure it is loaded for canvas.
  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  await document.fonts.load(`700 100px ${family}`).catch(() => undefined);

  ctx.font = `700 100px ${family}`;
  const layout = labelLayout(width, height, ctx.measureText(text).width);

  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.beginPath();
  ctx.roundRect(layout.x, layout.y, layout.width, layout.height, layout.height / 2);
  ctx.fill();

  ctx.font = `700 ${layout.fontSize}px ${family}`;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, layout.x + layout.paddingX, layout.y + layout.height / 2);

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Görsel oluşturulamadı."))), "image/png"),
  );
  const file = new File([blob], name, { type: "image/png" });
  return { file, url: URL.createObjectURL(file), layout, width, height };
}
