import { describe, expect, test } from "bun:test";
import { forAnotherNumber, headerImageOf, headerMediaOf, NO_HEADER } from "../src/lib/header-media";

const file = { id: "900", fileName: "menu.pdf", previewUrl: "blob:1" };
const link = "https://cdn.test/a.png";

describe("the media header of a send", () => {
  test("a file goes by its id, and a document with the name the customer sees", () => {
    expect(headerMediaOf("image", { link: "", file })).toEqual({ format: "image", id: "900" });
    expect(headerMediaOf("document", { link: "", file })).toEqual({ format: "document", id: "900", filename: "menu.pdf" });
  });

  test("a link goes trimmed; nothing usable, or an upload in flight, is nothing", () => {
    expect(headerMediaOf("image", { link: `  ${link} `, file: null })).toEqual({ format: "image", link });
    for (const bad of ["", "http://cdn.test/a.png", "cdn.test/a.png"]) {
      expect(headerMediaOf("video", { link: bad, file: null })).toBeNull();
    }
    expect(headerMediaOf("image", { link, file, uploading: "u1" })).toBeNull();
    expect(headerMediaOf(null, { link, file })).toBeNull();
  });

  test("the preview draws an image only", () => {
    expect(headerImageOf("image", { link: "", file })).toBe("blob:1");
    expect(headerImageOf("image", { link, file: null })).toBe(link);
    expect(headerImageOf("document", { link: "", file })).toBeNull();
  });

  test("a document's name loses what the gateway refuses, and goes without one when nothing is left", () => {
    const named = (fileName: string) => headerMediaOf("document", { link: "", file: { ...file, fileName } });
    expect(named("menu\n2026\t.pdf ")).toEqual({ format: "document", id: "900", filename: "menu 2026 .pdf" });
    expect(named("\n")).toEqual({ format: "document", id: "900" });
    expect(named(`${"x".repeat(300)}.pdf`)).toMatchObject({ filename: `${"x".repeat(236)}.pdf` });
  });

  test("another number keeps a link, and asks for the file again without falling back to an older link", () => {
    expect(forAnotherNumber({ link, file: null }, "again")).toEqual({ link, file: null });
    expect(forAnotherNumber({ link: "", file }, "again")).toEqual({ link: "", file: null, error: "again" });
    expect(forAnotherNumber({ link, file: null, uploading: "u1" }, "again")).toEqual({ link: "", file: null, error: "again" });
    expect(forAnotherNumber({ ...NO_HEADER, uploading: "u1" }, "again")).toEqual({ link: "", file: null, error: "again" });
  });
});
