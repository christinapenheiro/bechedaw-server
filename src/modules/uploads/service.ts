import {
  uploadPrivateNid,
  uploadPublicImage,
  type PrivateNidUpload,
  type PublicImageUpload,
} from "../../config/storage.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import {
  NID_MIME_TYPES,
  PUBLIC_IMAGE_MIME_TYPES,
  validateUploadedFile,
} from "./fileValidation.js";

export async function storeNidDocument(
  file: Express.Multer.File | undefined,
  user: AuthenticatedUser
): Promise<PrivateNidUpload> {
  const validated = validateUploadedFile(file, NID_MIME_TYPES);
  return uploadPrivateNid(file!.buffer, validated.mimeType, user.id);
}

export async function storePublicImage(
  file: Express.Multer.File | undefined,
  user: AuthenticatedUser
): Promise<PublicImageUpload> {
  const validated = validateUploadedFile(file, PUBLIC_IMAGE_MIME_TYPES);
  return uploadPublicImage(file!.buffer, validated.mimeType, user.id);
}
