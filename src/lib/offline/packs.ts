import {
  getOfflineDb,
  requestPersistentStorage,
  type OfflineQuizPack,
  type OfflineResourceItem,
} from "./db";
import type { ResourceRow } from "@/types/database";

export async function downloadQuizPack(quizId: string): Promise<OfflineQuizPack> {
  const res = await fetch(`/api/v1/quizzes/${encodeURIComponent(quizId)}/offline-pack`, {
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok || !data?.pack) {
    throw new Error(data?.error?.message || "Failed to download offline quiz pack.");
  }

  const pack: OfflineQuizPack = data.pack;
  const db = getOfflineDb();
  await db.packs.put(pack);
  void requestPersistentStorage();
  return pack;
}

export async function saveLocalQuizPack(pack: OfflineQuizPack): Promise<OfflineQuizPack> {
  const db = getOfflineDb();
  await db.packs.put(pack);
  void requestPersistentStorage();
  return pack;
}

export async function listDownloadedQuizPacks(): Promise<OfflineQuizPack[]> {
  const db = getOfflineDb();
  return db.packs.orderBy("downloadedAt").reverse().toArray();
}

export async function getDownloadedQuizPack(quizId: string): Promise<OfflineQuizPack | null> {
  const db = getOfflineDb();
  const pack = await db.packs.get(quizId);
  return pack ?? null;
}

export async function deleteDownloadedQuizPack(quizId: string): Promise<void> {
  const db = getOfflineDb();
  await db.packs.delete(quizId);
}

export async function downloadResourceOffline(resourceId: string): Promise<OfflineResourceItem> {
  const res = await fetch(`/api/v1/resources/${encodeURIComponent(resourceId)}`, {
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok || !data?.resource) {
    throw new Error(data?.error?.message || "Failed to download resource.");
  }

  const r = data.resource as ResourceRow;
  const item: OfflineResourceItem = {
    id: r.id,
    subjectId: r.subject_id,
    topicId: r.topic_id,
    title: r.title,
    type: r.type,
    contentMd: r.content_md,
    externalUrl: r.external_url,
    sizeBytes: r.size_bytes || (r.content_md ? new TextEncoder().encode(r.content_md).length : 0),
    downloadedAt: new Date().toISOString(),
  };

  const db = getOfflineDb();
  await db.resources.put(item);
  void requestPersistentStorage();
  return item;
}

export async function listDownloadedResources(): Promise<OfflineResourceItem[]> {
  const db = getOfflineDb();
  return db.resources.orderBy("downloadedAt").reverse().toArray();
}

export async function getDownloadedResource(id: string): Promise<OfflineResourceItem | null> {
  const db = getOfflineDb();
  return (await db.resources.get(id)) ?? null;
}

export async function deleteDownloadedResource(id: string): Promise<void> {
  const db = getOfflineDb();
  await db.resources.delete(id);
}
