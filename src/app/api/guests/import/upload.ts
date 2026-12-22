import type { NextRequest } from "next/server";
import { errors } from "@/lib/http";
import { MAX_IMPORT_BYTES, parseUpload } from "@/lib/services/import";

/** Reads the multipart upload: a `file` field plus an optional JSON `options` field. */
export async function readUpload(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw errors.invalid("Choose a file to upload.");
  if (file.size > MAX_IMPORT_BYTES) throw errors.invalid("The file is larger than 5 MB.");
  const rows = await parseUpload(file.name, Buffer.from(await file.arrayBuffer()));
  let options: Record<string, unknown> = {};
  const raw = form?.get("options");
  if (typeof raw === "string" && raw) {
    try {
      options = JSON.parse(raw);
    } catch {
      throw errors.invalid("Bad import options.");
    }
  }
  return { fileName: file.name, rows, options };
}
