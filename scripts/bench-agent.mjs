// Compares latency and box for #işbirliği across thinking levels. Run from project root.
import env from "@next/env";
env.loadEnvConfig(process.cwd(), true);
const { GoogleGenAI } = await import("@google/genai");
import { readFileSync } from "node:fs";

const ai = new GoogleGenAI({ apiKey: process.env.AI_AGENT_API_KEY });
const img = readFileSync(process.argv[2]).toString("base64");
const model = process.argv[3] ?? process.env.AI_AGENT_MODEL;
const levels = (process.argv[4] ?? "MINIMAL,LOW").split(",");
const prompt =
  'Return every legible text line in the image as JSON {"texts":[{"content":string,"box_2d":[ymin,xmin,ymax,xmax]}]} with coordinates normalized 0-1000. Hashtags separate.';

for (const level of levels) {
  const t = Date.now();
  try {
    const thinkingConfig = level === "DEFAULT" ? undefined : level === "OFF" ? { thinkingBudget: 0 } : { thinkingLevel: level };
    const r = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ inlineData: { data: img, mimeType: "image/png" } }, { text: prompt }] }],
      config: { responseMimeType: "application/json", ...(thinkingConfig ? { thinkingConfig } : {}) },
    });
    const tag = JSON.parse(r.text).texts?.find((x) => x.content.includes("birli"));
    console.log(model, level, `${((Date.now() - t) / 1000).toFixed(1)}s`, JSON.stringify(tag?.box_2d ?? null), process.env.FULL ? r.text.replace(/\s+/g, " ").slice(0, 400) : "");
  } catch (e) {
    console.log(model, level, "ERROR", String(e.message).slice(0, 160));
  }
}
