import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Validates and replaces request parts with parsed (typed/sanitized) values.
 * Uses Object.defineProperty because Express 5 exposes `req.query` as a getter.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parts = ["params", "query", "body"] as const;
      for (const part of parts) {
        const schema = schemas[part];
        if (!schema) continue;
        const parsed = schema.parse(req[part]);
        Object.defineProperty(req, part, {
          value: parsed,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
