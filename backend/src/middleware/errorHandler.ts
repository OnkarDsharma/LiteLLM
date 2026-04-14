import type { NextFunction, Request, Response } from "express";

import { HttpError } from "../utils/httpError.js";

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Route not found",
    },
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code ?? "HTTP_ERROR",
        message: err.message,
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : "Unexpected error";

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message,
    },
  });
}
