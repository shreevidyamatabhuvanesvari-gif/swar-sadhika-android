/* Swar-Sadhika Nano Brain — Foundation Regression Suite Part 2.
 * Aggregates the real self-tests exported by Security, Storage, Integration,
 * Central Core, Memory, Knowledge, Learning, Task Planner and Brain Page modules.
 * It also verifies real Reasoning Engine registration and execution through Core.
 *
 * This file does not replace those tests, mock their results, or claim
 * Android-device / Strict-Offline certification. A suite fails if its
 * real selfTest throws, reports a failed assertion, or returns an invalid
 * result contract. Environment-dependent skipped checks remain visible.
 */

import { selfTest as runSecuritySelfTest } from "./brain-security-part2.js";
import { selfTest as runStorageSelfTest } from "./brain-storage-part2.js";
import { createBrainIntegrationPart2, selfTest as runIntegrationSelfTest } from "./brain-integration-foundation-part2.js";
import { createBrainCorePart2, selfTest as runBrainCoreSelfTest } from "./brain-core-part2.js";
import { selfTest as runBrainMemorySelfTest } from "./brain-memory-engine-part2.js";
import { selfTest as runBrainKnowledgeSelfTest } from "./brain-knowledge-engine-part2.js";
import { selfTest as runBrainLearningSelfTest } from "./brain-learning-engine-part2.js";
import { selfTest as runBrainTaskPlannerSelfTest } from "./brain-task-planner-part2.js";
import { createBrainReasoningEnginePart2, selfTest as runBrainReasoningSelfTest } from "./brain-reasoning-engine-part2.js";
import { selfTest as runMediaLearningAdapterSelfTest } from "./brain-media-learning-adapter-part2.js";
import { selfTest as runSpeechSingingAdapterSelfTest } from "./brain-speech-singing-adapter-part2.js";
import { selfTest as runNanoBrainPageSelfTest } from "../pages/page-nano-brain-part2.js";
import { selfTest as runMainBrainPageSelfTest } from "../pages/page-main-brain-part2.js";

export const BRAIN_FOUNDATION_SELFTEST_VERSION_PART2 = "1.8.0";

const SUITES = Object.freeze([
  Object.freeze({
    id: "security",
    name: "Security Foundation",
    run: runSecuritySelfTest
  }),
  Object.freeze({
    id: "storage",
    name: "Storage Foundation",
    run: runStorageSelfTest
  }),
  Object.freeze({
    id: "integration",
    name: "Integration Foundation",
    run: runIntegrationSelfTest
  }),
  Object.freeze({
    id: "brain-core",
    name: "Central Brain Core",
    run: runBrainCoreSelfTest
  }),
  Object.freeze({
    id: "brain-memory",
    name: "Central Brain Memory Engine",
    run: runBrainMemorySelfTest
  }),
  Object.freeze({
    id: "brain-knowledge",
    name: "Central Brain Knowledge Engine",
    run: runBrainKnowledgeSelfTest
  }),
  Object.freeze({
    id: "brain-learning",
    name: "Central Brain Controlled Learning Engine",
    run: runBrainLearningSelfTest
  }),
  Object.freeze({
    id: "brain-task-planner",
    name: "Central Brain Deterministic Task Planner",
    run: runBrainTaskPlannerSelfTest
  }),
  Object.freeze({
    id: "brain-reasoning",
    name: "Central Brain Contextual Symbolic Reasoning Engine",
    run: runBrainReasoningSelfTest
  }),
  Object.freeze({
    id: "media-learning-adapter",
    name: "Local Media Learning Adapter",
    run: runMediaLearningAdapterSelfTest
  }),
  Object.freeze({
    id: "speech-singing-adapter",
    name: "Local Speech and Singing Adapter",
    run: runSpeechSingingAdapterSelfTest
  }),
  Object.freeze({
    id: "reasoning-core-integration",
    name: "Real Reasoning Engine Registration and Core Dispatch",
    run: runReasoningCoreIntegrationSelfTest
  }),
  Object.freeze({
    id: "nano-brain-page",
    name: "Nano Brain Page",
    run: runNanoBrainPageSelfTest
  }),
  Object.freeze({
    id: "main-brain-page",
    name: "Main Brain Page — contextual Reasoning and deterministic symbolic integration",
    run: runMainBrainPageSelfTest
  })
]);

async function runReasoningCoreIntegrationSelfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push(Object.freeze({
    id,
    passed: Boolean(passed),
    ...(message ? { message } : {})
  }));

  const listeners = new Map();
  const emitted = [];
  const records = new Map();
  const metadata = new Map();
  const events = [];
  const app = Object.freeze({
    version: "foundation-reasoning-integration-test",
    emit(name, detail) {
      emitted.push({ name, detail });
      for (const callback of listeners.get(name) || []) {
        callback(detail, { type: name });
      }
    },
    on(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
      return () => listeners.get(name).delete(callback);
    },
    async navigate(route) {
      return { route, status: "test-only" };
    }
  });

  let integration = null;
  let core = null;
  let reasoning = null;

  const storageFactory = async () => ({
    async diagnostics() {
      return {
        backend: "memory",
        persistent: false,
        durability: "volatile",
        volatileFallback: true,
        databaseVersion: null
      };
    },
    async getRecord(id) { return records.get(id) || null; },
    async putRecord(record) { records.set(record.id, record); return true; },
    async deleteRecord(id) { return records.delete(id); },
    async listRecords() { return [...records.values()]; },
    async getMetadata(key) { return metadata.has(key) ? metadata.get(key) : null; },
    async putMetadata(key, value) { metadata.set(key, value); return true; },
    async appendEvent(event) { events.push(event); return true; },
    async listEvents() { return events.slice(); },
    async requestPersistentStorage() { return { supported: false, granted: false }; },
    async exportBackup() { return { format: "foundation-test", records: [...records.values()] }; },
    async importBackup() { return { records: 0 }; },
    async restoreBackup() { return { records: 0 }; },
    async dispose() { return true; }
  });

  try {
    integration = createBrainIntegrationPart2({
      app,
      host: globalThis,
      storageFactory
    });
    core = createBrainCorePart2({ integration, host: globalThis });
    await core.initialize();

    const before = await core.diagnostics();
    check(
      "real-core-reports-reasoning-not-installed-before-registration",
      before.reasoningEngine === "not-installed" &&
      before.reasoningEngineRegistered === false &&
      before.moduleCount === 0
    );

    reasoning = createBrainReasoningEnginePart2({ core, host: globalThis });
    const initialized = reasoning.initialize();
    const after = await core.diagnostics();
    const module = core.listModules().find(item =>
      item.id === "brain.reasoning.analyze"
    );

    check(
      "real-reasoning-engine-registers-with-real-core",
      initialized.state === "ready" &&
      reasoning.getStatus().registeredWithCore === true &&
      Boolean(module)
    );
    check(
      "real-core-diagnostics-report-reasoning-version-and-active-state",
      after.reasoningEngine === "ready" &&
      after.reasoningEngineRegistered === true &&
      after.reasoningEngineEnabled === true &&
      after.reasoningEngineModuleId === "brain.reasoning.analyze" &&
      after.reasoningEngineVersion === reasoning.version
    );

    const task = await reasoning.run("नमस्कार", {
      id: "foundation-real-reasoning-core-task"
    });
    const afterTask = await core.diagnostics();
    check(
      "real-reasoning-answer-executes-through-core-task-dispatch",
      task && task.schema === "swar-sadhika.brain-reasoning-result" &&
      task.status === "completed" &&
      task.decision && task.decision.kind === "respond" &&
      afterTask.activeTaskCount === 0 &&
      emitted.some(item => item.name === "brain:task-completed" &&
        item.detail && item.detail.moduleId === "brain.reasoning.analyze")
    );

    await reasoning.dispose();
    reasoning = null;
    const afterDispose = await core.diagnostics();
    check(
      "real-reasoning-dispose-unregisters-module-from-core-diagnostics",
      afterDispose.reasoningEngine === "not-installed" &&
      afterDispose.reasoningEngineRegistered === false &&
      afterDispose.reasoningEngineModuleId === null &&
      !core.listModules().some(item => item.id === "brain.reasoning.analyze")
    );
  } catch (error) {
    check(
      "reasoning-core-integration-selftest-unexpected-error",
      false,
      error && error.message ? error.message : String(error)
    );
  } finally {
    if (reasoning) {
      try { await reasoning.dispose(); } catch (_) {}
    }
    if (core) {
      try { await core.dispose(); } catch (_) {}
    }
    if (integration) {
      try { await integration.dispose(); } catch (_) {}
    }
  }

  const passed = checks.filter(item => item.passed).length;
  return Object.freeze({
    module: "brain-reasoning-core-integration-part2",
    version: "1.0.0",
    status: passed === checks.length ? "PASSED" : "FAILED",
    total: checks.length,
    passed,
    failed: checks.length - passed,
    checks: Object.freeze(checks)
  });
}

function normalizeFailure(name, error) {
  const message = error && error.message ? error.message : String(error);
  return Object.freeze({
    id: name + "-selftest-threw",
    passed: false,
    message
  });
}

function validateSuiteResult(result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    return { valid: false, reason: "Self-Test ने object result नहीं दिया।" };
  }

  if (result.status !== "PASSED" && result.status !== "FAILED") {
    return { valid: false, reason: "Self-Test status केवल PASSED या FAILED होना चाहिए।" };
  }

  if (!Number.isInteger(result.total) || result.total < 0 ||
      !Number.isInteger(result.passed) || result.passed < 0 ||
      !Number.isInteger(result.failed) || result.failed < 0) {
    return { valid: false, reason: "Self-Test counters वैध non-negative integers नहीं हैं।" };
  }

  if (result.passed + result.failed !== result.total) {
    return { valid: false, reason: "Self-Test counters का योग total से मेल नहीं खाता।" };
  }

  if (!Array.isArray(result.checks) || result.checks.length !== result.total) {
    return { valid: false, reason: "Self-Test checks array और total में अंतर है।" };
  }

  const malformed = result.checks.some(check =>
    !check || typeof check !== "object" ||
    !(typeof check.id === "string" && check.id.trim() ||
      typeof check.name === "string" && check.name.trim()) ||
    typeof check.passed !== "boolean"
  );
  if (malformed) {
    return { valid: false, reason: "Self-Test में malformed assertion entry है।" };
  }

  const actualPassed = result.checks.filter(check => check.passed).length;
  const actualFailed = result.checks.length - actualPassed;
  if (actualPassed !== result.passed || actualFailed !== result.failed) {
    return { valid: false, reason: "Self-Test counters वास्तविक assertion results से मेल नहीं खाते।" };
  }

  if ((result.status === "PASSED") !== (actualFailed === 0)) {
    return { valid: false, reason: "Self-Test status वास्तविक failed assertions से मेल नहीं खाता।" };
  }

  return { valid: true };
}

async function runSuite(suite) {
  let result;
  try {
    result = await Promise.resolve().then(() => suite.run());
  } catch (error) {
    const failure = normalizeFailure(suite.id, error);
    return Object.freeze({
      id: suite.id,
      name: suite.name,
      status: "FAILED",
      total: 1,
      passed: 0,
      failed: 1,
      skipped: Object.freeze([]),
      checks: Object.freeze([failure]),
      error: failure.message
    });
  }

  const validation = validateSuiteResult(result);
  if (!validation.valid) {
    const failure = Object.freeze({
      id: suite.id + "-invalid-result-contract",
      passed: false,
      message: validation.reason
    });
    return Object.freeze({
      id: suite.id,
      name: suite.name,
      status: "FAILED",
      total: 1,
      passed: 0,
      failed: 1,
      skipped: Object.freeze([]),
      checks: Object.freeze([failure]),
      error: validation.reason
    });
  }

  const skipped = Array.isArray(result.skipped)
    ? result.skipped.map(item => String(item))
    : [];

  return Object.freeze({
    id: suite.id,
    name: suite.name,
    status: result.status,
    module: typeof result.module === "string" ? result.module : suite.id,
    version: typeof result.version === "string" ? result.version : null,
    total: result.total,
    passed: result.passed,
    failed: result.failed,
    skipped: Object.freeze(skipped),
    checks: Object.freeze(result.checks.map(check => Object.freeze({
      id: typeof check.id === "string" ? check.id : check.name,
      passed: check.passed,
      ...(typeof check.message === "string" ? { message: check.message } : {})
    })))
  });
}

function detectRuntime() {
  const host = typeof globalThis === "object" ? globalThis : {};
  const navigatorRef = host.navigator || null;
  const userAgent = navigatorRef && typeof navigatorRef.userAgent === "string"
    ? navigatorRef.userAgent
    : "";

  return Object.freeze({
    browserRuntime: Boolean(host.window && host.document),
    indexedDBAvailable: Boolean(host.indexedDB && typeof host.indexedDB.open === "function"),
    cryptoSubtleAvailable: Boolean(host.crypto && host.crypto.subtle),
    userAgentAvailable: Boolean(userAgent),
    androidUserAgentHint: /Android/i.test(userAgent),
    androidChromeCertified: false,
    strictOfflineCertified: false
  });
}

export async function selfTest() {
  const suites = [];

  // Sequential execution avoids concurrent access to the same browser APIs
  // and makes failure order deterministic.
  for (const suite of SUITES) {
    suites.push(await runSuite(suite));
  }

  const total = suites.reduce((sum, suite) => sum + suite.total, 0);
  const passed = suites.reduce((sum, suite) => sum + suite.passed, 0);
  const failed = suites.reduce((sum, suite) => sum + suite.failed, 0);
  const skipped = suites.flatMap(suite =>
    suite.skipped.map(item => suite.name + ": " + item)
  );

  const runtime = detectRuntime();
  const status = failed === 0 ? "PASSED" : "FAILED";

  return Object.freeze({
    module: "brain-foundation-selftest-part2",
    version: BRAIN_FOUNDATION_SELFTEST_VERSION_PART2,
    status,
    total,
    passed,
    failed,
    suiteCount: suites.length,
    passedSuites: suites.filter(suite => suite.status === "PASSED").length,
    failedSuites: suites.filter(suite => suite.status === "FAILED").length,
    skipped,
    coverage: Object.freeze({
      result: skipped.length ? "PARTIAL_ENVIRONMENT_COVERAGE" : "ALL_AVAILABLE_CHECKS_EXECUTED",
      note: skipped.length
        ? "कुछ environment-dependent checks उपलब्ध API के अभाव में skip हुए हैं; उन्हें PASS नहीं गिना गया।"
        : "सभी उपलब्ध self-test assertions चलाए गए।",
      runtime
    }),
    certification: Object.freeze({
      androidChrome: "NOT_CERTIFIED",
      coldStartOnAndroid: "NOT_CERTIFIED",
      strictOffline: "NOT_CERTIFIED",
      symbolicReasoning: "NOT_INSTALLED",
      neuralModelRuntime: "NOT_INSTALLED",
      voiceTraining: "NOT_INSTALLED",
      singingGeneration: "NOT_INSTALLED"
    }),
    suites: Object.freeze(suites)
  });
}

export async function assertBrainFoundationSelfTestPart2() {
  const result = await selfTest();
  if (result.status !== "PASSED" || result.failed !== 0) {
    const summary = result.suites
      .filter(suite => suite.status !== "PASSED")
      .map(suite => suite.name + ": " + suite.failed + "/" + suite.total + " failed")
      .join("; ");
    const error = new Error("Nano Brain Foundation Regression failed. " + summary);
    error.name = "BrainFoundationSelfTestErrorPart2";
    error.result = result;
    throw error;
  }
  return result;
}
