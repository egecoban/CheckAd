"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { demoAsset, seedAnalysisMs, seedCampaigns, seedItems, type DemoItem } from "./demo";
import { newSubmission, type Campaign, type Submission } from "./model";

/**
 * Browser-only campaign store: JSON records and file blobs in IndexedDB, shared by every window of the same
 * origin. A write is followed by a BroadcastChannel("checkad") message carrying only { type, id }; the
 * windows that receive it re-read IndexedDB. BroadcastChannel does not echo to the sender, so the writer
 * refreshes its own subscribers too. React reads it with useSyncExternalStore (server snapshot: not loaded).
 */

export type Snapshot = {
  loaded: boolean;
  campaigns: Campaign[];
  submissions: Submission[];
};

const EMPTY: Snapshot = { loaded: false, campaigns: [], submissions: [] };
const DB_NAME = "checkad";
const CHANNEL = "checkad";
type Message = { type: "campaign" | "submission" | "reset"; id: string };

let snapshot = EMPTY;
const listeners = new Set<() => void>();
const resetListeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;
let started = false;
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("campaigns", { keyPath: "id" });
      db.createObjectStore("submissions", { keyPath: "id" });
      db.createObjectStore("blobs");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB işlemi iptal edildi."));
  });

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

function emit() {
  listeners.forEach((l) => l());
}

let readSeq = 0;
/** Re-reads every record (a few dozen at most) and publishes a new snapshot. */
async function refresh() {
  const seq = ++readSeq;
  const db = await openDb();
  const tx = db.transaction(["campaigns", "submissions"], "readonly");
  const [campaigns, submissions] = await Promise.all([
    result(tx.objectStore("campaigns").getAll() as IDBRequest<Campaign[]>),
    result(tx.objectStore("submissions").getAll() as IDBRequest<Submission[]>),
  ]);
  if (seq !== readSeq) return; // a newer read is on its way
  campaigns.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  submissions.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.version - b.version);
  snapshot = { loaded: true, campaigns, submissions };
  emit();
}

async function announce(msg: Message) {
  await refresh();
  channel?.postMessage(msg);
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (e: MessageEvent<Message>) => {
    if (e.data?.type === "reset") onResetMessage();
    void refresh();
  };
  void ensureSeeded().then(refresh);
}

function onResetMessage() {
  revokeAll();
  resetListeners.forEach((l) => l());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  start();
  return () => listeners.delete(listener);
}

export const getSnapshot = () => snapshot;
const getServerSnapshot = () => EMPTY;

export function useCampaignStore(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Called in this window when the demo is reset (here or in another window). */
export function onReset(listener: () => void): () => void {
  resetListeners.add(listener);
  return () => resetListeners.delete(listener);
}

/** Serializes seeding and resets across windows. */
function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request(name, fn) as Promise<T>) : fn();
}

// ---------------------------------------------------------------- writes

export async function putCampaign(c: Campaign) {
  const db = await openDb();
  const tx = db.transaction("campaigns", "readwrite");
  tx.objectStore("campaigns").put(c);
  await done(tx);
  await announce({ type: "campaign", id: c.id });
}

/** Read-modify-write of one campaign in a single transaction. */
export async function updateCampaign(id: string, fn: (c: Campaign) => Campaign) {
  await updateRecord<Campaign>("campaigns", id, fn);
  await announce({ type: "campaign", id });
}

/** Adds submissions with their file blobs, atomically. */
export async function addSubmissions(items: { submission: Submission; blob?: Blob }[]) {
  if (!items.length) return;
  const db = await openDb();
  const tx = db.transaction(["submissions", "blobs"], "readwrite");
  for (const { submission, blob } of items) {
    tx.objectStore("submissions").put(submission);
    if (blob) tx.objectStore("blobs").put(blob, submission.blobKey);
  }
  await done(tx);
  await announce({ type: "submission", id: items[0].submission.id });
}

/**
 * Read-modify-write of one submission in a single transaction (no lost update between windows). `fn` returns
 * the same object to skip the write. Resolves to the stored record, or null when it no longer exists (reset).
 */
export async function updateSubmission(id: string, fn: (s: Submission) => Submission): Promise<Submission | null> {
  const next = await updateRecord<Submission>("submissions", id, fn);
  if (next) await announce({ type: "submission", id });
  return next;
}

/** Replaces records in one transaction (used for a revision: old version superseded + new one added). */
export async function putSubmissions(subs: Submission[], blobs: { key: string; blob: Blob }[] = []) {
  const db = await openDb();
  const tx = db.transaction(["submissions", "blobs"], "readwrite");
  subs.forEach((s) => tx.objectStore("submissions").put(s));
  blobs.forEach((b) => tx.objectStore("blobs").put(b.blob, b.key));
  await done(tx);
  await announce({ type: "submission", id: subs[0]?.id ?? "" });
}

async function updateRecord<T>(store: "campaigns" | "submissions", id: string, fn: (v: T) => T): Promise<T | null> {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  const os = tx.objectStore(store);
  let out: T | null = null;
  const get = os.get(id);
  get.onsuccess = () => {
    const cur = get.result as T | undefined;
    if (!cur) return;
    const next = fn(cur);
    out = next;
    if (next !== cur) os.put(next);
  };
  await done(tx);
  return out;
}

export async function putBlob(key: string, blob: Blob) {
  const db = await openDb();
  const tx = db.transaction("blobs", "readwrite");
  tx.objectStore("blobs").put(blob, key);
  await done(tx);
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  const db = await openDb();
  return result(db.transaction("blobs").objectStore("blobs").get(key) as IDBRequest<Blob | undefined>);
}

// ---------------------------------------------------------------- blob URLs

const urlCache = new Map<string, Promise<string | null>>();

/** Object URL of a stored blob, cached per window. */
export function blobUrl(key: string): Promise<string | null> {
  let p = urlCache.get(key);
  if (!p) {
    p = getBlob(key).then((b) => (b ? URL.createObjectURL(b) : null));
    urlCache.set(key, p);
  }
  return p;
}

function revokeAll() {
  for (const p of urlCache.values()) void p.then((u) => u && URL.revokeObjectURL(u));
  urlCache.clear();
}

/** React: the object URL of a stored blob (undefined while loading or without a key). */
export function useBlobUrl(key: string | undefined): string | undefined {
  const [state, setState] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    void blobUrl(key).then((url) => live && url && setState({ key, url }));
    return () => {
      live = false;
    };
  }, [key]);
  return key && state?.key === key ? state.url : undefined;
}

// ---------------------------------------------------------------- demo seed and reset

const newId = () => crypto.randomUUID();

/** A demo file as a queued submission: the file is fetched from public/demo and stored like an upload. */
export async function demoUpload(item: DemoItem, demoMs: number): Promise<{ submission: Submission; blob: Blob }> {
  const asset = demoAsset(item.asset);
  if (!asset) throw new Error(`Demo dosyası tanımlı değil: ${item.asset}`);
  const blob = await fetch(`/demo/${item.asset}`).then((r) => {
    if (!r.ok) throw new Error(`Demo dosyası yüklenemedi: ${item.asset}`);
    return r.blob();
  });
  const id = newId();
  const submission = newSubmission(
    {
      id,
      campaignId: item.campaignId,
      influencer: item.influencer,
      assetType: asset.assetType,
      fileName: item.asset.split("/").pop()!,
      blobKey: `file-${id}`,
      demoKey: asset.facts,
      demoMs,
    },
    new Date().toISOString(),
  );
  return { submission, blob };
}

/** The seed's files, fetched before anything is cleared (a reset never leaves the store half-empty for long). */
const prepareSeed = () => Promise.all(seedItems().map((it) => demoUpload(it, seedAnalysisMs(Math.random))));

async function writeSeed(items: Awaited<ReturnType<typeof prepareSeed>>, clear: boolean) {
  const db = await openDb();
  const tx = db.transaction(["campaigns", "submissions", "blobs"], "readwrite");
  if (clear) for (const name of ["campaigns", "submissions", "blobs"]) tx.objectStore(name).clear();
  seedCampaigns().forEach((c) => tx.objectStore("campaigns").put(c));
  for (const { submission, blob } of items) {
    tx.objectStore("submissions").put(submission);
    tx.objectStore("blobs").put(blob, submission.blobKey);
  }
  await done(tx);
}

/** First visit: the demo campaigns are created once (two windows opening together seed only once). */
async function ensureSeeded() {
  await withLock("checkad-seed", async () => {
    const db = await openDb();
    const count = await result(db.transaction("campaigns").objectStore("campaigns").count());
    if (count === 0) await writeSeed(await prepareSeed(), false);
  });
}

/**
 * "Demo'yu sıfırla": every window is told first (pool timers stop, the processor drops its work), then IndexedDB
 * is cleared and seeded again in one transaction, then every window re-reads it.
 */
export async function resetDemo() {
  const items = await prepareSeed();
  onResetMessage();
  channel?.postMessage({ type: "reset", id: "" } satisfies Message);
  await withLock("checkad-seed", () => writeSeed(items, true));
  await announce({ type: "submission", id: "" });
}
