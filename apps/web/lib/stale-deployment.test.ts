import { describe, expect, it } from "vitest";
import { isStaleDeploymentError } from "./stale-deployment";

describe("stale deployment errors", () => {
  it("recognises a missing Server Action and replaced chunks", () => {
    expect(isStaleDeploymentError({ name: "UnrecognizedActionError", message: "x" })).toBe(true);
    expect(isStaleDeploymentError({ message: 'Server Action "7f3a" was not found on the server.' })).toBe(true);
    expect(isStaleDeploymentError({ message: "Failed to find Server Action \"abc\"" })).toBe(true);
    expect(isStaleDeploymentError({ name: "ChunkLoadError", message: "Loading chunk 123 failed." })).toBe(true);
  });

  it("leaves ordinary errors alone", () => {
    expect(isStaleDeploymentError({ name: "Error", message: "Cannot read properties of undefined" })).toBe(false);
    expect(isStaleDeploymentError(null)).toBe(false);
  });
});
