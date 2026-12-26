// What the applicant operations answer when they can't find or accept something.

import * as z from "zod";
import { fieldErrors } from "@/data/core/errors";
import { fail } from "@/data/core/result";

export const APPLICATION_NOT_FOUND = "This candidate isn't available.";

export const invalid = <T>(error: z.ZodError) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));
