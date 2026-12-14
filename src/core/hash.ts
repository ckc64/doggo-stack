import { createHash } from "node:crypto";

// A content hash that ignores line ending style in text (TD-39).
// A checkout that converts line endings must not make every file DOGGO Stack installed look edited.
// Content with a NUL byte is treated as binary and hashed as it is.
export function hashContent(content: string | Uint8Array): string {
  let bytes = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
  if (!bytes.includes(0)) {
    // latin1 maps every byte to one character and back, so only the line endings change.
    bytes = Buffer.from(bytes.toString("latin1").replaceAll("\r\n", "\n"), "latin1");
  }
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}
