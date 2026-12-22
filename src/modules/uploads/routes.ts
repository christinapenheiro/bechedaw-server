import { Router } from "express";
import multer from "multer";
import { loadActiveUser, verifyTokenSubject } from "../../middleware/auth.js";
import { uploadRateLimiter } from "../../middleware/rateLimiter.js";
import { requireRole } from "../../middleware/rbac.js";
import { verifyJwt } from "../../middleware/verifyJwt.js";
import { MAX_FILE_BYTES } from "../../shared/constants/index.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { handleUploadImage, handleUploadNid } from "./controller.js";

export const uploadsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 1 },
});

uploadsRouter.use(verifyJwt, verifyTokenSubject, loadActiveUser);

uploadsRouter.post(
  "/image",
  requireRole("user", "seller", "admin"),
  uploadRateLimiter,
  upload.single("file"),
  asyncHandler(handleUploadImage)
);

uploadsRouter.post(
  "/nid",
  requireRole("user", "seller"),
  uploadRateLimiter,
  upload.single("file"),
  asyncHandler(handleUploadNid)
);
