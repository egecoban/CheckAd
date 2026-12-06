// Runs the two-window demo headless and prints where each item lands (column + findings).
import { chromium } from "playwright-core";
const BASE = process.env.BASE ?? "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: "tr-TR" })).newPage();
page.on("pageerror", (e) => console.error("[pageerror]", e.message));
await page.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
const board = page.frameLocator('iframe[title^="Ajans"]');
const phone = page.frameLocator('iframe[title^="Influencer"]');
const boardFrame = () => page.frames().find((f) => f.url().includes("/campaigns/"));
await board.getByText("Yayına hazır").first().waitFor();
await boardFrame().evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "R", shiftKey: true })));
await sleep(2500);
await page.reload({ waitUntil: "networkidle" });
await phone.getByRole("button", { name: /2 story gönder/ }).click();
await sleep(25000);
const cols = await boardFrame().evaluate(() =>
  [...document.querySelectorAll("section[aria-label='Kampanya panosu'] > div")].map((col) => ({
    title: col.querySelector("h2,h3")?.textContent,
    items: [...col.querySelectorAll("article[data-flip]")].map((a) => a.innerText.replace(/\s+/g, " ").slice(0, 160)),
  })),
);
console.log(JSON.stringify(cols, null, 1));
await browser.close();
