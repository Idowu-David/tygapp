import { findBook } from "../services/book.service";
import { findClub, newClub, updateClub } from "../services/club.service";
import { AuthRequest } from "../types";
import { Response } from "express";
import { Types, isValidObjectId } from "mongoose";

const invalid = (message: string) => ({
  status: "error",
  error: { code: "VALIDATION_ERROR", message },
});

// POST /club
export const addNewClub = async (req: AuthRequest, res: Response) => {
  try {
    const {
      name,
      joinCode,
      joinCodeExpiresAt,
      timezone,
      minReflectionWords,
      pauseWeeksPerTerm,
      consent,
    } = req.body;

    if (!name || !joinCode) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "INCOMPLETE_PAYLOAD",
          message: "name and joincode are required",
        },
      });
    }

    const settings = {
      timezone: timezone ?? "Africa/Lagos",
      minReflectionWords: minReflectionWords ?? 10,
      pauseWeeksPerTerm: pauseWeeksPerTerm ?? 1,
      requireGuardianConsentUnder18: consent ?? false,
    };

    const club = await newClub(name, settings, joinCode, joinCodeExpiresAt);

    if (!club) {
      return res.status(400).json({
        status: "error",
        error: { code: "ADD_CLUB_ERROR", message: "Failed to add new club" },
      });
    }

    return res.status(201).json({
      status: "success",
      message: "Successfully added a new club",
      data: club,
    });
  } catch (error) {
    return res.status(400).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: `An error occured: ${error}` },
    });
  }
};

// GET /clubs/current  (admin)
// The caller's own club: name, join code, settings and the current book.
export const getCurrentClub = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_ID_ERROR", message: "Club ID is required" },
      });
    }

    const club = await findClub(clubId);

    if (!club) {
      return res.status(404).json({
        status: "error",
        error: { code: "CLUB_NOT_FOUND", message: "Club not found" },
      });
    }

    return res.status(200).json({
      status: "success",
      data: {
        id: String(club._id),
        name: club.name,
        joinCode: club.joinCode,
        settings: {
          minReflectionWords: club.settings.minReflectionWords,
          currentBookId: club.settings.currentBookId
            ? String(club.settings.currentBookId)
            : null,
        },
      },
    });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// PATCH /clubs  (admin)
export const editClub = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: {
          code: "UNAUTHENTICATED",
          message: "You must be authenticated to edit a club",
        },
      });
    }

    const {
      name,
      joinCode,
      joinCodeExpiresAt,
      timezone,
      minReflectionWords,
      pauseWeeksPerTerm,
      consent,
    } = req.body;

    const updates: Record<string, unknown> = {};

    // These three reach members directly (the club name, the code they
    // join with, the minimum takeaway length), so they're validated here
    // instead of letting bad values through to Mongoose.
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim() || name.trim().length > 60) {
        return res.status(400).json(invalid("Club name must be 1–60 characters."));
      }
      updates.name = name.trim();
    }

    if (joinCode !== undefined) {
      const code = typeof joinCode === "string" ? joinCode.trim().toUpperCase() : "";
      if (!/^[A-Z0-9]{4,12}$/.test(code)) {
        return res
          .status(400)
          .json(invalid("Join code must be 4–12 letters or numbers."));
      }
      updates.joinCode = code;
    }

    if (joinCodeExpiresAt !== undefined) {
      updates.joinCodeExpiresAt = joinCodeExpiresAt;
    }

    // Nested settings: use dotted paths
    if (timezone !== undefined) {
      updates["settings.timezone"] = timezone;
    }

    if (minReflectionWords !== undefined) {
      const n = Number(minReflectionWords);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        return res
          .status(400)
          .json(invalid("Minimum takeaway length must be a whole number from 1 to 100."));
      }
      updates["settings.minReflectionWords"] = n;
    }

    if (pauseWeeksPerTerm !== undefined) {
      updates["settings.pauseWeeksPerTerm"] = pauseWeeksPerTerm;
    }

    if (consent !== undefined) {
      updates["settings.requireGuardianConsentUnder18"] = consent;
    }

    // Reject an empty update
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "EMPTY_UPDATE",
          message: "Provide at least one field to update",
        },
      });
    }

    // Was updateClub("GELM", updates): a hard-coded join code, so it edited
    // that one club no matter who was logged in. Now scoped to the caller.
    const updatedClub = await updateClub(clubId, updates);

    if (!updatedClub) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "CLUB_NOT_FOUND",
          message: "Club not found or could not be updated",
        },
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Successfully updated the club",
      data: updatedClub,
    });
  } catch (error: any) {
    // The unique index on joinCode: another club already uses it.
    if (error?.code === 11000) {
      return res.status(409).json({
        status: "error",
        error: {
          code: "JOIN_CODE_TAKEN",
          message: "Another club already uses that join code.",
        },
      });
    }

    console.error("Error updating club:", error);

    return res.status(500).json({
      status: "error",
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred while updating the club",
      },
    });
  }
};

// PATCH /club/current-book
export const setCurrentBook = async (req: AuthRequest, res: Response) => {
  try {
    const bookId = req.body.bookId as Types.ObjectId;
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_ID_ERROR", message: "Club ID is required" },
      });
    }

    const book = isValidObjectId(bookId)
      ? await findBook(bookId, clubId)
      : null;

    if (!book) {
      return res.status(404).json({
        status: "error",
        error: { code: "BOOK_NOT_FOUND", message: "Book not found in this club" },
      });
    }

    const club = await findClub(clubId);

    if (!club) {
      return res.status(404).json({
        status: "error",
        error: { code: "CLUB_NOT_FOUND", message: "Club not found" },
      });
    }

    club.settings.currentBookId = bookId;
    await club.save();

    return res.status(200).json({
      status: "success",
      message: "Current book updated successfully",
      data: {
        currentBookId: bookId,
      },
    });
  } catch (error) {
    return res.status(400).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: `An error occured: ${error}` },
    });
  }
};
