import { describe, expect, it } from "vitest";
import { attachmentName, isShowableImage } from "./attachment-gallery";

describe("marketplace attachments", () => {
  it("shows the name the person gave the file", () => {
    expect(attachmentName("0b6f3c1e-1111-4222-8333-944455556666/3f2a9c1e-aaaa-4bbb-8ccc-dddddddddddd-seal_kit.jpg")).toBe("seal_kit.jpg");
    expect(attachmentName("org/plain.pdf")).toBe("plain.pdf");
  });

  it("shows photos inline, but not HEIC or PDFs", () => {
    expect(isShowableImage("leak.JPG")).toBe(true);
    expect(isShowableImage("leak.webp")).toBe(true);
    expect(isShowableImage("leak.heic")).toBe(false);
    expect(isShowableImage("quote.pdf")).toBe(false);
  });
});
