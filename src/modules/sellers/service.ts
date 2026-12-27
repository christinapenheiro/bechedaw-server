import { ObjectId, type Filter } from "mongodb";
import { getPrivateDocumentUrl } from "../../config/storage.js";
import type { AuthenticatedUser } from "../../types/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import type { PaginationMeta } from "../../utils/response.js";
import { withOptionalTransaction } from "../../utils/transaction.js";
import { listSellerListingsForAdmin } from "../listings/service.js";
import {
  createNotification,
  notifyAllAdmins,
} from "../notifications/repository.js";
import { getSellerSalesSummary } from "../orders/service.js";
import {
  countNonDeletedListingsBySellerIds,
  countOrdersBySellerIds,
  findApplicationById,
  findApplicationsByUser,
  findLatestApplication,
  findPendingApplication,
  findSellerAccountById,
  findUserForSellerReview,
  insertApplication,
  listApplicationsForAdmin,
  listSellerAccountsForAdmin,
  reviewPendingApplication,
  updateSellerSuspension,
  updateUserForSellerReview,
  type AdminSellerListResult,
  type AdminSellerUserDocument,
  type AdminSellerUserRecord,
} from "./repository.js";
import type {
  AdminSellerAccountDto,
  AdminSellerApplicationDto,
  AdminSellerOverviewDto,
  NidDocumentMeta,
  SellerApplicationDto,
  SellerApplicationRecord,
} from "./types.js";
import type {
  AdminSellerListQuery,
  CreateSellerApplicationInput,
  ReviewSellerApplicationInput,
  SellerApplicationListQuery,
  SuspendSellerInput,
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
    nidOrDocument: record.nidOrDocument
      ? {
          mimeType: record.nidOrDocument.mimeType,
          sizeBytes: record.nidOrDocument.sizeBytes,
        }
      : null,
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

  if (!application.nidOrDocument?.storageKey) {
    throw new ApiError(
      404,
      "No identity document is attached to this application.",
      "DOCUMENT_NOT_FOUND"
    );
  }

  const expiresIn = 300;
  return {
    signedUrl: getPrivateDocumentUrl(
      application.nidOrDocument.storageKey,
      expiresIn
    ),
    expiresIn,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toAdminSellerAccountDto(
  record: AdminSellerUserRecord,
  counts: { listingsCount: number; salesCount: number }
): AdminSellerAccountDto {
  return {
    id: record._id.toHexString(),
    name: record.name,
    email: record.email,
    phone: record.phone ?? null,
    image: record.image ?? null,
    businessName: record.businessName ?? null,
    businessDescription: record.businessDescription ?? null,
    sellerStatus: record.sellerStatus ?? null,
    isSuspended: Boolean(record.isSuspended),
    isBanned: Boolean(record.isBanned),
    ratingAverage: record.ratingAverage ?? 0,
    ratingCount: record.ratingCount ?? 0,
    listingsCount: counts.listingsCount,
    salesCount: counts.salesCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export interface AdminSellerPage {
  items: AdminSellerAccountDto[];
  meta: PaginationMeta;
}

export async function listAdminSellers(
  query: AdminSellerListQuery
): Promise<AdminSellerPage> {
  const filter: Filter<AdminSellerUserDocument> = { role: "seller" };
  if (query.sellerStatus) filter.sellerStatus = query.sellerStatus;
  if (query.isSuspended !== undefined) filter.isSuspended = query.isSuspended;

  const search = query.search?.trim();
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { name: { $regex: pattern } },
      { email: { $regex: pattern } },
      { businessName: { $regex: pattern } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const { records, total }: AdminSellerListResult =
    await listSellerAccountsForAdmin(filter, skip, query.limit);
  const sellerIds = records.map((record) => record._id);
  const [listingCounts, orderCounts] = await Promise.all([
    countNonDeletedListingsBySellerIds(sellerIds),
    countOrdersBySellerIds(sellerIds),
  ]);

  const items = records.map((record) => {
    const id = record._id.toHexString();
    return toAdminSellerAccountDto(record, {
      listingsCount: listingCounts.get(id) ?? 0,
      salesCount: orderCounts.get(id) ?? 0,
    });
  });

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

export async function setSellerSuspension(
  sellerId: string,
  input: SuspendSellerInput
): Promise<{ _id: string; isSuspended: boolean }> {
  const seller = await findSellerAccountById(sellerId);
  if (!seller) {
    throw new ApiError(404, "Seller not found.", "SELLER_NOT_FOUND");
  }

  if (Boolean(seller.isSuspended) === input.isSuspended) {
    return {
      _id: seller._id.toHexString(),
      isSuspended: Boolean(seller.isSuspended),
    };
  }

  const now = new Date();
  const reason = input.reason?.trim() || null;

  const updated = await withOptionalTransaction(async (session) => {
    const next = await updateSellerSuspension(
      seller._id,
      input.isSuspended,
      now,
      session
    );
    if (!next) {
      throw new ApiError(404, "Seller not found.", "SELLER_NOT_FOUND");
    }

    await createNotification(
      {
        recipientId: seller._id,
        type: "admin_action",
        title: input.isSuspended
          ? "Seller account suspended"
          : "Seller account reinstated",
        message: input.isSuspended
          ? `Your seller account has been suspended by an administrator.${
              reason ? ` Reason: ${reason}` : ""
            } Your listings are hidden from the marketplace until the suspension is lifted.`
          : `Your seller account suspension has been lifted.${
              reason ? ` Reason: ${reason}` : ""
            } You can use your seller dashboard again.`,
      },
      session
    );

    return next;
  });

  return {
    _id: updated._id.toHexString(),
    isSuspended: Boolean(updated.isSuspended),
  };
}

export async function getAdminSellerOverview(
  sellerId: string
): Promise<AdminSellerOverviewDto> {
  const seller = await findSellerAccountById(sellerId);
  if (!seller) {
    throw new ApiError(404, "Seller not found.", "SELLER_NOT_FOUND");
  }

  const canonicalId = seller._id.toHexString();
  const [listings, listingCounts, orderCounts, sales] = await Promise.all([
    listSellerListingsForAdmin(canonicalId),
    countNonDeletedListingsBySellerIds([seller._id]),
    countOrdersBySellerIds([seller._id]),
    getSellerSalesSummary(canonicalId),
  ]);

  return {
    seller: toAdminSellerAccountDto(seller, {
      listingsCount: listingCounts.get(canonicalId) ?? listings.length,
      salesCount: orderCounts.get(canonicalId) ?? sales.totalOrders,
    }),
    listings,
    sales,
  };
}
