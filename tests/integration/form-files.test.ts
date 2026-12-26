import { describe, expect, it } from "vitest";
import { dropEmptyFiles, unreadableFileFields } from "@/data/hiring/form-files";

/** A file this device can't read, as Safari sees an iCloud Drive placeholder. */
class PlaceholderFile extends File {
  override arrayBuffer(): Promise<ArrayBuffer> {
    return Promise.reject(new DOMException("The requested file could not be read", "NotReadableError"));
  }
}

describe("dropEmptyFiles", () => {
  it("removes every zero-byte file entry, named or not, and keeps text and real files", () => {
    const data = new FormData();
    data.append("name", "Rowan Sample");
    data.append("resume", new File(["%PDF-1.4"], "resume.pdf", { type: "application/pdf" }));
    data.append("coverLetter", new File([], ""));
    data.append("a_disc_file", new File([], "empty.pdf"));
    dropEmptyFiles(data);
    expect([...data.keys()]).toEqual(["name", "resume"]);
    expect([...data.values()].filter((v) => typeof v !== "string" && v.size === 0)).toHaveLength(0);
  });

  it("keeps the other values of a repeated key", () => {
    const data = new FormData();
    data.append("a_x", "one");
    data.append("a_x", new File([], ""));
    data.append("a_x", "two");
    dropEmptyFiles(data);
    expect(data.getAll("a_x")).toEqual(["one", "two"]);
  });
});

describe("unreadableFileFields", () => {
  it("lists only the fields whose file can't be read", async () => {
    const data = new FormData();
    data.append("name", "Rowan Sample");
    data.append("resume", new PlaceholderFile(["x"], "resume.pdf", { type: "application/pdf" }));
    data.append("a_enneagram_file", new File(["%PDF-1.4"], "result.pdf", { type: "application/pdf" }));
    expect(await unreadableFileFields(data)).toEqual(["resume"]);
  });

  it("is empty when every file reads", async () => {
    const data = new FormData();
    data.append("resume", new File(["%PDF-1.4"], "resume.pdf"));
    expect(await unreadableFileFields(data)).toEqual([]);
  });
});
