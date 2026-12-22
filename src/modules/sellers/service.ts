import { ObjectId } from "mongodb";
import { getPrivateDocumentUrl } from "../../config/storage.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import type { PaginationMeta } from "../../utils/response.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import {
  createNotification,
  notifyAllAdmins,
} from "../notifications/repository.js";
import {
  findApplicationById,
  findApplicationsByUser,
  findLatestApplication,
  findPendingApplication,
  findUserForSellerReview,
  insertApplication,
  listApplicationsForAdmin,
  reviewPendingApplication,
  updateUserForSellerReview,
} from "./repository.js";
import type {
  AdminSellerApplicationDto,
  NidDocumentMeta,
  SellerApplicationDto,
  SellerApplicationRecord,
} from "./types.js";
import type {
  CreateSellerApplicationInput,
  ReviewSellerApplicationInput,
  SellerApplicationListQuery,
} from "./validation.js";

const DOCUMENT_FORMATS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

export function toSellerApplicationDto(
  record: SellerApplicationRecord
): SellerApplicationDto {
  return {
    id: record._id.toHexString(),
    userId: record.userId.toHexString(),
    applicationType: record.applicationType,
    businessName: record.businessName,
    businessDescription: record.businessDescription,
    nidOrDocument: {
      mimeType: record.nidOrDocument.mimeType,
      sizeBytes: record.nidOrDocument.sizeBytes,
    },
    status: record.status,
    rejectionReason: record.rejectionReason ?? null,
    reviewedBy: record.reviewedBy ? record.reviewedBy.toHexString() : null,
    reviewedAt: record.reviewedAt ?? null,
    createdAt: record.createdAt,
  };
}

/**
 * Ensures a submitted document reference belongs to the applicant's private
 * NID folder and that its encoded format matches the declared MIME type.
 */
export function validateNidDocumentReference(
  userId: string,
  document: NidDocumentMeta
): void {
  const parts = document.storageKey.split(":");
  const [resourceType, format] = parts;
  const publicId = parts.slice(2).join(":");

  const expectedPrefix = `bechedaw/nid/${userId}/`;
  if (!publicId.startsWith(expectedPrefix) || publicId.length <= expectedPrefix.length) {
    throw new ApiError(
      400,
      "The document reference does not belong to your account.",
      "INVALID_DOCUMENT_REFERENCE"
    );
  }

  const expectedFormat = DOCUMENT_FORMATS[document.mimeType];
  if (!expectedFormat || format !== expectedFormat) {
    throw new ApiError(
      400,
      "The document reference does not match the declared file type.",
      "INVALID_DOCUMENT_REFERENCE"
    );
  }

  if (resourceType === "raw" && document.mimeType !== "application/pdf") {
    throw new ApiError(400, "Invalid document reference.", "INVALID_DOCUMENT_REFERENCE");
  }

  if (resourceType === "image" && document.mimeType === "application/pdf") {
    throw new ApiError(400, "Invalid document reference.", "INVALID_DOCUMENT_REFERENCE");
  }
}

export async function getMyApplications(
  userId: string
): Promise<{ current: SellerApplicationDto | null; history: SellerApplicationDto[] }> {
  const history = await findApplicationsByUser(userId);
  const [latest] = history;
  return {
    current: latest ? toSellerApplicationDto(latest) : null,
    history: history.map(toSellerApplicationDto),
  };
}

export async function submitSellerApplication(
  user: AuthenticatedUser,
  input: CreateSellerApplicationInput
): Promise<SellerApplicationDto> {
  if (user.role === "admin") {
    throw new ApiError(
      403,
      "Administrator accounts cannot submit seller applications.",
      "FORBIDDEN"
    );
  }

  if (user.role === "seller" && user.sellerStatus === "approved") {
    throw new ApiError(
      409,
      "Your seller account is already approved.",
      "APPLICATION_ALREADY_APPROVED"
    );
  }

  const pending = await findPendingApplication(user.id);
  if (pending) {
    throw new ApiError(
      409,
      "You already have a seller application awaiting review.",
      "PENDING_APPLICATION_EXISTS"
    );
  }

  const latest = await findLatestApplication(user.id);
  if (latest?.status === "approved") {
    throw new ApiError(
      409,
      "Your seller application has already been approved.",
      "APPLICATION_ALREADY_APPROVED"
    );
  }

  validateNidDocumentReference(user.id, input.nidOrDocument);

  const applicationId = new ObjectId();
  const now = new Date();
  const record: SellerApplicationRecord = {
    _id: applicationId,
    userId: new ObjectId(user.id),
    applicationType: "self_applied",
    businessName: input.businessName.trim(),
    businessDescription: input.businessDescription.trim(),
    nidOrDocument: {
      storageKey: input.nidOrDocument.storageKey,
      mimeType: input.nidOrDocument.mimeType,
      sizeBytes: input.nidOrDocument.sizeBytes,
    },
    status: "pending",
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    createdAt: now,
  };

  await withOptionalTransaction(async (session) => {
    await insertApplication(record, session);
    await notifyAllAdmins(
      {
        type: "seller_application",
        title: "New seller application",
        message: `${user.name} submitted a seller application for review.`,
        entityType: "sellerApplication",
        entityId: applicationId,
      },
      session
    );
  });

  return toSellerApplicationDto(record);
}

export async function reviewSellerApplication(
  admin: AuthenticatedUser,
  applicationId: string,
  input: ReviewSellerApplicationInput
): Promise<SellerApplicationDto> {
  const application = await findApplicationById(applicationId);
  if (!application) {
    throw new ApiError(404, "Seller application not found.", "APPLICATION_NOT_FOUND");
  }

  if (application.status !== "pending") {
    throw new ApiError(
      409,
      "This seller application has already been reviewed.",
      "APPLICATION_ALREADY_REVIEWED"
    );
  }

  const decision = input.decision;
  const rejectionReason =
    decision === "rejected" ? input.rejectionReason?.trim() ?? null : null;
  const reviewedAt = new Date();

  const updated = await withOptionalTransaction(async (session) => {
    const reviewed = await reviewPendingApplication(
      applicationId,
      {
        status: decision,
        rejectionReason,
        reviewedBy: new ObjectId(admin.id),
        reviewedAt,
      },
      session
    );

    if (!reviewed) {
      throw new ApiError(
        409,
        "This seller application has already been reviewed.",
        "APPLICATION_ALREADY_REVIEWED"
      );
    }

    const applicant = await findUserForSellerReview(application.userId, session);
    if (!applicant) {
      throw new ApiError(404, "Applicant account not found.", "APPLICANT_NOT_FOUND");
    }

    if (applicant.role === "admin") {
      throw new ApiError(
        400,
        "Administrator accounts cannot be seller applicants.",
        "INVALID_APPLICANT"
      );
    }

    if (decision === "approved") {
      await updateUserForSellerReview(
        application.userId,
        {
          role: "seller",
          sellerStatus: "approved",
          businessName: application.businessName,
          businessDescription: application.businessDescription,
          updatedAt: reviewedAt,
        },
        session
      );
    } else if (applicant.role === "seller") {
      await updateUserForSellerReview(
        application.userId,
        { sellerStatus: "rejected", updatedAt: reviewedAt },
        session
      );
    }

    await createNotification(
      {
        recipientId: application.userId,
        type: "seller_application",
        title:
          decision === "approved"
            ? "Seller application approved"
            : "Seller application rejected",
        message:
          decision === "approved"
            ? "Congratulations! Your seller application was approved. You can now access your seller dashboard and create listings."
            : `Your seller application was rejected. Reason: ${rejectionReason}`,
        entityType: "sellerApplication",
        entityId: application._id,
      },
      session
    );

    return reviewed;
  });

  return toSellerApplicationDto(updated);
}

export interface AdminSellerApplicationPage {
  items: AdminSellerApplicationDto[];
  meta: PaginationMeta;
}

export async function listSellerApplications(
  query: SellerApplicationListQuery
): Promise<AdminSellerApplicationPage> {
  const filter = query.status ? { status: query.status } : {};
  const skip = (query.page - 1) * query.limit;
  const { records, total, applicants } = await listApplicationsForAdmin(
    filter,
    skip,
    query.limit
  );

  const items = records.map((record) => ({
    ...toSellerApplicationDto(record),
    applicant: applicants.get(record.userId.toHexString()) ?? null,
  }));

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

export async function getSellerDocumentSignedUrl(
  requester: AuthenticatedUser,
  applicationId: string
): Promise<{ signedUrl: string; expiresIn: number }> {
  const application = await findApplicationById(applicationId);
  if (!application) {
    throw new ApiError(404, "Seller application not found.", "APPLICATION_NOT_FOUND");
  }

  const isOwner = application.userId.toHexString() === requester.id;
  if (!isOwner && requester.role !== "admin") {
    throw new ApiError(
      403,
      "You do not have permission to view this document.",
      "FORBIDDEN"
    );
  }

  const expiresIn = 300;
  return {
    signedUrl: getPrivateDocumentUrl(application.nidOrDocument.storageKey, expiresIn),
    expiresIn,
  };
}
