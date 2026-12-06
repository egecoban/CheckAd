"use client";

import { analysisMs, demoAsset, poolSchedule, starterItems } from "./demo";
import { newSubmission, revise, transition, type Campaign, type Submission, type SubmissionEvent } from "./model";
import { addSubmissions, demoUpload, putCampaign, putSubmissions, updateCampaign, updateSubmission } from "./store";

/** Browser-only user actions on the campaign store (agency board and influencer screen). */

const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID();

export function assetTypeOf(file: File): "story" | "reels" | null {
  return file.type.startsWith("video/") ? "reels" : file.type.startsWith("image/") ? "story" : null;
}

/** A real upload: always read live by AI Agent, demo mode or not. */
export async function submitFile(campaignId: string, influencer: string, file: File): Promise<Submission | null> {
  const assetType = assetTypeOf(file);
  if (!assetType) return null;
  const id = newId();
  const submission = newSubmission({ id, campaignId, influencer, assetType, fileName: file.name, blobKey: `file-${id}` }, now());
  await addSubmissions([{ submission, blob: file }]);
  return submission;
}

export async function dispatch(id: string, event: SubmissionEvent) {
  return updateSubmission(id, (s) => transition(s, event, now()));
}

export const approve = (id: string) => dispatch(id, { type: "APPROVE" });
export const retry = (id: string) => dispatch(id, { type: "RETRY" });
export const sendRevision = (id: string, text: string) => dispatch(id, { type: "SEND_REVISION", text });

/** The influencer's revised file: the old version is superseded, version + 1 is queued. */
export async function reviseWithFile(old: Submission, file: File) {
  const assetType = assetTypeOf(file);
  if (!assetType) return null;
  const id = newId();
  const pair = revise(old, { id, assetType, fileName: file.name, blobKey: `file-${id}` }, now());
  if (!pair) return null;
  await putSubmissions(pair, [{ key: pair[1].blobKey, blob: file }]);
  return pair[1];
}

/** Demo mode: the prepared revision of a demo file (data/demo-campaign.json assets.revision), or null. */
export function demoRevisionOf(s: Submission): string | null {
  if (!s.demoKey) return null;
  return demoAsset(s.demoKey)?.revision ?? null;
}

export async function reviseWithDemo(old: Submission, asset: string) {
  const { submission, blob } = await demoUpload({ campaignId: old.campaignId, influencer: old.influencer, asset }, analysisMs(Math.random));
  const pair = revise(old, { id: submission.id, assetType: submission.assetType, fileName: submission.fileName, blobKey: submission.blobKey, demoKey: submission.demoKey, demoMs: submission.demoMs }, now());
  if (!pair) return null;
  await putSubmissions(pair, [{ key: submission.blobKey, blob }]);
  return pair[1];
}

/**
 * “Demo: 2 story gönder”: the influencer's two stories now, then the other influencers' content drops in one by
 * one (data/demo-campaign.json pool). Returns a cancel function (reset, page closed).
 */
export function sendDemoStarter(): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let cancelled = false;
  void (async () => {
    const starters = await Promise.all(starterItems().map((it) => demoUpload(it, analysisMs(Math.random))));
    if (cancelled) return;
    await addSubmissions(starters);
    for (const { item, atMs } of poolSchedule(Math.random)) {
      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          void demoUpload(item, analysisMs(Math.random)).then(async (u) => {
            if (!cancelled) await addSubmissions([u]);
          });
        }, atMs),
      );
    }
  })();
  return () => {
    cancelled = true;
    timers.forEach(clearTimeout);
  };
}

export async function createCampaign(input: Omit<Campaign, "id" | "createdAt" | "evidence">): Promise<Campaign> {
  const slug = input.name
    .toLocaleLowerCase("tr-TR")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  const campaign: Campaign = { ...input, id: `${slug || "kampanya"}-${newId().slice(0, 4)}`, createdAt: now(), evidence: {} };
  await putCampaign(campaign);
  return campaign;
}

export function addEvidence(campaignId: string, ruleId: string, fileName: string) {
  return updateCampaign(campaignId, (c) => ({ ...c, evidence: { ...c.evidence, [ruleId]: fileName } }));
}

export function removeEvidence(campaignId: string, ruleId: string) {
  return updateCampaign(campaignId, (c) => {
    const evidence = { ...c.evidence };
    delete evidence[ruleId];
    return { ...c, evidence };
  });
}
