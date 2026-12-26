import { churchDate } from "@/data/core/church-date";
import { addDays } from "@/data/hiring/start-date";

/** A start date inside the accepted range (E08-REQ-02): two weeks from today in church time. */
export const HIRE_START = addDays(churchDate(new Date()), 14);
