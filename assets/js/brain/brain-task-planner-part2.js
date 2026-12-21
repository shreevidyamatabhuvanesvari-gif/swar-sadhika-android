/* Swar-Sadhika Nano Brain — Deterministic Task Planner Part 2.
 *
 * Builds and validates bounded dependency plans for the Central Brain Core.
 * It never executes subtasks, grants capabilities, invokes selected modules,
 * or treats Neural output as authority. Execution remains owned by the Core.
 *
 * Input is a structured task proposal from Reasoning / an approved caller.
 * This module does not pretend to decompose arbitrary natural language.
 */

import {
  assertSafeBrainIdPart2,
  cloneSafeJsonPart2
} from "./brain-security-part2.js";

export const BRAIN_TASK_PLANNER_VERSION_PART2 = "1.0.0";
export const BRAIN_TASK_PLANNER_ID_PART2 = "brain.task-planner";
export const BRAIN_TASK_PLANNER_MODE_PART2 = "deterministic-dependency-dag";

const PLAN_SCHEMA = "swar-sadhika.task-plan";
const PLAN_MODULE_ID = BRAIN_TASK_PLANNER_ID_PART2;
const MAX_TASKS = 80;
const MAX_DEPENDENCIES_PER_TASK = 20;
const MAX_CAPABILITIES_PER_TASK = 12;
const MAX_VERIFICATION_ITEMS = 12;
const MAX_REQUEST_CHARS = 8000;
const MAX_INTENT_CHARS = 160;
const MAX_TASK_TITLE_CHARS = 180;
const MAX_TASK_DESCRIPTION_CHARS = 2000;
const MAX_TASK_TIMEOUT_MS = 600000;
const MIN_TASK_TIMEOUT_MS = 1000;
const MAX_RETRY_ATTEMPTS = 3;
const MAX_RETRY_BACKOFF_MS = 30000;
const MAX_PARALLEL = 8;
const MAX_PLAN_TIMEOUT_MS = 3600000;
const KNOWN_CAPABILITIES = new Set([
  "memory.read",
  "memory.write",
  "knowledge.read",
  "knowledge.propose",
  "tts.speak",
  "audio.analyze",
  "microphone.read",
  "media.read",
  "filesystem.read",
  "filesystem.write",
  "model.inference",
  "avatar.control"
]);
const RISKS = new Set(["low", "medium", "high"]);
const RISK_RANK = Object.freeze({ low: 1, medium: 2, high: 3 });

export class BrainTaskPlannerErrorPart2 extends Error {
  constructor(message, code = "BRAIN_TASK_PLANNER_ERROR", details = null, retryable = false, cause = null) {
    super(message);
    this.name = "BrainTaskPlannerErrorPart2";
    this.code = code;
    this.retryable = Boolean(retryable);
    if (details !== null && details !== undefined) this.details = details;
    if (cause) this.cause = cause;
  }
}

function fail(message, code, details = null, retryable = false, cause = null) {
  throw new BrainTaskPlannerErrorPart2(message, code, details, retryable, cause);
}

function freezeSafe(value) {
  const safe = cloneSafeJsonPart2(value);
  const visit = item => {
    if (!item || typeof item !== "object" || Object.isFrozen(item)) return item;
    Object.keys(item).forEach(key => visit(item[key]));
    return Object.freeze(item);
  };
  return visit(safe);
}

function makeId(host, sequence) {
  const dateRef = host && host.Date && typeof host.Date.now === "function" ? host.Date : Date;
  const cryptoRef = host && host.crypto;
  const random = cryptoRef && typeof cryptoRef.randomUUID === "function"
    ? cryptoRef.randomUUID().replace(/-/g, "")
    : Math.random().toString(36).slice(2, 14);
  return "task-plan-" + Number(dateRef.now()).toString(36) + "-" +
    Number(sequence).toString(36) + "-" + random;
}

function normalizeText(value, label, maxLength, optional = false) {
  if (optional && value === undefined) return "";
  if (typeof value !== "string") fail(label + " पाठ होना चाहिए।", "INVALID_PLAN_TEXT");
  const normalized = value.normalize("NFC").trim();
  if ((!optional && !normalized) || normalized.length > maxLength) {
    fail(label + " खाली है या अनुमत आकार से बड़ा है।", "INVALID_PLAN_TEXT");
  }
  return normalized;
}

function assertNoSecrets(value, path = "plan", depth = 0) {
  if (depth > 24) fail("Plan data की nesting सीमा पार हुई।", "PLAN_DEPTH_LIMIT");
  if (!value || typeof value !== "object") return;
  for (const key of Object.keys(value)) {
    if (/(?:password|passwd|passphrase|secret|access.?token|refresh.?token|api.?key|private.?key|credential)/i.test(key)) {
      fail("Credential-जैसी property अस्वीकृत है: " + path + "." + key, "SECRET_FIELD_REJECTED");
    }
    assertNoSecrets(value[key], path + "." + key, depth + 1);
  }
}

function normalizeStringList(value, label, maxItems, maxLength, required = false) {
  if (!Array.isArray(value) || value.length > maxItems || (required && value.length < 1)) {
    fail(label + " की सूची अमान्य है।", "INVALID_PLAN_LIST");
  }
  const output = [];
  const seen = new Set();
  for (const item of value) {
    const normalized = normalizeText(item, label + " item", maxLength);
    const key = normalized.toLocaleLowerCase();
    if (seen.has(key)) fail(label + " में duplicate value मिली।", "DUPLICATE_PLAN_LIST_ITEM");
    seen.add(key);
    output.push(normalized);
  }
  return Object.freeze(output);
}

function normalizeCapabilities(value) {
  if (value === undefined) return Object.freeze([]);
  if (!Array.isArray(value) || value.length > MAX_CAPABILITIES_PER_TASK) {
    fail("Required Capabilities की सूची अमान्य है।", "INVALID_TASK_CAPABILITIES");
  }
  const output = [];
  const seen = new Set();
  for (const capability of value) {
    if (typeof capability !== "string" || !KNOWN_CAPABILITIES.has(capability)) {
      fail("अज्ञात Brain Capability अस्वीकृत है।", "UNKNOWN_CAPABILITY", {
        capability: typeof capability === "string" ? capability : null
      });
    }
    if (seen.has(capability)) fail("Capability सूची में duplicate value मिली।", "DUPLICATE_CAPABILITY");
    seen.add(capability);
    output.push(capability);
  }
  return Object.freeze(output);
}

function normalizeRetry(value) {
  if (value === undefined) {
    return Object.freeze({ maxAttempts: 0, backoffMs: 0, idempotent: false });
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("Retry नीति साधारण Object होनी चाहिए।", "INVALID_RETRY_POLICY");
  }
  const safe = cloneSafeJsonPart2(value);
  if (Object.keys(safe).some(key => !["maxAttempts", "backoffMs", "idempotent"].includes(key))) {
    fail("Retry नीति में अज्ञात property मिली।", "UNKNOWN_RETRY_PROPERTY");
  }
  const maxAttempts = safe.maxAttempts === undefined ? 0 : safe.maxAttempts;
  const backoffMs = safe.backoffMs === undefined ? 0 : safe.backoffMs;
  const idempotent = safe.idempotent === undefined ? false : safe.idempotent;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 0 || maxAttempts > MAX_RETRY_ATTEMPTS) {
    fail("Retry maxAttempts 0 से 3 के बीच होना चाहिए।", "INVALID_RETRY_ATTEMPTS");
  }
  if (!Number.isInteger(backoffMs) || backoffMs < 0 || backoffMs > MAX_RETRY_BACKOFF_MS) {
    fail("Retry backoffMs 0 से 30000 के बीच होना चाहिए।", "INVALID_RETRY_BACKOFF");
  }
  if (typeof idempotent !== "boolean") fail("Retry idempotent Boolean होना चाहिए।", "INVALID_RETRY_IDEMPOTENCY");
  if (maxAttempts > 0 && idempotent !== true) {
    fail("Retry केवल स्पष्ट रूप से idempotent Task के लिए स्वीकार्य है।", "RETRY_REQUIRES_IDEMPOTENCY");
  }
  if (maxAttempts === 0 && backoffMs > 0) {
    fail("Retry attempts शून्य होने पर backoffMs भी शून्य होना चाहिए।", "UNUSED_RETRY_BACKOFF");
  }
  return Object.freeze({ maxAttempts, backoffMs, idempotent });
}

function normalizeTask(input, index) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Task " + index + " साधारण Object होना चाहिए।", "INVALID_TASK_DESCRIPTOR");
  }
  const safe = cloneSafeJsonPart2(input);
  const allowed = new Set([
    "id", "title", "description", "dependsOn", "priority", "risk",
    "timeoutMs", "retry", "requiredCapabilities", "verification", "selectedModule"
  ]);
  if (Object.keys(safe).some(key => !allowed.has(key))) {
    fail("Task " + index + " में अज्ञात property मिली।", "UNKNOWN_TASK_PROPERTY");
  }

  assertSafeBrainIdPart2(safe.id, "Task ID");
  const title = normalizeText(safe.title, "Task title", MAX_TASK_TITLE_CHARS);
  const description = normalizeText(safe.description === undefined ? "" : safe.description,
    "Task description", MAX_TASK_DESCRIPTION_CHARS, true);
  const dependsOn = safe.dependsOn === undefined
    ? Object.freeze([])
    : normalizeStringList(safe.dependsOn, "Task dependencies", MAX_DEPENDENCIES_PER_TASK, 96);
  const priority = safe.priority === undefined ? 3 : safe.priority;
  if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
    fail("Task priority 1 से 5 के बीच integer होना चाहिए।", "INVALID_TASK_PRIORITY");
  }
  const risk = safe.risk === undefined ? "medium" : safe.risk;
  if (typeof risk !== "string" || !RISKS.has(risk)) {
    fail("Task risk low, medium या high होना चाहिए।", "INVALID_TASK_RISK");
  }
  const timeoutMs = safe.timeoutMs === undefined ? 30000 : safe.timeoutMs;
  if (!Number.isInteger(timeoutMs) || timeoutMs < MIN_TASK_TIMEOUT_MS || timeoutMs > MAX_TASK_TIMEOUT_MS) {
    fail("Task timeoutMs 1000 से 600000 के बीच होना चाहिए।", "INVALID_TASK_TIMEOUT");
  }
  const retry = normalizeRetry(safe.retry);
  const requiredCapabilities = normalizeCapabilities(safe.requiredCapabilities);
  const verification = normalizeStringList(
    safe.verification, "Task verification", MAX_VERIFICATION_ITEMS, 300, true
  );

  let selectedModule = "";
  if (safe.selectedModule !== undefined && safe.selectedModule !== "") {
    assertSafeBrainIdPart2(safe.selectedModule, "Selected Module ID");
    selectedModule = safe.selectedModule;
  }
  if (requiredCapabilities.length && !selectedModule) {
    fail("Required Capabilities वाले Task के लिए selectedModule आवश्यक है।", "MODULE_REQUIRED_FOR_CAPABILITY");
  }

  return Object.freeze({
    id: safe.id,
    title,
    description,
    dependsOn,
    priority,
    risk,
    timeoutMs,
    retry,
    requiredCapabilities,
    verification,
    selectedModule,
    estimatedBudgetMs: timeoutMs * (retry.maxAttempts + 1) + retry.backoffMs * retry.maxAttempts,
    originalIndex: index
  });
}

function normalizeConstraints(value) {
  if (value === undefined) value = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("Plan constraints साधारण Object होना चाहिए।", "INVALID_PLAN_CONSTRAINTS");
  }
  const safe = cloneSafeJsonPart2(value);
  const allowed = new Set(["maxParallel", "maxPlanTimeoutMs", "maxTasks"]);
  if (Object.keys(safe).some(key => !allowed.has(key))) {
    fail("Plan constraints में अज्ञात property मिली।", "UNKNOWN_PLAN_CONSTRAINT");
  }
  const maxParallel = safe.maxParallel === undefined ? 2 : safe.maxParallel;
  const maxPlanTimeoutMs = safe.maxPlanTimeoutMs === undefined ? MAX_PLAN_TIMEOUT_MS : safe.maxPlanTimeoutMs;
  const maxTasks = safe.maxTasks === undefined ? MAX_TASKS : safe.maxTasks;
  if (!Number.isInteger(maxParallel) || maxParallel < 1 || maxParallel > MAX_PARALLEL) {
    fail("maxParallel 1 से 8 के बीच integer होना चाहिए।", "INVALID_MAX_PARALLEL");
  }
  if (!Number.isInteger(maxPlanTimeoutMs) || maxPlanTimeoutMs < MIN_TASK_TIMEOUT_MS ||
      maxPlanTimeoutMs > MAX_PLAN_TIMEOUT_MS) {
    fail("maxPlanTimeoutMs 1000 से 3600000 के बीच होना चाहिए।", "INVALID_PLAN_TIMEOUT_LIMIT");
  }
  if (!Number.isInteger(maxTasks) || maxTasks < 1 || maxTasks > MAX_TASKS) {
    fail("maxTasks 1 से 80 के बीच integer होना चाहिए।", "INVALID_MAX_TASKS");
  }
  return Object.freeze({ maxParallel, maxPlanTimeoutMs, maxTasks });
}

function normalizePlanRequest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Task Plan Request साधारण Object होना चाहिए।", "INVALID_PLAN_REQUEST");
  }
  const safe = cloneSafeJsonPart2(input);
  assertNoSecrets(safe);
  const allowed = new Set(["originalRequest", "normalizedIntent", "context", "constraints", "tasks"]);
  if (Object.keys(safe).some(key => !allowed.has(key))) {
    fail("Plan Request में अज्ञात property मिली।", "UNKNOWN_PLAN_REQUEST_PROPERTY");
  }
  const originalRequest = normalizeText(safe.originalRequest, "Original Request", MAX_REQUEST_CHARS);
  const normalizedIntent = normalizeText(safe.normalizedIntent === undefined ? "" : safe.normalizedIntent,
    "Normalized Intent", MAX_INTENT_CHARS, true);
  const context = safe.context === undefined ? Object.freeze({}) : freezeSafe(safe.context);
  if (!context || typeof context !== "object" || Array.isArray(context)) {
    fail("Task context JSON Object होना चाहिए।", "INVALID_PLAN_CONTEXT");
  }
  const constraints = normalizeConstraints(safe.constraints);
  if (!Array.isArray(safe.tasks) || safe.tasks.length < 1 || safe.tasks.length > constraints.maxTasks) {
    fail("Plan में 1 से maxTasks तक structured Tasks आवश्यक हैं।", "INVALID_PLAN_TASK_COUNT");
  }
  const tasks = safe.tasks.map(normalizeTask);
  const seen = new Set();
  for (const task of tasks) {
    if (seen.has(task.id)) fail("Duplicate Task ID मिला: " + task.id, "DUPLICATE_TASK_ID", { taskId: task.id });
    seen.add(task.id);
  }
  for (const task of tasks) {
    if (task.dependsOn.includes(task.id)) {
      fail("Task स्वयं पर निर्भर नहीं हो सकता।", "SELF_DEPENDENCY", { taskId: task.id });
    }
    for (const dependency of task.dependsOn) {
      if (!seen.has(dependency)) {
        fail("Task dependency उपलब्ध नहीं है: " + dependency, "DEPENDENCY_NOT_FOUND", {
          taskId: task.id, dependency
        });
      }
    }
  }
  return Object.freeze({
    originalRequest,
    normalizedIntent,
    context,
    constraints,
    tasks: Object.freeze(tasks)
  });
}

function validateModuleAssignments(tasks, modules) {
  const moduleMap = new Map();
  for (const module of modules) {
    if (module && typeof module.id === "string") moduleMap.set(module.id, module);
  }
  for (const task of tasks) {
    if (!task.selectedModule) continue;
    const descriptor = moduleMap.get(task.selectedModule);
    if (!descriptor) {
      fail("चयनित Module Core में पंजीकृत नहीं है: " + task.selectedModule,
        "PLANNED_MODULE_NOT_REGISTERED", { taskId: task.id, moduleId: task.selectedModule });
    }
    if (descriptor.enabled === false) {
      fail("चयनित Module निष्क्रिय है: " + task.selectedModule,
        "PLANNED_MODULE_DISABLED", { taskId: task.id, moduleId: task.selectedModule });
    }
    const available = new Set(Array.isArray(descriptor.capabilities) ? descriptor.capabilities : []);
    const missing = task.requiredCapabilities.filter(capability => !available.has(capability));
    if (missing.length) {
      fail("चयनित Module में Task की आवश्यक Capabilities घोषित नहीं हैं।",
        "MODULE_CAPABILITY_MISMATCH", { taskId: task.id, moduleId: task.selectedModule, missingCapabilities: missing });
    }
  }
}

function orderTasks(tasks, maxParallel) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  const remaining = new Set(tasks.map(task => task.id));
  const completed = new Set();
  const waves = [];
  const ordered = [];

  while (remaining.size) {
    const ready = [...remaining]
      .map(id => byId.get(id))
      .filter(task => task.dependsOn.every(id => completed.has(id)))
      .sort((left, right) =>
        right.priority - left.priority ||
        RISK_RANK[left.risk] - RISK_RANK[right.risk] ||
        left.originalIndex - right.originalIndex ||
        left.id.localeCompare(right.id)
      );

    if (!ready.length) {
      fail("Dependency Graph में cycle है; सुरक्षित execution order नहीं बन सकता।",
        "DEPENDENCY_CYCLE", { unresolvedTaskIds: [...remaining].sort() });
    }

    const selected = ready.slice(0, maxParallel);
    const waveNumber = waves.length + 1;
    const orderOffset = ordered.length;
    const waveTasks = selected.map((task, index) => {
      remaining.delete(task.id);
      completed.add(task.id);
      const planned = Object.freeze({
        id: task.id,
        title: task.title,
        description: task.description,
        dependsOn: task.dependsOn,
        priority: task.priority,
        risk: task.risk,
        timeoutMs: task.timeoutMs,
        retry: task.retry,
        requiredCapabilities: task.requiredCapabilities,
        selectedModule: task.selectedModule,
        verification: task.verification,
        estimatedBudgetMs: task.estimatedBudgetMs,
        state: "PLANNED",
        order: orderOffset + index + 1,
        wave: waveNumber
      });
      ordered.push(planned);
      return planned;
    });
    waves.push(Object.freeze({
      number: waveNumber,
      taskIds: Object.freeze(waveTasks.map(task => task.id)),
      parallel: waveTasks.length > 1,
      estimatedDurationMs: Math.max(...waveTasks.map(task => task.estimatedBudgetMs))
    }));
  }

  return Object.freeze({
    tasks: Object.freeze(ordered),
    waves: Object.freeze(waves)
  });
}

function validatePlanDocument(plan) {
  const checks = [];
  const add = (id, passed, detail = "") => checks.push(Object.freeze({
    id, passed: Boolean(passed), ...(detail ? { detail } : {})
  }));
  const isObject = plan && typeof plan === "object" && !Array.isArray(plan);
  add("plan-is-a-plain-document", isObject);
  if (!isObject) return Object.freeze({
    status: "FAILED", total: checks.length, passed: 0, failed: checks.length,
    checks: Object.freeze(checks)
  });

  add("plan-schema-is-supported", plan.schema === PLAN_SCHEMA);
  add("plan-version-is-supported", plan.version === BRAIN_TASK_PLANNER_VERSION_PART2);
  add("execution-remains-disabled", plan.executionAllowed === false);
  add("plan-is-in-planned-state", plan.state === "PLANNED");
  add("task-array-is-bounded", Array.isArray(plan.tasks) && plan.tasks.length > 0 && plan.tasks.length <= MAX_TASKS);
  add("wave-array-is-present", Array.isArray(plan.waves) && plan.waves.length > 0);
  if (!Array.isArray(plan.tasks) || !Array.isArray(plan.waves)) {
    return Object.freeze({
      status: "FAILED", total: checks.length, passed: checks.filter(x => x.passed).length,
      failed: checks.filter(x => !x.passed).length, checks: Object.freeze(checks)
    });
  }

  const taskMap = new Map(plan.tasks.map(task => [task.id, task]));
  add("task-ids-are-unique", taskMap.size === plan.tasks.length);
  const seen = new Set();
  let dependencyOrderValid = true;
  let waveMembershipValid = true;
  for (let index = 0; index < plan.tasks.length; index += 1) {
    const task = plan.tasks[index];
    if (!task || typeof task.id !== "string" || !Array.isArray(task.dependsOn) ||
        !Number.isInteger(task.wave) || task.wave < 1 || task.state !== "PLANNED") {
      dependencyOrderValid = false;
      continue;
    }
    for (const dependency of task.dependsOn) {
      const predecessor = taskMap.get(dependency);
      if (!predecessor || predecessor.wave >= task.wave) dependencyOrderValid = false;
    }
    if (seen.has(task.id)) waveMembershipValid = false;
    seen.add(task.id);
  }
  add("dependencies-precede-dependent-tasks", dependencyOrderValid);
  add("each-task-appears-once", waveMembershipValid && seen.size === plan.tasks.length);

  const maxParallel = Number.isInteger(plan.constraints?.maxParallel) ? plan.constraints.maxParallel : 0;
  const waveIds = new Set();
  let wavesValid = maxParallel >= 1 && maxParallel <= MAX_PARALLEL;
  let contiguous = true;
  for (let index = 0; index < plan.waves.length; index += 1) {
    const wave = plan.waves[index];
    if (!wave || wave.number !== index + 1 || !Array.isArray(wave.taskIds) ||
        wave.taskIds.length < 1 || wave.taskIds.length > maxParallel) {
      wavesValid = false;
      continue;
    }
    for (const id of wave.taskIds) {
      const task = taskMap.get(id);
      if (!task || task.wave !== wave.number || waveIds.has(id)) wavesValid = false;
      waveIds.add(id);
    }
  }
  contiguous = waveIds.size === plan.tasks.length && plan.tasks.every(task => waveIds.has(task.id));
  add("waves-respect-parallelism-limit", wavesValid);
  add("waves-cover-every-task-exactly-once", contiguous);
  add("capabilities-use-the-known-catalogue",
    plan.requiredCapabilities && Array.isArray(plan.requiredCapabilities) &&
    plan.requiredCapabilities.every(item => KNOWN_CAPABILITIES.has(item)));
  const executablePayloadKey = key => {
    const normalized = key.replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    return /(?:^|-)(?:code|script|executor|function|execute|executable|command|payload|handler)(?:-|$)/.test(normalized);
  };
  add("no-task-contains-an-executable-payload",
    plan.tasks.every(task => task && !Object.keys(task).some(executablePayloadKey)));

  const passed = checks.filter(item => item.passed).length;
  const failed = checks.length - passed;
  return Object.freeze({
    status: failed === 0 ? "PASSED" : "FAILED",
    total: checks.length,
    passed,
    failed,
    checks: Object.freeze(checks)
  });
}

function buildPlan(input, modules, host, sequence) {
  const request = normalizePlanRequest(input);
  validateModuleAssignments(request.tasks, modules);
  const schedule = orderTasks(request.tasks, request.constraints.maxParallel);
  const estimatedDurationMs = schedule.waves.reduce((sum, wave) => sum + wave.estimatedDurationMs, 0);
  const totalWorkBudgetMs = request.tasks.reduce((sum, task) => sum + task.estimatedBudgetMs, 0);
  if (estimatedDurationMs > request.constraints.maxPlanTimeoutMs) {
    fail("Plan का estimated duration अनुमत सीमा से अधिक है।", "PLAN_TIMEOUT_BUDGET_EXCEEDED", {
      estimatedDurationMs,
      maxPlanTimeoutMs: request.constraints.maxPlanTimeoutMs
    });
  }

  const requiredCapabilities = [...new Set(request.tasks.flatMap(task => task.requiredCapabilities))].sort();
  const selectedModules = [...new Set(request.tasks.map(task => task.selectedModule).filter(Boolean))].sort();
  const highestRisk = request.tasks.reduce((risk, task) =>
    RISK_RANK[task.risk] > RISK_RANK[risk] ? task.risk : risk, "low");
  const plan = {
    schema: PLAN_SCHEMA,
    version: BRAIN_TASK_PLANNER_VERSION_PART2,
    id: makeId(host, sequence),
    planner: PLAN_MODULE_ID,
    mode: BRAIN_TASK_PLANNER_MODE_PART2,
    originalRequest: request.originalRequest,
    normalizedIntent: request.normalizedIntent,
    context: request.context,
    constraints: request.constraints,
    state: "PLANNED",
    executionAllowed: false,
    createdAt: Date.now(),
    taskCount: schedule.tasks.length,
    waveCount: schedule.waves.length,
    tasks: schedule.tasks,
    waves: schedule.waves,
    requiredCapabilities: Object.freeze(requiredCapabilities),
    selectedModules: Object.freeze(selectedModules),
    risk: highestRisk,
    approvalRequired: highestRisk === "high" || requiredCapabilities.length > 0,
    estimatedDurationMs,
    totalWorkBudgetMs,
    verificationRequired: true,
    neuralAuthority: "none",
    executionAuthority: "central-core-only"
  };
  const validation = validatePlanDocument(plan);
  if (validation.status !== "PASSED") {
    fail("Generated Task Plan ने deterministic validation पास नहीं की।",
      "GENERATED_PLAN_INVALID", validation);
  }
  return freezeSafe({ ...plan, validation });
}

export function createBrainTaskPlannerPart2(options = {}) {
  const core = options.core;
  const host = options.host || globalThis;
  if (!core || typeof core.getStatus !== "function" ||
      typeof core.registerModule !== "function" ||
      typeof core.unregisterModule !== "function" ||
      typeof core.listModules !== "function" ||
      typeof core.runTask !== "function" ||
      typeof core.cancelTask !== "function") {
    fail("Task Planner को वास्तविक Central Brain Core contract आवश्यक है।", "CORE_CONTRACT_REQUIRED");
  }

  let state = "new";
  let initializePromise = null;
  let disposePromise = null;
  let sequence = 0;
  let moduleRegistered = false;
  const activeTasks = new Map();

  function assertReady() {
    if (state === "disposed" || state === "disposing") {
      fail("Task Planner बंद हो चुका है।", "TASK_PLANNER_DISPOSED");
    }
    if (state !== "ready") fail("Task Planner अभी Initialize नहीं हुआ है।", "TASK_PLANNER_NOT_READY");
    if (core.getStatus()?.state !== "ready") {
      fail("Central Brain Core Ready स्थिति में नहीं है।", "CORE_NOT_READY", null, true);
    }
  }

  async function runPlan(input) {
    assertReady();
    const taskId = "planner-task-" + (++sequence).toString(36) + "-" + Date.now().toString(36);
    const promise = core.runTask(PLAN_MODULE_ID, { operation: "create-plan", request: input }, { id: taskId });
    activeTasks.set(taskId, promise);
    try {
      const result = await promise;
      return result.output;
    } finally {
      activeTasks.delete(taskId);
    }
  }

  async function initialize() {
    if (state === "disposed" || state === "disposing") {
      fail("Task Planner बंद हो चुका है।", "TASK_PLANNER_DISPOSED");
    }
    if (state === "ready") return diagnostics();
    if (initializePromise) return initializePromise;
    state = "initializing";
    initializePromise = (async () => {
      try {
        if (core.getStatus()?.state !== "ready") {
          fail("पहले Central Brain Core Initialize करना आवश्यक है।", "CORE_NOT_READY", null, true);
        }
        core.registerModule({
          id: PLAN_MODULE_ID,
          title: "Deterministic Dependency Task Planner",
          version: BRAIN_TASK_PLANNER_VERSION_PART2,
          risk: "medium",
          capabilities: [],
          execute: ({ input, signal }) => {
            if (signal.aborted) fail("Planning Task रद्द किया गया।", "TASK_ABORTED", null, true);
            if (!input || input.operation !== "create-plan") {
              fail("अज्ञात Planner Operation है।", "UNKNOWN_PLANNER_OPERATION");
            }
            return buildPlan(input.request, core.listModules(), host, ++sequence);
          }
        });
        moduleRegistered = true;
        state = "ready";
        return diagnostics();
      } catch (error) {
        if (moduleRegistered) {
          try { core.unregisterModule(PLAN_MODULE_ID); } catch (_) {}
          moduleRegistered = false;
        }
        state = "failed";
        initializePromise = null;
        if (error instanceof BrainTaskPlannerErrorPart2) throw error;
        throw new BrainTaskPlannerErrorPart2(
          "Task Planner Registration विफल हुआ।", "TASK_PLANNER_INIT_FAILED", null, false, error
        );
      }
    })();
    return initializePromise;
  }

  async function createPlan(input) {
    const safeInput = cloneSafeJsonPart2(input);
    return runPlan(safeInput);
  }

  function validatePlan(plan) {
    const safePlan = cloneSafeJsonPart2(plan);
    return validatePlanDocument(safePlan);
  }

  async function cancelActiveTasks(reason = "task-planner-paused") {
    assertReady();
    const pending = [...activeTasks.entries()];
    for (const [id] of pending) {
      try { core.cancelTask(id, reason); } catch (_) {}
    }
    if (pending.length) await Promise.allSettled(pending.map(([, promise]) => promise));
    return pending.length;
  }

  function diagnostics() {
    return Object.freeze({
      version: BRAIN_TASK_PLANNER_VERSION_PART2,
      id: PLAN_MODULE_ID,
      state,
      initialized: state === "ready",
      mode: BRAIN_TASK_PLANNER_MODE_PART2,
      planning: "deterministic-dependency-dag",
      naturalLanguageDecomposition: "not-installed; structured tasks required",
      dependencyCycleDetection: true,
      priorityScheduling: true,
      riskAssessment: true,
      timeoutBudgeting: true,
      boundedRetry: true,
      idempotencyRequiredForRetry: true,
      capabilityCompatibilityCheck: true,
      permissionGranting: false,
      subtaskExecution: false,
      neuralAuthority: "none",
      executionAuthority: "central-core-only",
      networkAccess: "none",
      persistence: "caller-managed",
      moduleRegistered,
      activeTaskCount: activeTasks.size,
      coreState: core.getStatus().state
    });
  }

  function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return Promise.resolve(false);
    state = "disposing";
    disposePromise = (async () => {
      const pending = [...activeTasks.entries()];
      for (const [id] of pending) {
        try { core.cancelTask(id, "task-planner-disposed"); } catch (_) {}
      }
      if (pending.length) await Promise.allSettled(pending.map(([, promise]) => promise));
      if (moduleRegistered) {
        try { core.unregisterModule(PLAN_MODULE_ID); } catch (_) {}
        moduleRegistered = false;
      }
      state = "disposed";
      return true;
    })();
    return disposePromise;
  }

  return Object.freeze({
    version: BRAIN_TASK_PLANNER_VERSION_PART2,
    initialize,
    createPlan,
    validatePlan,
    cancelActiveTasks,
    diagnostics,
    dispose
  });
}

function createPlannerTestCore(initialModules = []) {
  const modules = new Map(initialModules.map(module => [module.id, module]));
  const tasks = new Map();
  let state = "ready";
  return {
    modules,
    tasks,
    getStatus: () => ({ state }),
    listModules: () => Object.freeze([...modules.values()]),
    registerModule(descriptor) {
      if (modules.has(descriptor.id)) fail("duplicate test module", "DUPLICATE_MODULE");
      modules.set(descriptor.id, Object.freeze({
        id: descriptor.id,
        title: descriptor.title,
        version: descriptor.version,
        risk: descriptor.risk,
        capabilities: Object.freeze(descriptor.capabilities.slice()),
        enabled: descriptor.enabled
      }));
      tasks.set(descriptor.id, descriptor);
      return { id: descriptor.id };
    },
    unregisterModule(id) {
      tasks.delete(id);
      return modules.delete(id);
    },
    cancelTask() { return false; },
    async runTask(moduleId, input, options) {
      const descriptor = tasks.get(moduleId);
      if (!descriptor) fail("test module missing", "MODULE_NOT_REGISTERED");
      const signal = new AbortController().signal;
      const output = await descriptor.execute({ input: freezeSafe(input), signal, module: modules.get(moduleId) });
      return { taskId: options.id, status: "completed", output: freezeSafe(output) };
    },
    setState(value) { state = value; }
  };
}

function baseRequest() {
  return {
    originalRequest: "मीडिया का विश्लेषण करके परिणाम तैयार करें।",
    normalizedIntent: "media-analysis",
    context: { locale: "hi-IN", source: "self-test" },
    constraints: { maxParallel: 2, maxPlanTimeoutMs: 120000, maxTasks: 20 },
    tasks: [
      {
        id: "task.prepare",
        title: "इनपुट तैयार करें",
        priority: 3,
        risk: "low",
        timeoutMs: 10000,
        verification: ["इनपुट स्कीमा वैध हो।"]
      },
      {
        id: "task.analyze",
        title: "मीडिया का विश्लेषण करें",
        dependsOn: ["task.prepare"],
        priority: 5,
        risk: "medium",
        timeoutMs: 20000,
        retry: { maxAttempts: 1, backoffMs: 500, idempotent: true },
        verification: ["विश्लेषण परिणाम में स्रोत और confidence हों।"]
      },
      {
        id: "task.index",
        title: "परिणाम Index करें",
        dependsOn: ["task.prepare"],
        priority: 2,
        risk: "low",
        timeoutMs: 8000,
        verification: ["Index record पुनः पढ़ा जा सके।"]
      }
    ]
  };
}

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push({
    id, passed: Boolean(passed), ...(message ? { message } : {})
  });
  const registeredModules = [
    { id: "media.analyzer", capabilities: ["media.read", "audio.analyze"], enabled: true },
    { id: "media.indexer", capabilities: ["memory.write"], enabled: true },
    { id: "media.disabled", capabilities: [], enabled: false }
  ];
  const fakeCore = createPlannerTestCore(registeredModules);
  let planner = null;

  try {
    let invalidCoreRejected = false;
    try { createBrainTaskPlannerPart2({ core: {} }); }
    catch (error) { invalidCoreRejected = error.code === "CORE_CONTRACT_REQUIRED"; }
    check("planner-requires-central-core-contract", invalidCoreRejected);

    const notReadyCore = createPlannerTestCore();
    notReadyCore.setState("new");
    let notReadyRejected = false;
    try { await createBrainTaskPlannerPart2({ core: notReadyCore }).initialize(); }
    catch (error) { notReadyRejected = error.code === "CORE_NOT_READY"; }
    check("planner-requires-ready-central-core", notReadyRejected);

    planner = createBrainTaskPlannerPart2({ core: fakeCore });
    await planner.initialize();
    const registered = fakeCore.modules.get(PLAN_MODULE_ID);
    check("planner-registers-one-core-owned-local-module",
      Boolean(registered) && registered.capabilities.length === 0 &&
      planner.diagnostics().moduleRegistered === true);

    const plan = await planner.createPlan(baseRequest());
    check("structured-request-produces-planned-dag",
      plan.schema === PLAN_SCHEMA && plan.state === "PLANNED" &&
      plan.executionAllowed === false && plan.taskCount === 3);

    const taskById = new Map(plan.tasks.map(task => [task.id, task]));
    check("dependencies-are-scheduled-after-predecessors",
      taskById.get("task.prepare").wave < taskById.get("task.analyze").wave &&
      taskById.get("task.prepare").wave < taskById.get("task.index").wave);

    check("task-order-is-contiguous-across-parallel-wave",
      plan.tasks.map(task => task.order).join(",") === "1,2,3");

    check("independent-tasks-share-a-parallel-wave",
      plan.waves.some(wave => wave.taskIds.includes("task.analyze") === false &&
        wave.taskIds.includes("task.index") && wave.taskIds.includes("task.prepare")) === false &&
      plan.waves[0].taskIds.length === 1 &&
      plan.waves[1].taskIds.length === 2);

    check("module-capability-contract-is-checked-before-planning",
      plan.selectedModules.length === 0 && plan.requiredCapabilities.length === 0);

    const withModule = baseRequest();
    withModule.tasks[1] = {
      ...withModule.tasks[1],
      selectedModule: "media.analyzer",
      requiredCapabilities: ["media.read", "audio.analyze"]
    };
    const modulePlan = await planner.createPlan(withModule);
    check("selected-module-and-declared-capabilities-match",
      modulePlan.selectedModules.includes("media.analyzer") &&
      modulePlan.requiredCapabilities.includes("audio.analyze") &&
      modulePlan.approvalRequired === true);

    let unknownModuleRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks[0] = { ...invalid.tasks[0], selectedModule: "media.unknown" };
      await planner.createPlan(invalid);
    } catch (error) { unknownModuleRejected = error.code === "PLANNED_MODULE_NOT_REGISTERED"; }
    check("unknown-selected-module-rejected", unknownModuleRejected);

    let capabilityMismatchRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks[0] = {
        ...invalid.tasks[0],
        selectedModule: "media.analyzer",
        requiredCapabilities: ["avatar.control"]
      };
      await planner.createPlan(invalid);
    } catch (error) { capabilityMismatchRejected = error.code === "MODULE_CAPABILITY_MISMATCH"; }
    check("undeclared-module-capability-rejected", capabilityMismatchRejected);

    let disabledModuleRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks[0] = { ...invalid.tasks[0], selectedModule: "media.disabled" };
      await planner.createPlan(invalid);
    } catch (error) { disabledModuleRejected = error.code === "PLANNED_MODULE_DISABLED"; }
    check("disabled-selected-module-rejected", disabledModuleRejected);

    let cycleRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks = [
        { id: "task.a", title: "A", dependsOn: ["task.b"], verification: ["A जाँच"] },
        { id: "task.b", title: "B", dependsOn: ["task.a"], verification: ["B जाँच"] }
      ];
      await planner.createPlan(invalid);
    } catch (error) { cycleRejected = error.code === "DEPENDENCY_CYCLE"; }
    check("dependency-cycle-rejected", cycleRejected);

    let missingDependencyRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks[0] = { ...invalid.tasks[0], dependsOn: ["task.missing"] };
      await planner.createPlan(invalid);
    } catch (error) { missingDependencyRejected = error.code === "DEPENDENCY_NOT_FOUND"; }
    check("missing-dependency-rejected", missingDependencyRejected);

    let retrySafetyRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks[0] = {
        ...invalid.tasks[0],
        retry: { maxAttempts: 2, backoffMs: 100, idempotent: false }
      };
      await planner.createPlan(invalid);
    } catch (error) { retrySafetyRejected = error.code === "RETRY_REQUIRES_IDEMPOTENCY"; }
    check("non-idempotent-task-cannot-be-retried", retrySafetyRejected);

    let unknownCapabilityRejected = false;
    try {
      const invalid = baseRequest();
      invalid.tasks[0] = {
        ...invalid.tasks[0],
        selectedModule: "media.analyzer",
        requiredCapabilities: ["root.shell"]
      };
      await planner.createPlan(invalid);
    } catch (error) { unknownCapabilityRejected = error.code === "UNKNOWN_CAPABILITY"; }
    check("unknown-capability-rejected", unknownCapabilityRejected);

    let timeoutBudgetRejected = false;
    try {
      const invalid = baseRequest();
      invalid.constraints.maxPlanTimeoutMs = 1000;
      await planner.createPlan(invalid);
    } catch (error) { timeoutBudgetRejected = error.code === "PLAN_TIMEOUT_BUDGET_EXCEEDED"; }
    check("plan-timeout-budget-is-enforced", timeoutBudgetRejected);

    let highRiskFlagged = false;
    const highRisk = baseRequest();
    highRisk.tasks[0] = { ...highRisk.tasks[0], risk: "high" };
    const highRiskPlan = await planner.createPlan(highRisk);
    highRiskFlagged = highRiskPlan.risk === "high" && highRiskPlan.approvalRequired === true;
    check("high-risk-plan-is-flagged-for-review", highRiskFlagged);

    let tamperRejected = false;
    const tampered = cloneSafeJsonPart2(plan);
    tampered.executionAllowed = true;
    tamperRejected = planner.validatePlan(tampered).status === "FAILED";
    check("tampered-plan-cannot-enable-execution", tamperRejected);

    const executablePayload = cloneSafeJsonPart2(plan);
    executablePayload.tasks[0].script = "return true";
    check("task-executable-script-field-rejected",
      planner.validatePlan(executablePayload).status === "FAILED");

    let secretRejected = false;
    try {
      const invalid = baseRequest();
      invalid.context = { apiKey: "must-not-be-stored" };
      await planner.createPlan(invalid);
    } catch (error) { secretRejected = error.code === "SECRET_FIELD_REJECTED"; }
    check("credential-shaped-context-rejected", secretRejected);

    check("planner-never-grants-permissions-or-executes-subtasks",
      planner.diagnostics().permissionGranting === false &&
      planner.diagnostics().subtaskExecution === false &&
      planner.diagnostics().executionAuthority === "central-core-only");

    await planner.dispose();
    await planner.dispose();
    check("dispose-unregisters-planner-and-is-idempotent",
      planner.diagnostics().state === "disposed" &&
      !fakeCore.modules.has(PLAN_MODULE_ID));
  } catch (error) {
    checks.push({
      id: "task-planner-self-test-unexpected-error",
      passed: false,
      message: error && error.message ? error.message : String(error)
    });
  } finally {
    if (planner) {
      try { await planner.dispose(); } catch (_) {}
    }
  }

  return Object.freeze({
    module: "brain-task-planner-part2",
    version: BRAIN_TASK_PLANNER_VERSION_PART2,
    status: checks.every(item => item.passed) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks.map(item => Object.freeze({ ...item })))
  });
}
