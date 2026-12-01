// Event-level integration tests for the auto-continue pipeline (issue #3).
//
// The matcher tests in patterns.test.ts prove isRetryableError in
// isolation. These tests prove the plugin's actual event pipeline —
// the path a real opencode "Streaming response failed" interruption
// takes — end to end:
//
//   session.error / message.updated (retryable error)
//     -> pendingContinue is set for the session
//     -> session.idle
//     -> client.session.promptAsync sends "continue" to that session
//
// and that excluded or non-retryable errors never send a continue.
//
// The plugin is driven through its real hooks with a mock client and
// a temp project directory whose config sets delayMs/throttleMs to
// ~0 and offlineMode on, so the tests are fast and make no network
// calls.
//
// Run with: bun test
import { describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin from "../src/index";

interface PromptCall {
  path: { id: string };
  body: { parts: { type: string; text: string }[] };
}

/** Instantiate the real plugin with a recording mock client. */
async function setup() {
  const calls: PromptCall[] = [];
  const client = {
    session: {
      prompt: async () => ({}),
      promptAsync: async (args: PromptCall) => {
        calls.push(args);
        return {};
      },
    },
  };
  const directory = await mkdtemp(join(tmpdir(), "oac-events-"));
  await mkdir(join(directory, ".opencode"), { recursive: true });
  await writeFile(
    join(directory, ".opencode", "opencode-auto-continue.jsonc"),
    JSON.stringify({ delayMs: 5, throttleMs: 0, offlineMode: true }),
    "utf-8",
  );
  const hooks: any = await (plugin as any)({ client, directory });
  return { calls, hooks };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Drive one event through the plugin's real event hook. */
async function fire(hooks: any, event: unknown) {
  await hooks.event({ event });
}

function sessionError(sessionID: string, error: unknown) {
  return { type: "session.error", properties: { sessionID, error } };
}

function sessionIdle(sessionID: string) {
  return { type: "session.idle", properties: { sessionID } };
}

describe("auto-continue event pipeline (criterion 2 — end to end)", () => {
  test('"Streaming response failed" session.error sends "continue" on idle', async () => {
    const { calls, hooks } = await setup();
    await fire(
      hooks,
      sessionError("ses-stream", {
        name: "UnknownError",
        data: { message: "Streaming response failed" },
      }),
    );
    await fire(hooks, sessionIdle("ses-stream"));
    await sleep(60);
    expect(calls).toHaveLength(1);
    expect(calls[0].path.id).toBe("ses-stream");
    expect(calls[0].body.parts).toEqual([{ type: "text", text: "continue" }]);
  });

  test("retryable error on an assistant message.updated also continues", async () => {
    const { calls, hooks } = await setup();
    await fire(hooks, {
      type: "message.updated",
      properties: {
        info: {
          sessionID: "ses-msg",
          role: "assistant",
          error: { name: "Error", data: { message: "ECONNRESET" } },
        },
      },
    });
    await fire(hooks, sessionIdle("ses-msg"));
    await sleep(60);
    expect(calls).toHaveLength(1);
    expect(calls[0].path.id).toBe("ses-msg");
  });

  test("a second session's idle does not consume another session's pending continue", async () => {
    const { calls, hooks } = await setup();
    await fire(
      hooks,
      sessionError("ses-a", {
        name: "UnknownError",
        data: { message: "Streaming response failed" },
      }),
    );
    await fire(hooks, sessionIdle("ses-b"));
    await sleep(60);
    expect(calls).toHaveLength(0);
    await fire(hooks, sessionIdle("ses-a"));
    await sleep(60);
    expect(calls).toHaveLength(1);
    expect(calls[0].path.id).toBe("ses-a");
  });
});

describe("event pipeline never continues on excluded/unrelated errors (criterion 3)", () => {
  test("user abort (MessageAbortedError) wins over a retryable message", async () => {
    const { calls, hooks } = await setup();
    await fire(
      hooks,
      sessionError("ses-abort", {
        name: "MessageAbortedError",
        data: { message: "Streaming response failed" },
      }),
    );
    await fire(hooks, sessionIdle("ses-abort"));
    await sleep(60);
    expect(calls).toHaveLength(0);
  });

  test("unrelated error sends no continue", async () => {
    const { calls, hooks } = await setup();
    await fire(
      hooks,
      sessionError("ses-other", {
        name: "Error",
        data: { message: "some other failure" },
      }),
    );
    await fire(hooks, sessionIdle("ses-other"));
    await sleep(60);
    expect(calls).toHaveLength(0);
  });

  test("idle with no pending error sends no continue", async () => {
    const { calls, hooks } = await setup();
    await fire(hooks, sessionIdle("ses-clean"));
    await sleep(60);
    expect(calls).toHaveLength(0);
  });
});
