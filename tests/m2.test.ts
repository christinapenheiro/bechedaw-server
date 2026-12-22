import { describe, expect, it } from "vitest";
import { createCategorySchema, updateCategorySchema } from "../src/modules/categories/validation.js";
import {
  detectMimeType,
  validateUploadedFile,
} from "../src/modules/uploads/fileValidation.js";
import { validateNidDocumentReference } from "../src/modules/sellers/service.js";
import {
  createSellerApplicationSchema,
  reviewSellerApplicationSchema,
} from "../src/modules/sellers/validation.js";
import { getPrivateDocumentUrl, isStorageConfigured } from "../src/config/storage.js";
import { ApiError } from "../src/utils/ApiError.js";
import { slugify } from "../src/utils/slug.js";

const USER_ID = "507f1f77bcf86cd799439011";

function makeMulterFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
  const buffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  return {
    fieldname: "file",
    originalname: "document.jpg",
    encoding: "7bit",
    mimetype: "image/jpeg",
    size: buffer.length,
    buffer,
    stream: undefined as never,
    destination: "",
    filename: "",
    path: "",
    ...overrides,
  };
}

describe("slugify", () => {
  it("normalizes display names into URL-safe slugs", () => {
    expect(slugify("Home & Kitchen")).toBe("home-kitchen");
    expect(slugify("  Electronics — Phones  ")).toBe("electronics-phones");
    expect(slugify("!!!")).toBe("");
  });
});

describe("upload file validation", () => {
  it("detects supported file types from magic bytes", () => {
    expect(detectMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectMimeType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
      )
    ).toBe("image/png");
    expect(detectMimeType(Buffer.from("%PDF-1.7\n"))).toBe("application/pdf");
    expect(detectMimeType(Buffer.from("not a real image"))).toBeNull();
  });

  it("accepts a valid declared JPEG file", () => {
    const result = validateUploadedFile(makeMulterFile(), ["image/jpeg", "image/png"]);
    expect(result).toEqual({ mimeType: "image/jpeg", sizeBytes: 6 });
  });

  it("rejects spoofed declared types", () => {
    const spoofed = makeMulterFile({ mimetype: "image/png" });
    const result = () => validateUploadedFile(spoofed, ["image/jpeg", "image/png"]);
    expect(result).toThrowError(ApiError);
    expect(result).toThrowError(
      expect.objectContaining({ statusCode: 400, code: "FILE_TYPE_MISMATCH" }) as Error
    );
  });

  it("rejects files larger than 5 MB and missing files", () => {
    const oversized = makeMulterFile({ size: 5 * 1024 * 1024 + 1 });
    expect(() => validateUploadedFile(oversized, ["image/jpeg"])).toThrowError(
      expect.objectContaining({ statusCode: 413, code: "FILE_TOO_LARGE" }) as Error
    );
    expect(() => validateUploadedFile(undefined, ["image/jpeg"])).toThrowError(
      expect.objectContaining({ statusCode: 400, code: "FILE_REQUIRED" }) as Error
    );
  });
});

describe("seller application schemas", () => {
  const validApplication = {
    businessName: "  Rahim Electronics  ",
    businessDescription: "Selling tested pre-owned phones and accessories.",
    nidOrDocument: {
      storageKey: `image:jpg:bechedaw/nid/${USER_ID}/abc-123`,
      mimeType: "image/jpeg",
      sizeBytes: 1024,
    },
  };

  it("accepts a valid application and trims text fields", () => {
    const result = createSellerApplicationSchema.safeParse(validApplication);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.businessName).toBe("Rahim Electronics");
    }
  });

  it("rejects unsupported document types and oversized documents", () => {
    expect(
      createSellerApplicationSchema.safeParse({
        ...validApplication,
        nidOrDocument: { ...validApplication.nidOrDocument, mimeType: "image/webp" },
      }).success
    ).toBe(false);

    expect(
      createSellerApplicationSchema.safeParse({
        ...validApplication,
        nidOrDocument: {
          ...validApplication.nidOrDocument,
          sizeBytes: 5 * 1024 * 1024 + 1,
        },
      }).success
    ).toBe(false);
  });

  it("requires a rejection reason only when rejecting", () => {
    expect(
      reviewSellerApplicationSchema.safeParse({ decision: "approved" }).success
    ).toBe(true);
    expect(
      reviewSellerApplicationSchema.safeParse({ decision: "rejected" }).success
    ).toBe(false);
    expect(
      reviewSellerApplicationSchema.safeParse({
        decision: "rejected",
        rejectionReason: "Document is unreadable",
      }).success
    ).toBe(true);
  });

  it("rejects document references owned by another user or with a mismatched format", () => {
    const base = {
      storageKey: `image:jpg:bechedaw/nid/${USER_ID}/abc-123`,
      mimeType: "image/jpeg" as const,
      sizeBytes: 1024,
    };
    expect(() => validateNidDocumentReference(USER_ID, base)).not.toThrow();

    expect(() =>
      validateNidDocumentReference("507f1f77bcf86cd799439099", base)
    ).toThrowError(
      expect.objectContaining({ statusCode: 400, code: "INVALID_DOCUMENT_REFERENCE" }) as Error
    );

    expect(() =>
      validateNidDocumentReference(USER_ID, {
        ...base,
        mimeType: "application/pdf",
      })
    ).toThrowError(
      expect.objectContaining({ statusCode: 400, code: "INVALID_DOCUMENT_REFERENCE" }) as Error
    );
  });
});

describe("category request schemas", () => {
  it("validates create and update payloads", () => {
    expect(
      createCategorySchema.safeParse({
        name: "Electronics",
        description: "Phones, laptops, and accessories in good condition.",
        image: "https://example.com/electronics.jpg",
      }).success
    ).toBe(true);

    expect(
      createCategorySchema.safeParse({
        name: "E",
        description: "short",
        image: "not-a-url",
      }).success
    ).toBe(false);

    expect(updateCategorySchema.safeParse({}).success).toBe(false);
    expect(updateCategorySchema.safeParse({ isActive: false }).success).toBe(true);
  });
});

describe("private storage configuration", () => {
  it("signs short-lived private document URLs only when storage is configured", () => {
    const storageKey = `image:jpg:bechedaw/nid/${USER_ID}/abc-123`;

    if (!isStorageConfigured()) {
      expect(() => getPrivateDocumentUrl(storageKey)).toThrowError(
        expect.objectContaining({ statusCode: 503, code: "STORAGE_NOT_CONFIGURED" }) as Error
      );
      return;
    }

    const signedUrl = getPrivateDocumentUrl(storageKey, 300);
    expect(signedUrl).toContain("api.cloudinary.com");
    expect(signedUrl).toContain("/image/download");
    expect(signedUrl).toContain("expires_at=");
    expect(signedUrl).toContain("signature=");
  });
});
