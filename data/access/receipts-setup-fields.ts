/** The year and id checks the chart and rate settings share. */

import * as z from "zod";
import { CHART_YEAR_MAX, CHART_YEAR_MIN } from "@/data/receipts/model";

export const yearField = z.coerce.number().int().min(CHART_YEAR_MIN, { error: `Enter a year from ${CHART_YEAR_MIN}.` }).max(CHART_YEAR_MAX, { error: `Enter a year up to ${CHART_YEAR_MAX}.` });
export const idField = z.uuid();
