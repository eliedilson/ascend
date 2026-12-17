import { z } from "zod";

/**
 * A rule that carries no sentence of its own (a maximum length, a largest number) would
 * otherwise answer in the validation library's own English ("Too big: expected number to be
 * <=3650"). These are sentences a person can read, and the dictionary can translate.
 */
export const VALIDATION_SENTENCES = ["That is too long.", "That is too short.", "That number is too large.", "That number is too small.", "That value is not valid."] as const;

z.config({
  customError: (issue) => {
    const text = issue.origin === "string" || issue.origin === "array" || issue.origin === "set" || issue.origin === "file";
    if (issue.code === "too_big") return text ? "That is too long." : "That number is too large.";
    if (issue.code === "too_small") return text ? "That is too short." : "That number is too small.";
    return "That value is not valid.";
  },
});
