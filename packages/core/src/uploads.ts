import { graphBaseUrl, type MetaAppConfig } from "./config-schema";

export interface UploadFile {
  mimeType: string;
  bytes: ArrayBuffer;
}

type Failure = { ok: false; status: number; error: unknown };

/** Upload a template header's review sample through Meta's Resumable Upload API, which is addressed to the app. */
export async function uploadTemplateSample(
  cfg: MetaAppConfig,
  appId: string,
  file: UploadFile,
): Promise<{ ok: true; handle: string } | Failure> {
  const query = new URLSearchParams({
    file_name: fileName(file.mimeType),
    file_length: String(file.bytes.byteLength),
    file_type: file.mimeType,
  });
  const session = await postGraph(cfg, `${appId}/uploads?${query}`, { authorization: `Bearer ${cfg.META_ACCESS_TOKEN}` });
  if (!session.ok) return session;
  const id = (session.data as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !id.startsWith("upload:")) return { ok: false, status: 0, error: "Meta opened no upload session" };

  // This step alone takes the token as `OAuth`, not `Bearer`.
  const upload = await postGraph(cfg, id, { authorization: `OAuth ${cfg.META_ACCESS_TOKEN}`, file_offset: "0" }, file.bytes);
  if (!upload.ok) return upload;
  const handle = (upload.data as { h?: unknown } | null)?.h;
  return typeof handle === "string" && handle ? { ok: true, handle } : { ok: false, status: 0, error: "Meta returned no file handle" };
}

/** Upload a file to send from `phoneNumberId`. Meta keeps it 30 days, for that number. */
export async function uploadMessageMedia(
  cfg: MetaAppConfig,
  phoneNumberId: string,
  file: UploadFile,
): Promise<{ ok: true; id: string } | Failure> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", file.mimeType);
  form.set("file", new Blob([file.bytes], { type: file.mimeType }), fileName(file.mimeType));
  const upload = await postGraph(cfg, `${encodeURIComponent(phoneNumberId)}/media`, { authorization: `Bearer ${cfg.META_ACCESS_TOKEN}` }, form);
  if (!upload.ok) return upload;
  const id = (upload.data as { id?: unknown } | null)?.id;
  return typeof id === "string" && id ? { ok: true, id } : { ok: false, status: 0, error: "Meta returned no media id" };
}

/** Never the operator's own file name. */
const fileName = (mimeType: string) => `file.${mimeType.split("/")[1]}`;

async function postGraph(
  cfg: MetaAppConfig,
  path: string,
  headers: Record<string, string>,
  body?: ArrayBuffer | FormData,
): Promise<{ ok: true; data: unknown } | Failure> {
  try {
    const res = await (cfg.fetch ?? fetch)(`${graphBaseUrl(cfg)}/${path}`, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(60_000),
    });
    const json = await res.json().catch(() => null);
    return res.ok ? { ok: true, data: json } : { ok: false, status: res.status, error: json };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }
}
