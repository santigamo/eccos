import {
  fetchMetaMedia,
  lookupMetaMedia,
  MediaPermanentError,
  MediaTokenError,
  MediaTooLargeError,
  type MetaMediaRequest,
} from "./media-download";
import { FILE_HEADERS } from "./media-store";

// A relay-only account keeps no media (`relay-storage.ts`): each file is streamed from Meta to the caller.

export interface LiveMediaRequest extends MetaMediaRequest {
  phoneNumberId: string;
  fetch: typeof fetch;
}

export type LiveMedia =
  | { ok: true; size: number; headers: Headers; body: ReadableStream<Uint8Array> }
  | { ok: false; status: 404 | 413 | 502; error: string; reason: string };

/** Opens one file. Never throws: a failure carries no text from Meta. */
export async function openLiveMedia(input: LiveMediaRequest): Promise<LiveMedia> {
  // The token must not follow a redirect: a 3xx comes back as it is, and fails as not ok.
  const request = { ...input, fetch: ((url, init) => input.fetch(url, { ...init, redirect: "manual" })) as typeof fetch };
  try {
    const { url, size, mimeType, sha256 } = await lookupMetaMedia(request, input.phoneNumberId);
    const headers = new Headers({
      "content-type": mimeType,
      "content-length": String(size),
      ...(sha256 ? { "x-media-sha256": sha256 } : {}),
      ...FILE_HEADERS,
    });
    const source = await fetchMetaMedia(request, url);
    // Fails the body when Meta sends another size than it announced. The reader gets that error, so the pipe's is dropped.
    const { readable, writable } = new FixedLengthStream(size);
    source.pipeTo(writable).catch(() => {});
    return { ok: true, size, headers, body: readable };
  } catch (error) {
    return refusal(error);
  }
}

function refusal(error: unknown): Extract<LiveMedia, { ok: false }> {
  if (error instanceof MediaTooLargeError) return { ok: false, status: 413, error: "media_too_large", reason: "too_large" };
  if (error instanceof MediaPermanentError) return { ok: false, status: 404, error: "media not found", reason: "gone" };
  const reason = error instanceof MediaTokenError ? "token_rejected" : "unavailable";
  return { ok: false, status: 502, error: "media_unavailable", reason };
}
