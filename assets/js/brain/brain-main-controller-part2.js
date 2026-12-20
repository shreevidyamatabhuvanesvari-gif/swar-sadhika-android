/* Swar-Sadhika — top-level Main Brain controller Part 2.
 * Owns one shared local Core, Integration, Memory Engine and local GGUF runtime.
 * The Main Brain is the application root controller; Nano Brain is a child page
 * and must reuse this controller instead of creating a competing Core instance.
 */

import { createBrainIntegrationPart2 } from "./brain-integration-foundation-part2.js";
import { createBrainCorePart2 } from "./brain-core-part2.js";
import { createBrainMemoryEnginePart2 } from "./brain-memory-engine-part2.js";
import { createBrainLocalModelRuntimePart2 } from "./brain-local-model-runtime-part2.js";

export const MAIN_BRAIN_CONTROLLER_VERSION_PART2 = "1.0.0";
const ROUTES = Object.freeze([
  "index", "jump-text", "nano-server", "avatar", "video",
  "nano-brain", "main-brain", "diagnostics"
]);

function validateRoute(route) {
  if (typeof route !== "string" || !ROUTES.includes(route)) {
    throw new Error("मुख्य दिमाग के App-Control में यह route उपलब्ध नहीं है।");
  }
  return route;
}

export function createMainBrainControllerPart2(options = {}) {
  if (!options.app || typeof options.app.navigate !== "function") {
    throw new TypeError("Main Brain Controller को वास्तविक Main App Controller चाहिए।");
  }
  const host = options.host || globalThis;
  const integration = createBrainIntegrationPart2({
    app: options.app,
    host,
    allowVolatileFallback: false
  });
  const core = createBrainCorePart2({ integration, host });
  const memory = createBrainMemoryEnginePart2({ core, host });
  const runtime = createBrainLocalModelRuntimePart2({
    navigatorRef: options.navigatorRef || host.navigator,
    baseUrl: options.baseUrl || import.meta.url,
    onStateChange: status => {
      try { options.app.emit("brain:model-state", status); } catch (_) {}
    }
  });

  let state = "new";
  let initializePromise = null;
  let disposePromise = null;
  let lastError = null;
  let modulesRegistered = false;

  function registerAppSkills() {
    if (modulesRegistered) return;
    core.registerModule({
      id: "app.navigate",
      title: "Navigate within Swar-Sadhika",
      version: "1.0.0",
      risk: "low",
      capabilities: [],
      execute: async ({ input }) => {
        const route = validateRoute(input.route);
        await integration.app.navigate(route);
        return { route, status: "navigation-requested" };
      }
    });
    core.registerModule({
      id: "app.status",
      title: "Read Swar-Sadhika App Status",
      version: "1.0.0",
      risk: "low",
      capabilities: [],
      execute: async () => {
        const foundation = await integration.diagnostics();
        return {
          appVersion: integration.app.version,
          foundation: foundation.state,
          storageBackend: foundation.storage && foundation.storage.backend || "unknown",
          brainModules: core.listModules().map(item => ({ id: item.id, title: item.title })),
          model: runtime.getStatus()
        };
      }
    });
    modulesRegistered = true;
  }

  async function initialize() {
    if (state === "disposed" || state === "disposing") {
      throw new Error("Main Brain Controller बंद हो चुका है।");
    }
    if (state === "ready") return getStatus();
    if (initializePromise) return initializePromise;
    state = "initializing";
    initializePromise = (async () => {
      try {
        await core.initialize();
        registerAppSkills();
        await memory.initialize();
        state = "ready";
        lastError = null;
        try { options.app.emit("brain:main-ready", getStatus()); } catch (_) {}
        return getStatus();
      } catch (error) {
        state = "failed";
        lastError = String(error && error.message || error);
        initializePromise = null;
        throw error;
      }
    })();
    return initializePromise;
  }

  function getToolDefinitions() {
    return Object.freeze([
      Object.freeze({
        type: "function",
        function: Object.freeze({
          name: "navigate_app",
          description: "Navigate to an existing Swar-Sadhika page. Use only when the user asks to open or go to a page.",
          parameters: Object.freeze({
            type: "object",
            properties: Object.freeze({
              route: Object.freeze({
                type: "string",
                enum: ROUTES,
                description: "Exact application route identifier."
              })
            }),
            required: Object.freeze(["route"]),
            additionalProperties: false
          })
        })
      }),
      Object.freeze({
        type: "function",
        function: Object.freeze({
          name: "get_app_status",
          description: "Read real local App, Brain, Storage and Model status. Does not change data.",
          parameters: Object.freeze({
            type: "object",
            properties: Object.freeze({}),
            additionalProperties: false
          })
        })
      })
    ]);
  }

  async function executeToolCall(call) {
    if (state !== "ready") throw new Error("Main Brain अभी Ready नहीं है।");
    if (!call || !call.function || typeof call.function.name !== "string") {
      throw new TypeError("Model tool-call format अमान्य है।");
    }
    let args;
    try { args = JSON.parse(call.function.arguments || "{}"); }
    catch (_) { throw new Error("Model tool-call arguments वैध JSON नहीं हैं।"); }
    if (!args || typeof args !== "object" || Array.isArray(args)) {
      throw new Error("Tool arguments साधारण JSON object होने चाहिए।");
    }
    if (call.function.name === "navigate_app") {
      const result = await core.runTask("app.navigate", { route: validateRoute(args.route) });
      return result.output;
    }
    if (call.function.name === "get_app_status") {
      if (Object.keys(args).length) throw new Error("get_app_status में arguments स्वीकार्य नहीं हैं।");
      const result = await core.runTask("app.status", {});
      return result.output;
    }
    throw new Error("यह Tool मुख्य दिमाग की allowlist में उपलब्ध नहीं है।");
  }

  async function grantMemoryPermissions(event, options = { read: true, write: true }) {
    if (state !== "ready") throw new Error("पहले Main Brain Foundation initialize करें।");
    return memory.requestPermissions(event, options);
  }

  async function remember(input, event) {
    if (state !== "ready") throw new Error("पहले Main Brain Foundation initialize करें।");
    const approval = memory.issueWriteApproval(event);
    return memory.remember(input, approval);
  }

  function getStatus() {
    return Object.freeze({
      version: MAIN_BRAIN_CONTROLLER_VERSION_PART2,
      state,
      localOnly: true,
      core: core.getStatus(),
      memory: memory.diagnostics(),
      model: runtime.getStatus(),
      lastError
    });
  }

  async function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return false;
    state = "disposing";
    disposePromise = (async () => {
      try { await runtime.dispose(); } catch (_) {}
      try { await memory.dispose(); } catch (_) {}
      try { await core.dispose(); } catch (_) {}
      try { await integration.dispose(); } catch (_) {}
      state = "disposed";
      return true;
    })();
    return disposePromise;
  }

  return Object.freeze({
    initialize,
    getStatus,
    getToolDefinitions,
    executeToolCall,
    grantMemoryPermissions,
    remember,
    navigate: route => integration.app.navigate(validateRoute(route)),
    runtime,
    memory,
    core,
    integration,
    dispose
  });
}

export function getOrCreateMainBrainControllerPart2(options = {}) {
  const app = options.app;
  if (!app || !app.state || typeof app.state.get !== "function" ||
      typeof app.state.set !== "function") {
    throw new TypeError("Main App Shared State उपलब्ध नहीं है।");
  }
  const key = "brain.main-controller.part2";
  let controller = app.state.get(key);
  if (!controller) {
    controller = createMainBrainControllerPart2(options);
    app.state.set(key, controller);
  }
  return controller;
}

export function selfTest() {
  const checks = [
    ["controller-version-declared", MAIN_BRAIN_CONTROLLER_VERSION_PART2 === "1.0.0"],
    ["routes-include-main-and-nano-brain", ROUTES.includes("main-brain") && ROUTES.includes("nano-brain")],
    ["route-validation-rejects-unknown", (() => { try { validateRoute("external"); return false; } catch (_) { return true; } })()],
    ["route-validation-accepts-nano", validateRoute("nano-brain") === "nano-brain"],
    ["route-validation-accepts-main", validateRoute("main-brain") === "main-brain"]
  ];
  return Object.freeze({
    status: checks.every(item => item[1]) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item[1]).length,
    failed: checks.filter(item => !item[1]).length,
    checks: Object.freeze(checks.map(([id, passed]) => Object.freeze({ id, passed })))
  });
}
