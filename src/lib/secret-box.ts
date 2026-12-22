import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Encrypts secrets kept in the database (AES-256-GCM), so a copied database does not reveal them.
// Changing DATA_KEY (or AUTH_SECRET, when DATA_KEY is empty) makes saved secrets unreadable.

function key(): Buffer {
  const secret = process.env.DATA_KEY || process.env.AUTH_SECRET;
  if (!secret) throw new Error("Set DATA_KEY or AUTH_SECRET before saving secrets.");
  return createHash("sha256").update(`eventspro:secret-box:${secret}`).digest();
}

export function seal(text: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

export function open(box: string): string {
  const b = Buffer.from(box, "base64");
  const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
