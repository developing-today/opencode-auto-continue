// Regression tests for the auto-continue error matcher (issue #3).
//
// Acceptance criteria covered:
//  - Criterion 2: the plugin correctly auto-continues after a
//    "Streaming response failed" interruption (the pattern added in PR #13).
//  - Criterion 3: existing auto-continue behavior for previously handled
//    interruption patterns still works (no regression) — every default
//    error pattern is exercised, plus exclude-pattern precedence and
//    case-insensitivity, which the matcher has always promised.
//
// Run with: bun test
import { describe, expect, test } from "bun:test";
import {
  DEFAULTS,
  DEFAULT_ERROR_PATTERNS,
  DEFAULT_EXCLUDE_PATTERNS,
  isRetryableError,
} from "../src/index";

const cfg = DEFAULTS;

/** Build an opencode-shaped error object: { name, data: { message } }. */
function err(name: string, message: string) {
  return { name, data: { message } };
}

describe("default error patterns (criterion 3 — no regression)", () => {
  for (const pattern of DEFAULT_ERROR_PATTERNS) {
    test(`matches default pattern: ${pattern}`, () => {
      expect(
        isRetryableError(err("Error", `prefix ${pattern} suffix`), cfg),
      ).toBe(true);
    });
  }

  test("matching is case-insensitive", () => {
    expect(
      isRetryableError(err("Error", "STREAMING RESPONSE FAILED"), cfg),
    ).toBe(true);
    expect(isRetryableError(err("Error", "econnreset"), cfg)).toBe(true);
  });

  test("pattern can come from the error name", () => {
    expect(isRetryableError(err("ContextOverflowError", "boom"), cfg)).toBe(
      true,
    );
  });

  test("message on the error object itself (no data envelope) also matches", () => {
    expect(
      isRetryableError({ name: "Error", message: "SSE read timed out" }, cfg),
    ).toBe(true);
  });
});

describe('"Streaming response failed" (criterion 2, PR #13)', () => {
  test("is one of the shipped default patterns", () => {
    expect(DEFAULT_ERROR_PATTERNS).toContain("Streaming response failed");
  });

  test("auto-continues on the streaming failure shape", () => {
    expect(
      isRetryableError(err("UnknownError", "Streaming response failed"), cfg),
    ).toBe(true);
  });
});

describe("exclude patterns take precedence", () => {
  for (const pattern of DEFAULT_EXCLUDE_PATTERNS) {
    test(`never auto-continues on exclude pattern: ${pattern}`, () => {
      // Even when a retryable pattern is also present in the same error.
      expect(
        isRetryableError(err(pattern, "Streaming response failed"), cfg),
      ).toBe(false);
      expect(isRetryableError(err("Error", pattern), cfg)).toBe(false);
    });
  }

  test("user abort wins over a retryable message", () => {
    expect(
      isRetryableError(
        err("MessageAbortedError", "Streaming response failed"),
        cfg,
      ),
    ).toBe(false);
  });
});

describe("non-matching and malformed errors", () => {
  test("unrelated error is not retryable", () => {
    expect(isRetryableError(err("Error", "some other failure"), cfg)).toBe(
      false,
    );
  });

  test("null / non-object errors are not retryable", () => {
    expect(isRetryableError(null, cfg)).toBe(false);
    expect(isRetryableError(undefined, cfg)).toBe(false);
    expect(isRetryableError("Streaming response failed", cfg)).toBe(false);
  });

  test("error with no name or message is not retryable", () => {
    expect(isRetryableError({}, cfg)).toBe(false);
    expect(isRetryableError({ name: 42, data: {} }, cfg)).toBe(false);
  });
});
