import { randomUUID } from "node:crypto";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { env } from "./env.js";
import { ApiError } from "../utils/ApiError.js";

const NID_FOLDER = "bechedaw/nid";
const IMAGE_FOLDER = "bechedaw/images";

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

let configured = false;

export function isStorageConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
}

function ensureConfigured(): void {
  if (!isStorageConfigured()) {
    throw new ApiError(
      503,
      "File storage is not configured. Please contact support.",
      "STORAGE_NOT_CONFIGURED"
    );
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }
}

export function extensionForMime(mimeType: string): string | null {
  return MIME_EXTENSIONS[mimeType] ?? null;
}

function uploadBuffer(
  buffer: Buffer,
  options: Record<string, unknown>
): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error || !result) {
        reject(error ?? new Error("Cloudinary returned no upload result."));
        return;
      }
      resolve(result);
    });
    stream.end(buffer);
  });
}

export interface PrivateNidUpload {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * Uploads an NID/identity document to a private Cloudinary folder.
 * The returned storageKey encodes the delivery resource type, format and
 * public id so a short-lived signed URL can be generated later.
 */
export async function uploadPrivateNid(
  buffer: Buffer,
  mimeType: string,
  userId: string
): Promise<PrivateNidUpload> {
  ensureConfigured();

  const extension = extensionForMime(mimeType);
  if (!extension) {
    throw new ApiError(400, "Unsupported document type.", "UNSUPPORTED_FILE_TYPE");
  }

  const isPdf = mimeType === "application/pdf";
  const resourceType = isPdf ? "raw" : "image";
  const publicId = randomUUID();

  try {
    const result = await uploadBuffer(buffer, {
      folder: `${NID_FOLDER}/${userId}`,
      public_id: isPdf ? `${publicId}.pdf` : publicId,
      resource_type: resourceType,
      type: "private",
      overwrite: false,
    });

    return {
      storageKey: `${resourceType}:${extension}:${result.public_id}`,
      mimeType,
      sizeBytes: buffer.length,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      502,
      "Could not upload the document. Please try again.",
      "STORAGE_UPLOAD_FAILED"
    );
  }
}

export interface PublicImageUpload {
  url: string;
  publicId: string;
}

export async function uploadPublicImage(
  buffer: Buffer,
  mimeType: string,
  userId: string
): Promise<PublicImageUpload> {
  ensureConfigured();

  const extension = extensionForMime(mimeType);
  if (!extension) {
    throw new ApiError(400, "Unsupported image type.", "UNSUPPORTED_FILE_TYPE");
  }

  try {
    const result = await uploadBuffer(buffer, {
      folder: `${IMAGE_FOLDER}/${userId}`,
      public_id: randomUUID(),
      resource_type: "image",
      type: "upload",
      format: extension,
      overwrite: false,
    });

    return { url: result.secure_url, publicId: result.public_id };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      502,
      "Could not upload the image. Please try again.",
      "STORAGE_UPLOAD_FAILED"
    );
  }
}

/**
 * Creates a short-lived signed URL for a private NID document.
 * Never expose the raw Cloudinary URL or public id to the browser.
 */
export function getPrivateDocumentUrl(
  storageKey: string,
  expiresInSeconds = 300
): string {
  ensureConfigured();

  const [resourceType, extension, ...rest] = storageKey.split(":");
  const publicId = rest.join(":");

  if (
    (resourceType !== "image" && resourceType !== "raw") ||
    !extension ||
    !publicId
  ) {
    throw new ApiError(400, "Invalid document reference.", "INVALID_DOCUMENT_REFERENCE");
  }

  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;

  if (resourceType === "raw") {
    return cloudinary.utils.private_download_url(publicId, "", {
      resource_type: "raw",
      type: "private",
      expires_at: expiresAt,
    });
  }

  return cloudinary.utils.private_download_url(publicId, extension, {
    resource_type: "image",
    type: "private",
    expires_at: expiresAt,
  });
}
