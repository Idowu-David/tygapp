import { Book } from "../models/Book";
import { Types } from "mongoose";

export const newBook = async (
  clubId: string,
  title: string,
  author: string,
  noOfPages: number,
  noOfChapters: number,
  sourceLink: { label: string; url: string },
  startedAt?: Date,
) => {
  return await Book.create({
    clubId,
    title,
    author,
    noOfPages,
    noOfChapters,
    sourceLink,
    startedAt,
  });
};

export const findBook = async (
  bookId: Types.ObjectId | string,
  clubId: Types.ObjectId | string,
) => {
  return await Book.findOne({
    _id: bookId,
    clubId,
  });
};

// Scoped to the caller's club — was Book.find(), which returned every club's books.
export const getAllBooks = async (clubId: Types.ObjectId | string) => {
  return await Book.find({ clubId });
};