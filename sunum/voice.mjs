// Makes the voice-over of the demo video with ElevenLabs (key: ELEVENLABS_API_KEY in .env, never printed).
// Usage: node --env-file=.env sunum/voice.mjs [segmentId …]   → sunum/clips/voice/<id>.mp3 + durations.json
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const { voice, segments } = JSON.parse(fs.readFileSync("sunum/narration.json", "utf8"));
const OUT = "sunum/clips/voice";
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error("ELEVENLABS_API_KEY yok (.env)");

for (const s of segments.filter((s) => !only.length || only.includes(s.id))) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      text: s.text,
      model_id: "eleven_v4",
      language_code: "tr",
      apply_text_normalization: "on",
      voice_settings: { stability: 0.5, similarity_boost: 0.8 },
    }),
  });
  if (!res.ok) throw new Error(`${s.id}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  fs.writeFileSync(path.join(OUT, `${s.id}.mp3`), Buffer.from(await res.arrayBuffer()));
  console.log(`${s.id}.mp3 (${s.text.length} karakter)`);
}

const durations = {};
for (const s of segments) {
  const f = path.join(OUT, `${s.id}.mp3`);
  if (!fs.existsSync(f)) continue;
  durations[s.id] = +Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" })).toFixed(2);
}
fs.writeFileSync(path.join(OUT, "durations.json"), JSON.stringify(durations, null, 2));
console.log(durations);
