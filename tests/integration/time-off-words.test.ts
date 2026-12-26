// Epic 24: who answers and how days are said. Nothing is read or saved.
import { describe, expect, it } from "vitest";
import { answerers, daysWords, meets, overlapWords, readersWords, waitingWords, weeksToShow, type Days, type Deciders, type Off } from "@/src/time-off/model";


describe("words and days", () => {
  const d = (first: string, last = first, part: Days["part"] = "all"): Days => ({ first, last, part });
  const off = (name: string, days: Days, asked = false): Off => ({ ...days, id: name, who: name, name, asked });
  const person = (id: string, name: string, active = true) => ({ id, name, active });
  const deciders = (more: Partial<Deciders> = {}): Deciders => ({ approver: person("a", "Avery Lane"), backup: person("m", "Marlow Finch"), approverOff: false, ...more });

  it("a morning and an afternoon do not meet; anything else on the same day does", () => {
    expect(meets(d("2027-07-08", "2027-07-08", "morning"), d("2027-07-08", "2027-07-08", "afternoon"))).toBe(false);
    expect(meets(d("2027-07-08", "2027-07-08", "morning"), d("2027-07-08", "2027-07-08", "morning"))).toBe(true);
    expect(meets(d("2027-07-08", "2027-07-08", "morning"), d("2027-07-05", "2027-07-09"))).toBe(true);
    expect(meets(d("2027-07-08"), d("2027-07-09"))).toBe(false);
  });

  it("says days the way people do", () => {
    const today = "2027-07-06";
    expect(daysWords(d("2027-07-12", "2027-07-16"), today)).toBe("July 12 to 16");
    expect(daysWords(d("2027-07-30", "2027-08-03"), today)).toBe("July 30 to August 3");
    expect(daysWords(d("2027-07-08", "2027-07-08", "morning"), today)).toBe("Thursday, July 8, morning");
    expect(daysWords(d("2027-12-30", "2028-01-03"), today)).toBe("December 30 to January 3, 2028");
    expect(daysWords(d("2028-01-03", "2028-01-05"), today)).toBe("January 3 to 5, 2028");
  });

  it("says who else is off, and only for whom it is a yes", () => {
    const week = d("2027-07-12", "2027-07-16");
    const others = [off("Della Reyes", d("2027-07-14", "2027-07-23")), off("Jonah Pike", d("2027-07-14", "2027-07-16"))];
    expect(overlapWords(week, others)).toBe("2 others are off, Wednesday to Friday");
    expect(overlapWords(week, others.slice(0, 1))).toBe("Della is off, Wednesday to Friday");
    expect(overlapWords(week, [off("Indra Moss", d("2027-07-13"), true)])).toBeNull();
    expect(overlapWords(d("2027-07-08", "2027-07-20"), others)).toBe("2 others are off, Jul 14 to Jul 20");
    expect(weeksToShow(d("2027-07-05", "2027-07-30"), others)).toEqual(["2027-07-12", "2027-07-19"]);
  });

  it("names who answers and who can read the note", () => {
    const names = (id: string, x: Deciders) => answerers(id, x).map((p) => p.id);
    expect(names("r", deciders())).toEqual(["a"]);
    expect(names("a", deciders())).toEqual(["m"]);
    expect(names("m", deciders())).toEqual(["a"]);
    expect(names("r", deciders({ approverOff: true }))).toEqual(["m", "a"]);
    expect(names("m", deciders({ approverOff: true }))).toEqual(["a"]);
    const noAvery = deciders({ approver: person("a", "Avery Lane", false) });
    expect(names("r", noAvery)).toEqual(["m"]);
    expect(names("m", noAvery)).toEqual([]);
    expect(names("r", deciders({ approver: person("a", "Avery Lane", false), backup: person("m", "Marlow Finch", false) }))).toEqual([]);
    expect(names("r", deciders({ approverOff: true, backup: person("m", "Marlow Finch", false) }))).toEqual(["a"]);
    expect(waitingWords("r", deciders())).toBe("Waiting for Avery");
    expect(waitingWords("r", deciders({ approverOff: true }))).toBe("Waiting for Marlow while Avery is off");
    expect(waitingWords("m", deciders({ approverOff: true }))).toBe("Waiting for Avery");
    expect(readersWords("r", deciders())).toBe("Only Avery sees it, or Marlow while Avery is off.");
    expect(readersWords("a", deciders())).toBe("Only Marlow sees it.");
    expect(readersWords("m", deciders())).toBe("Only Avery sees it.");
    expect(readersWords("r", noAvery)).toBe("Only Marlow sees it.");
  });
});
