import { LABEL, labelFitsOneLine, labelLayout, splitLabel, type LabelLayout, type LabelObstacle } from "./fix";

/**
 * Browser only. Draws the disclosure label on the story (spec §9): white bold text on a 72% black
 * pill, which keeps contrast ≥ 7:1 on any background. Returns the new PNG and where the label went.
 */
export async function drawDisclosureLabel(
  src: string,
  text: string,
  name: string,
  /** The story's own text, faces and products: the label is placed where it covers none of them. */
  obstacles: LabelObstacle[] = [],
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
  // Too long for one line at the smallest readable size (e.g. "@handle tarafından sağlandı"): two lines.
  const lines = labelFitsOneLine(width, height, ctx.measureText(text).width) ? [text] : splitLabel(text);
  const layout = labelLayout(width, height, lines.map((l) => ctx.measureText(l).width), obstacles);

  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.beginPath();
  ctx.roundRect(layout.x, layout.y, layout.width, layout.height, (layout.fontSize * LABEL.heightFactor) / 2);
  ctx.fill();

  ctx.font = `700 ${layout.fontSize}px ${family}`;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  const firstCentre = layout.y + (layout.fontSize * LABEL.heightFactor) / 2;
  lines.forEach((line, i) =>
    ctx.fillText(line, layout.x + layout.paddingX, firstCentre + i * layout.fontSize * LABEL.lineHeight),
  );

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Görsel oluşturulamadı."))), "image/png"),
  );
  const file = new File([blob], name, { type: "image/png" });
  return { file, url: URL.createObjectURL(file), layout, width, height };
}
