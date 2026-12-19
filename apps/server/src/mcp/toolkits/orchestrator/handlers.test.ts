import { EnvironmentId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import type { Tool } from "effect/ai";

import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as PeerForwarding from "../../../peer/PeerForwarding.ts";
import * as PeerLinkRequests from "../../../peer/PeerLinkRequests.ts";
import * as PeerLinks from "../../../peer/PeerLinks.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { liveThreadShell } from "../../McpToolAccess.testkit.ts";
import * as OrchestratorMcpService from "../../OrchestratorMcpService.ts";
import * as ThreadMetadataMcpService from "../../ThreadMetadataMcpService.ts";
import * as OrchestratorHandlers from "./handlers.ts";
import { BACKGROUND_WAIT_NEXT, OrchestratorToolkit } from "./tools.ts";

const THREAD_ID = ThreadId.make("thread-1");
const RUNNING_TASK = "bw0lyhe3q";
const CLAUDE = ProviderInstanceId.make("claudeAgent");

const invocation: McpInvocationContext.McpInvocationScope = {
  environmentId: EnvironmentId.make("environment-1"),
  requestNamespace: "provider-session-1",
  thread: {
    threadId: THREAD_ID,
    providerSessionId: "provider-session-1",
    providerInstanceId: CLAUDE,
  },
  client: undefined,
  capabilities: new Set(["orchestration"]),
  issuedAt: 1,
};

const backgroundWait = Effect.fn("backgroundWait")(function* (
  params: Tool.Parameters<typeof OrchestratorToolkit.tools.t3_background_wait>,
) {
  const layerDependencies = Layer.mergeAll(
    Layer.mock(ThreadManagement.ThreadManagementService)({
      getThreadShell: (threadId) =>
        Effect.succeed({ ...liveThreadShell(threadId), providerInstanceId: CLAUDE }),
      awaitBackgroundTasks: ({ taskIds }) =>
        Effect.succeed({
          matched: taskIds.filter((taskId) => taskId === RUNNING_TASK),
          unmatched: taskIds.filter((taskId) => taskId !== RUNNING_TASK),
        }),
    }),
    Layer.mock(OrchestratorMcpService.OrchestratorMcpService)({}),
    Layer.mock(ThreadMetadataMcpService.ThreadMetadataMcpService)({}),
    Layer.mock(PeerForwarding.PeerForwarding)({}),
    Layer.mock(PeerLinkRequests.PeerLinkRequests)({}),
    Layer.mock(PeerLinks.PeerLinks)({}),
  );
  const toolkit = yield* OrchestratorToolkit.pipe(
    Effect.provide(
      McpToolAccess.HandlersLayer.layer(OrchestratorHandlers.layer).pipe(
        Layer.provide(layerDependencies),
      ),
    ),
  );
  return yield* toolkit.handle("t3_background_wait", params).pipe(
    Stream.unwrap,
    Stream.runCollect,
    Effect.map((chunk) => chunk.at(-1)!.result),
    Effect.provideService(McpInvocationContext.McpInvocationContext, invocation),
    Effect.provide(layerDependencies),
  );
});

describe("t3_background_wait", () => {
  it.effect("tells the agent to end its turn while a marked task still runs", () =>
    Effect.gen(function* () {
      expect(yield* backgroundWait({ taskIds: [RUNNING_TASK, "finished"] })).toEqual({
        matched: [RUNNING_TASK],
        unmatched: ["finished"],
        next: BACKGROUND_WAIT_NEXT,
      });
      expect(yield* backgroundWait({ taskIds: [RUNNING_TASK], waiting: false })).toEqual({
        matched: [RUNNING_TASK],
        unmatched: [],
      });
      expect(yield* backgroundWait({ taskIds: ["finished"] })).toEqual({
        matched: [],
        unmatched: ["finished"],
      });
    }),
  );
});
