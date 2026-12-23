import type { MediaRange } from "@eccos/gateway-contract";

const WABA_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MEDIA_ID = /^\d{1,32}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/i;
const LIST_PAGE_SIZE = 1000;

/** For every response that carries a customer's file: it may be HTML or SVG, and must never run as a page of this origin. */
export const FILE_HEADERS = {
  "cache-control": "no-store",
  "content-disposition": "attachment",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
};

export interface MediaInput {
  wabaId: string;
  mediaId: string;
  /** A stream must have a known length (a `FixedLengthStream`): R2 refuses an unbounded body. */
  body: ReadableStream | ArrayBuffer | ArrayBufferView | Blob | string;
  contentType: string;
  /** Hex SHA-256 of `body`. R2 rejects the write when the bytes do not match. */
  sha256?: string;
}

export interface StoredMedia {
  body: ReadableStream;
  contentType: string | undefined;
  sha256: string | undefined;
  size: number;
  range?: { offset: number; length: number };
}

function wabaPrefix(wabaId: string): string {
  if (!WABA_ID.test(wabaId)) throw new Error("Invalid WABA ID for media storage");
  return `waba/${wabaId}/media/`;
}

function mediaKey(wabaId: string, mediaId: string): string {
  if (!MEDIA_ID.test(mediaId)) throw new Error("Invalid media ID");
  return `${wabaPrefix(wabaId)}${mediaId}`;
}

export async function putMedia(bucket: R2Bucket, input: MediaInput): Promise<void> {
  const { wabaId, mediaId, body, contentType } = input;
  if (input.sha256 !== undefined && !SHA256_HEX.test(input.sha256)) throw new Error("Invalid SHA-256 digest");
  // Meta and R2 both take lowercase hex; the stored metadata must match what R2 checked.
  const sha256 = input.sha256?.toLowerCase();
  await bucket.put(mediaKey(wabaId, mediaId), body, {
    httpMetadata: { contentType },
    customMetadata: sha256 ? { sha256 } : undefined,
    sha256,
  });
}

/** Deletes the objects for these media ids under one WABA. Missing keys are not an error. */
export async function deleteMediaObjects(bucket: R2Bucket, wabaId: string, mediaIds: string[]): Promise<void> {
  if (mediaIds.length === 0) return;
  await bucket.delete(mediaIds.map((mediaId) => mediaKey(wabaId, mediaId)));
}

export async function getMedia(
  bucket: R2Bucket,
  wabaId: string,
  mediaId: string,
  range?: MediaRange,
): Promise<StoredMedia | null> {
  const object = await bucket.get(mediaKey(wabaId, mediaId), range ? { range } : undefined);
  if (!object) return null;
  const resolved = range ? (object.range as { offset?: number; length?: number } | undefined) : undefined;
  return {
    body: object.body,
    contentType: object.httpMetadata?.contentType,
    sha256: object.customMetadata?.sha256,
    size: object.size,
    range: resolved?.length === undefined ? undefined : { offset: resolved.offset ?? 0, length: resolved.length },
  };
}

/** Deletes every object under the WABA's prefix, page by page. Returns the count removed. `assertCurrent`
 * throws to stop before a listed page is deleted. */
export async function deleteMediaForWaba(bucket: R2Bucket, wabaId: string, assertCurrent?: () => void): Promise<number> {
  const prefix = wabaPrefix(wabaId);
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor, limit: LIST_PAGE_SIZE });
    assertCurrent?.();
    if (page.objects.length > 0) {
      await bucket.delete(page.objects.map((object) => object.key));
      deleted += page.objects.length;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return deleted;
}
