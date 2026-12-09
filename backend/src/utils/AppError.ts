import { Response } from "express";

// Thrown by services for expected failures (not found, conflict, forbidden...).
// Controllers turn it into the standard nested envelope with sendError().
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function sendError(res: Response, err: unknown) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      status: "error",
      error: { code: err.code, message: err.message },
    });
  }
  console.error(`An internal server error occurred: ${err}`);
  return res.status(500).json({
    status: "error",
    error: { code: "SERVER_ERROR", message: "Server error" },
  });
}
