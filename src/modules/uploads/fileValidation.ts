import { MAX_FILE_BYTES } from "../../shared/constants/index.js";
import { ApiError } from "../../utils/ApiError.js";

export const NID_MIME_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;
export const PUBLIC_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type NidMimeType = (typeof NID_MIME_TYPES)[number];
export type PublicImageMimeType = (typeof PUBLIC_IMAGE_MIME_TYPES)[number];

function startsWithBytes(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) return false;
  return bytes.every((byte, index) => buffer[index] === byte);
}

/**
 * Detects a supported file type from magic bytes (never trusts the filename).
 */
export function detectMimeType(buffer: Buffer): string | null {
  if (startsWithBytes(buffer, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.toString("ascii", 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

function normalizeDeclaredMime(mimeType: string): string {
  return mimeType === "image/jpg" ? "image/jpeg" : mimeType.toLowerCase();
}

export interface ValidatedFile {
  mimeType: string;
  sizeBytes: number;
}

export function validateUploadedFile(
  file: Express.Multer.File | undefined,
  allowedTypes: readonly string[]
): ValidatedFile {
  if (!file || !file.buffer || file.size === 0) {
    throw new ApiError(400, "A file is required.", "FILE_REQUIRED");
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new ApiError(
      413,
      "File is too large. The maximum size is 5 MB.",
      "FILE_TOO_LARGE"
    );
  }

  const detected = detectMimeType(file.buffer);
  if (!detected || !allowedTypes.includes(detected)) {
    throw new ApiError(
      400,
      "Unsupported file type. Please upload a valid JPEG, PNG, WebP, or PDF file.",
      "UNSUPPORTED_FILE_TYPE"
    );
  }

  const declared = normalizeDeclaredMime(file.mimetype ?? "");
  if (declared && declared !== detected) {
    throw new ApiError(
      400,
      "The file contents do not match the declared file type.",
      "FILE_TYPE_MISMATCH"
    );
  }

  return { mimeType: detected, sizeBytes: file.size };
}
