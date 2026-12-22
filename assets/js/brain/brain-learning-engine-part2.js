/* Swar-Sadhika Nano Brain — Controlled Local Learning Engine Part 2.
 *
 * This module prepares, validates, versions and reviews learning candidates.
 * It does not execute generated code, mutate active source/core/security policy,
 * activate model weights, or claim to train a neural model.
 *
 * Experience memory, symbolic-rule proposals and neural-training datasets are
 * separate data types. Neural weight training and inference belong to the
 * separately audited brain-model-runtime-part2.js module.
 */

import { assertSafeBrainIdPart2, cloneSafeJsonPart2 } from "./brain-security-part2.js";

export const BRAIN_LEARNING_VERSION_PART2 = "1.2.1";
export const BRAIN_LEARNING_READER_ID_PART2 = "learning.reader";
export const BRAIN_LEARNING_WRITER_ID_PART2 = "learning.proposer";
export const BRAIN_LEARNING_OBSERVER_ID_PART2 = "learning.observer";

const CANDIDATE_SCHEMA = "swar-sadhika.learning-candidate";
const REVIEW_SCHEMA = "swar-sadhika.learning-review";
const OBSERVATION_SCHEMA = "swar-sadhika.learning-observation";
const MAX_RECORDS = 500;
const MAX_AUTOMATIC_OBSERVATIONS = 200;
const MAX_RESULTS = 100;
const MAX_TITLE = 180;
const MAX_REASON = 4000;
const MAX_EVIDENCE = 24;
const MAX_EVIDENCE_TEXT = 1200;
const MAX_TEST_PLAN = 24;
const MAX_TEST_TEXT = 300;
const MAX_EXAMPLES = 256;
const MAX_EXAMPLE_TEXT = 2048;
const MAX_NOTE = 1200;
const APPROVAL_TTL_MS = 60000;
const LEARNING_WRITE_LOCK_PREFIX = "swar-sadhika.learning-write:";
const LEARNING_WRITE_QUEUES = new Map();
const SECRET_KEY_PATTERN = /(?:password|passwd|passphrase|secret|access.?token|refresh.?token|api.?key|private.?key|credential)/i;
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,95}$/i;
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const CANDIDATE_KINDS = new Set(["experience", "symbolic-rule", "neural-training"]);
const MODEL_TARGETS = new Set(["intent-classifier", "semantic-encoder", "response-ranker"]);
const EVIDENCE_TYPES = new Set([
  "user-feedback", "approved-example", "regression-test",
  "app-observation", "reviewed-knowledge", "manual-review"
]);

export class BrainLearningErrorPart2 extends Error {
  constructor(message, code = "BRAIN_LEARNING_ERROR", details = null, cause = null) {
    super(message);
    this.name = "BrainLearningErrorPart2";
    this.code = code;
    if (details !== null && details !== undefined) this.details = details;
    if (cause) this.cause = cause;
  }
}

function fail(message, code, details = null, cause = null) {
  throw new BrainLearningErrorPart2(message, code, details, cause);
}

function assertTaskActive(signal) {
  if (!signal || signal.aborted) {
    fail("Learning Task रद्द हुआ।", "TASK_ABORTED");
  }
}

async function withLearningWriteLock(host, key, signal, operation) {
  const lockName = LEARNING_WRITE_LOCK_PREFIX + key;
  const lockManager = host && host.navigator && host.navigator.locks;
  if (lockManager && typeof lockManager.request === "function") {
    return lockManager.request(lockName, { mode: "exclusive", signal }, async () => {
      assertTaskActive(signal);
      return operation();
    });
  }

  const previous = LEARNING_WRITE_QUEUES.get(lockName) || Promise.resolve();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const queued = previous.catch(() => {}).then(() => gate);
  LEARNING_WRITE_QUEUES.set(lockName, queued);
  await previous.catch(() => {});

  try {
    assertTaskActive(signal);
    return await operation();
  } finally {
    release();
    if (LEARNING_WRITE_QUEUES.get(lockName) === queued) {
      LEARNING_WRITE_QUEUES.delete(lockName);
    }
  }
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

function makeId(prefix, host, sequence) {
  const date = host && host.Date && typeof host.Date.now === "function" ? host.Date : Date;
  const cryptoRef = host && host.crypto;
  const random = cryptoRef && typeof cryptoRef.randomUUID === "function"
    ? cryptoRef.randomUUID().replace(/-/g, "")
    : Math.random().toString(36).slice(2, 14);
  return prefix + "-" + Number(date.now()).toString(36) + "-" +
    Number(sequence).toString(36) + "-" + random;
}

function assertNoSecrets(value, path = "learning", depth = 0) {
  if (depth > 20) fail("Learning data की nesting सीमा पार हुई।", "LEARNING_DEPTH_LIMIT");
  if (!value || typeof value !== "object") return;
  for (const key of Object.keys(value)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      fail("Credential-जैसी property अस्वीकृत है: " + path + "." + key, "SECRET_FIELD_REJECTED");
    }
    assertNoSecrets(value[key], path + "." + key, depth + 1);
  }
}

function normalizeText(value, label, maxLength, optional = false) {
  if (optional && value === undefined) return "";
  if (typeof value !== "string") fail(label + " पाठ होना चाहिए।", "INVALID_LEARNING_TEXT");
  const normalized = value.normalize("NFC").trim();
  if ((!optional && !normalized) || normalized.length > maxLength) {
    fail(label + " खाली है या अनुमत आकार से बड़ा है।", "INVALID_LEARNING_TEXT");
  }
  return normalized;
}

function parseVersion(value, label) {
  if (typeof value !== "string" || !VERSION_PATTERN.test(value)) {
    fail(label + " को सरल Semantic Version x.y.z होना चाहिए।", "INVALID_LEARNING_VERSION");
  }
  return value.split(".").map(Number);
}

function compareVersions(left, right) {
  const a = parseVersion(left, "Before Version");
  const b = parseVersion(right, "After Version");
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

function normalizeEvidence(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_EVIDENCE) {
    fail("Evidence में 1 से 24 स्रोत-प्रविष्टियाँ आवश्यक हैं।", "INVALID_LEARNING_EVIDENCE");
  }
  return Object.freeze(items.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      fail("Evidence item " + index + " साधारण Object होना चाहिए।", "INVALID_EVIDENCE_ITEM");
    }
    const allowed = new Set(["type", "description", "sourceRef"]);
    if (Object.keys(item).some(key => !allowed.has(key))) {
      fail("Evidence में अज्ञात property मिली।", "UNKNOWN_EVIDENCE_PROPERTY");
    }
    if (typeof item.type !== "string" || !EVIDENCE_TYPES.has(item.type)) {
      fail("Evidence type स्वीकृत सूची में होना चाहिए।", "INVALID_EVIDENCE_TYPE");
    }
    const description = normalizeText(item.description, "Evidence description", MAX_EVIDENCE_TEXT);
    const sourceRef = item.sourceRef === undefined
      ? ""
      : normalizeText(item.sourceRef, "Evidence sourceRef", 160, true);
    return Object.freeze({ type: item.type, description, sourceRef });
  }));
}

function normalizeExamples(items, required) {
  if (items === undefined && !required) return Object.freeze([]);
  if (!Array.isArray(items) || items.length > MAX_EXAMPLES || (required && items.length < 2)) {
    fail(required
      ? "Neural Training के लिए कम-से-कम 2 और अधिकतम 256 उदाहरण आवश्यक हैं।"
      : "Examples की संख्या 0 से 256 के बीच होनी चाहिए।",
    "INVALID_LEARNING_EXAMPLES");
  }
  const seenInputs = new Set();
  return Object.freeze(items.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      fail("Learning example " + index + " साधारण Object होना चाहिए।", "INVALID_LEARNING_EXAMPLE");
    }
    const allowed = new Set(["input", "expectedOutput", "weight", "language", "note"]);
    if (Object.keys(item).some(key => !allowed.has(key))) {
      fail("Learning example में अज्ञात property मिली।", "UNKNOWN_EXAMPLE_PROPERTY");
    }
    const input = normalizeText(item.input, "Example input", MAX_EXAMPLE_TEXT);
    const expectedOutput = normalizeText(item.expectedOutput, "Example expectedOutput", MAX_EXAMPLE_TEXT);
    const normalizedInput = input.toLocaleLowerCase();
    if (seenInputs.has(normalizedInput)) {
      fail("Training examples में duplicate input मिला।", "DUPLICATE_TRAINING_INPUT");
    }
    seenInputs.add(normalizedInput);
    const weight = item.weight === undefined ? 1 : item.weight;
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0.1 || weight > 4) {
      fail("Example weight 0.1 से 4 के बीच होना चाहिए।", "INVALID_EXAMPLE_WEIGHT");
    }
    const language = item.language === undefined ? "und" : item.language;
    if (typeof language !== "string" || !/^(?:und|[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?)$/i.test(language)) {
      fail("Example language code अमान्य है।", "INVALID_EXAMPLE_LANGUAGE");
    }
    const note = item.note === undefined ? "" : normalizeText(item.note, "Example note", 500, true);
    return Object.freeze({ input, expectedOutput, weight, language, note });
  }));
}

function normalizeTestPlan(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_TEST_PLAN) {
    fail("Test Plan में 1 से 24 परीक्षण-मानदंड होने चाहिए।", "INVALID_LEARNING_TEST_PLAN");
  }
  const seen = new Set();
  return Object.freeze(items.map(item => {
    const text = normalizeText(item, "Test Plan item", MAX_TEST_TEXT);
    const key = text.toLocaleLowerCase();
    if (seen.has(key)) fail("Test Plan में duplicate परीक्षण मिला।", "DUPLICATE_TEST_PLAN_ITEM");
    seen.add(key);
    return text;
  }));
}

function normalizeCandidateInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Learning Candidate साधारण Object होना चाहिए।", "INVALID_LEARNING_CANDIDATE");
  }
  const safe = cloneSafeJsonPart2(input);
  assertNoSecrets(safe);
  const allowed = new Set([
    "kind", "title", "reason", "evidence", "examples", "modelTarget",
    "beforeVersion", "afterVersion", "rollbackTarget", "testPlan", "sourceRecordIds"
  ]);
  if (Object.keys(safe).some(key => !allowed.has(key))) {
    fail("Learning Candidate में अज्ञात property मिली।", "UNKNOWN_CANDIDATE_PROPERTY");
  }
  if (typeof safe.kind !== "string" || !CANDIDATE_KINDS.has(safe.kind)) {
    fail("Candidate kind experience, symbolic-rule या neural-training होना चाहिए。", "INVALID_CANDIDATE_KIND");
  }

  const title = normalizeText(safe.title, "Candidate title", MAX_TITLE);
  const reason = normalizeText(safe.reason, "Candidate reason", MAX_REASON);
  const evidence = normalizeEvidence(safe.evidence);
  const examples = normalizeExamples(safe.examples, safe.kind === "neural-training");

  let modelTarget = "";
  if (safe.kind === "neural-training") {
    if (typeof safe.modelTarget !== "string" || !MODEL_TARGETS.has(safe.modelTarget)) {
      fail("Neural Training Candidate के लिए allowlisted modelTarget आवश्यक है।", "INVALID_MODEL_TARGET");
    }
    modelTarget = safe.modelTarget;
    const targets = new Set(examples.map(example => example.expectedOutput));
    if (targets.size < 2) {
      fail("Neural Training Dataset में कम-से-कम दो अलग target labels आवश्यक हैं।", "INSUFFICIENT_TARGET_DIVERSITY");
    }
  } else if (safe.modelTarget !== undefined && safe.modelTarget !== "") {
    fail("केवल neural-training Candidate में modelTarget दिया जा सकता है।", "UNEXPECTED_MODEL_TARGET");
  }

  const beforeVersion = normalizeText(safe.beforeVersion, "Before Version", 32);
  const afterVersion = normalizeText(safe.afterVersion, "After Version", 32);
  parseVersion(beforeVersion, "Before Version");
  parseVersion(afterVersion, "After Version");
  if (compareVersions(afterVersion, beforeVersion) <= 0) {
    fail("After Version, Before Version से अधिक होना चाहिए।", "NON_INCREASING_VERSION");
  }
  const rollbackTarget = normalizeText(safe.rollbackTarget, "Rollback Target", 64);
  if (rollbackTarget !== beforeVersion) {
    fail("Rollback Target को सक्रिय Before Version से मेल खाना चाहिए।", "INVALID_ROLLBACK_TARGET");
  }

  const testPlan = normalizeTestPlan(safe.testPlan);
  const sourceRecordIds = safe.sourceRecordIds === undefined ? [] : safe.sourceRecordIds;
  if (!Array.isArray(sourceRecordIds) || sourceRecordIds.length > 64) {
    fail("Source Record IDs की सूची 0 से 64 तक हो सकती है।", "INVALID_SOURCE_RECORD_IDS");
  }
  const normalizedSourceIds = [];
  const sourceSeen = new Set();
  for (const id of sourceRecordIds) {
    assertSafeBrainIdPart2(id, "Source Record ID");
    if (!sourceSeen.has(id)) {
      sourceSeen.add(id);
      normalizedSourceIds.push(id);
    }
  }

  return Object.freeze({
    kind: safe.kind,
    title,
    reason,
    evidence,
    examples,
    modelTarget,
    beforeVersion,
    afterVersion,
    rollbackTarget,
    testPlan,
    sourceRecordIds: Object.freeze(normalizedSourceIds)
  });
}

function validateCandidate(candidate) {
  const checks = [];
  const add = (id, passed, detail = "") => checks.push(Object.freeze({
    id, passed: Boolean(passed), ...(detail ? { detail } : {})
  }));
  add("candidate-has-supported-kind", CANDIDATE_KINDS.has(candidate.kind));
  add("candidate-has-source-evidence", candidate.evidence.length > 0);
  add("candidate-has-version-increase", compareVersions(candidate.afterVersion, candidate.beforeVersion) > 0);
  add("candidate-has-rollback-target", candidate.rollbackTarget === candidate.beforeVersion);
  add("candidate-has-test-plan", candidate.testPlan.length > 0);
  add("candidate-payload-is-data-only", !Object.keys(candidate).some(key => /code|script|function|executor/i.test(key)));
  if (candidate.kind === "neural-training") {
    const targets = new Set(candidate.examples.map(example => example.expectedOutput));
    add("neural-dataset-has-at-least-two-examples", candidate.examples.length >= 2);
    add("neural-dataset-has-multiple-targets", targets.size >= 2);
    add("neural-dataset-target-is-allowlisted", MODEL_TARGETS.has(candidate.modelTarget));
  } else {
    add("non-neural-candidate-has-no-neural-target", candidate.modelTarget === "");
  }
  return Object.freeze({
    suite: "local-learning-candidate-contract",
    status: checks.every(item => item.passed) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
    checks: Object.freeze(checks)
  });
}

function tokenize(value) {
  return [...new Set(String(value || "").toLocaleLowerCase().split(/[^\p{L}\p{N}._-]+/u).filter(Boolean))];
}

function scoreCandidate(record, queryTokens) {
  const evidenceText = record.evidence.map(item => item.description).join(" ");
  const exampleText = record.examples.map(item => item.input + " " + item.expectedOutput).join(" ");
  const searchable = [
    record.title, record.reason, record.kind, record.modelTarget,
    evidenceText, exampleText, record.beforeVersion, record.afterVersion
  ].join(" ").toLocaleLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (record.title.toLocaleLowerCase().includes(token)) score += 5;
    else if (searchable.includes(token)) score += 1;
  }
  return score;
}

function assertCompleteLearningScan(records, operation) {
  if (!Array.isArray(records) || records.length >= MAX_RECORDS) {
    fail(
      "Learning " + operation + " के लिए bounded storage scan अधूरा हो सकता है; परिणाम सुरक्षित रूप से निर्धारित नहीं किया जा सकता।",
      "LEARNING_SCAN_INCOMPLETE",
      { operation, scanLimit: MAX_RECORDS, scannedRecords: Array.isArray(records) ? records.length : 0 }
    );
  }
  return records;
}

function decorateCandidates(records) {
  const reviews = new Map();
  for (const item of records) {
    if (!item || item.schema !== REVIEW_SCHEMA || typeof item.targetId !== "string") continue;
    if (!reviews.has(item.targetId)) reviews.set(item.targetId, []);
    reviews.get(item.targetId).push(item);
  }
  for (const list of reviews.values()) list.sort((a, b) => a.createdAt - b.createdAt);
  return records
    .filter(item => item && item.schema === CANDIDATE_SCHEMA && typeof item.title === "string")
    .map(record => {
      const history = reviews.get(record.id) || [];
      const latest = history.length ? history[history.length - 1] : null;
      return Object.freeze({
        ...record,
        status: latest ? latest.decision : "proposed",
        review: latest ? Object.freeze({
          decision: latest.decision,
          reviewedAt: latest.createdAt,
          note: latest.note
        }) : null,
        reviewCount: history.length
      });
    });
}

export function createBrainLearningEnginePart2(options = {}) {
  const core = options.core;
  const host = options.host || globalThis;
  if (!core || typeof core.getStatus !== "function" ||
      typeof core.registerModule !== "function" ||
      typeof core.unregisterModule !== "function" ||
      typeof core.runTask !== "function" ||
      typeof core.requestCapabilities !== "function" ||
      typeof core.cancelTask !== "function") {
    fail("Learning Engine को वास्तविक Central Brain Core contract आवश्यक है।", "CORE_CONTRACT_REQUIRED");
  }

  const EventConstructor = host && typeof host.Event === "function"
    ? host.Event
    : (typeof Event === "function" ? Event : null);
  let state = "new";
  let initializePromise = null;
  let disposePromise = null;
  let sequence = 0;
  let readerRegistered = false;
  let writerRegistered = false;
  let observerRegistered = false;
  let automaticLearningEnabled = false;
  let automaticObservationCount = 0;
  let automaticLearningLastError = null;
  const automaticUnsubscribers = [];
  const automaticTaskStarts = new Map();
  const automaticTaskIds = new Set();
  const automaticObservationPromises = new Set();
  const approvals = new Map();
  const activeTasks = new Map();

  function assertReady() {
    if (state === "disposed" || state === "disposing") {
      fail("Learning Engine बंद हो चुका है।", "LEARNING_ENGINE_DISPOSED");
    }
    if (state !== "ready") fail("Learning Engine अभी Initialize नहीं हुआ है。", "LEARNING_ENGINE_NOT_READY");
    if (core.getStatus()?.state !== "ready") fail("Central Brain Core Ready नहीं है।", "CORE_NOT_READY");
  }

  function issueWriteApproval(event) {
    assertReady();
    if (!EventConstructor || !(event instanceof EventConstructor) ||
        event.isTrusted !== true || !["click", "pointerup", "keydown"].includes(event.type)) {
      fail("Learning Write/Review के लिए वास्तविक User Gesture आवश्यक है。", "USER_GESTURE_REQUIRED");
    }
    const now = Date.now();
    for (const [id, createdAt] of approvals) {
      if (now - createdAt > APPROVAL_TTL_MS) approvals.delete(id);
    }
    if (approvals.size >= 16) fail("एक समय में अधिकतम 16 अप्रयुक्त Learning Approvals रखे जा सकते हैं।", "APPROVAL_LIMIT");
    const id = makeId("learning-approval", host, ++sequence);
    approvals.set(id, now);
    return Object.freeze({ id, purpose: "single-learning-candidate-write-or-review", expiresInMs: APPROVAL_TTL_MS });
  }

  function consumeApproval(id) {
    if (typeof id !== "string") fail("Learning Write से पहले अलग User Approval आवश्यक है।", "APPROVAL_REQUIRED");
    const createdAt = approvals.get(id);
    approvals.delete(id);
    if (!Number.isFinite(createdAt) || Date.now() - createdAt > APPROVAL_TTL_MS) {
      fail("Learning Approval अनुपस्थित, पहले उपयोग किया हुआ या Expired है।", "APPROVAL_INVALID");
    }
  }

  async function run(moduleId, operation, input = {}) {
    assertReady();
    const taskId = makeId("learning-task", host, ++sequence);
    let resolveCompletion;
    const completion = new Promise(resolve => { resolveCompletion = resolve; });
    // Track the task before Core emits its synchronous task-start event. A
    // listener may cancel or dispose this Engine from that event.
    activeTasks.set(taskId, completion);
    if (moduleId === BRAIN_LEARNING_OBSERVER_ID_PART2) automaticTaskIds.add(taskId);

    let taskPromise;
    try {
      taskPromise = core.runTask(moduleId, { operation, ...input }, { id: taskId });
    } catch (error) {
      activeTasks.delete(taskId);
      automaticTaskIds.delete(taskId);
      resolveCompletion();
      throw error;
    }
    Promise.resolve(taskPromise).then(resolveCompletion, resolveCompletion);

    try {
      const result = await taskPromise;
      return result.output;
    } finally {
      activeTasks.delete(taskId);
      automaticTaskIds.delete(taskId);
    }
  }

  function registerOne(descriptor, markRegistered) {
    if (state === "disposing" || state === "disposed") {
      fail("Learning Engine बंद होने के दौरान Module Registration रोका गया।", "LEARNING_ENGINE_DISPOSED");
    }
    core.registerModule(descriptor);
    markRegistered(true);
    if (state === "disposing" || state === "disposed") {
      fail("Learning Engine बंद होने के दौरान Module Registration रोका गया।", "LEARNING_ENGINE_DISPOSED");
    }
  }

  function registerModules() {
    registerOne({
      id: BRAIN_LEARNING_READER_ID_PART2,
      title: "Local Learning Candidate Reader",
      version: BRAIN_LEARNING_VERSION_PART2,
      risk: "medium",
      capabilities: ["memory.read"],
      execute: async ({ memory, input, signal }) => {
        if (signal.aborted) fail("Learning Read Task रद्द हुआ।", "TASK_ABORTED");
        if (!memory) fail("Core ने Capability-checked Memory Facade उपलब्ध नहीं कराया।", "MEMORY_FACADE_REQUIRED");
        const records = assertCompleteLearningScan(
          await memory.listRecords({ limit: MAX_RECORDS }), input.operation || "read"
        );
        const candidates = decorateCandidates(records);
        if (input.operation === "get") {
          assertSafeBrainIdPart2(input.candidateId, "Learning Candidate ID");
          return candidates.find(item => item.id === input.candidateId) || null;
        }
        if (input.operation === "observations") {
          const observations = records
            .filter(item => item && item.schema === OBSERVATION_SCHEMA)
            .sort((a, b) => b.createdAt - a.createdAt);
          return Object.freeze({
            total: observations.length,
            results: Object.freeze(observations.slice(0, input.limit || MAX_RESULTS))
          });
        }
        if (input.operation === "list" || input.operation === "search") {
          let found = candidates;
          if (input.operation === "search") {
            const queryTokens = tokenize(input.query);
            found = found.map(record => ({ record, score: scoreCandidate(record, queryTokens) }))
              .filter(item => item.score > 0)
              .sort((a, b) => b.score - a.score || b.record.createdAt - a.record.createdAt)
              .map(item => item.record);
          } else {
            found = found.sort((a, b) => b.createdAt - a.createdAt);
          }
          if (input.status) found = found.filter(item => item.status === input.status);
          if (input.kind) found = found.filter(item => item.kind === input.kind);
          return Object.freeze({ total: found.length, results: Object.freeze(found.slice(0, input.limit || MAX_RESULTS)) });
        }
        fail("अज्ञात Learning Read Operation है।", "UNKNOWN_LEARNING_OPERATION");
      }
    }, value => { readerRegistered = value; });

    registerOne({
      id: BRAIN_LEARNING_WRITER_ID_PART2,
      title: "User-Approved Local Learning Candidate Writer",
      version: BRAIN_LEARNING_VERSION_PART2,
      risk: "high",
      capabilities: ["memory.read", "memory.write"],
      execute: async ({ memory, input, signal }) => {
        assertTaskActive(signal);
        if (!memory) fail("Core ने Capability-checked Memory Facade उपलब्ध नहीं कराया।", "MEMORY_FACADE_REQUIRED");
        consumeApproval(input.approvalId);
        if (input.operation === "propose") {
          const normalized = normalizeCandidateInput(input.candidate);
          return withLearningWriteLock(host, "candidate-store", signal, async () => {
            assertTaskActive(signal);
            const all = assertCompleteLearningScan(
              await memory.listRecords({ limit: MAX_RECORDS }), "candidate proposal"
            );
            assertTaskActive(signal);
            const candidates = all.filter(item => item && item.schema === CANDIDATE_SCHEMA);
            if (candidates.length >= MAX_RECORDS) fail("Learning Candidate storage सीमा पूरी हो गई।", "LEARNING_STORAGE_LIMIT");
            const validation = validateCandidate(normalized);
            if (validation.status !== "PASSED") {
              fail("Learning Candidate की built-in validation विफल हुई।", "CANDIDATE_VALIDATION_FAILED", validation);
            }
            const now = Date.now();
            const record = {
              schema: CANDIDATE_SCHEMA,
              id: makeId("learning-candidate", host, ++sequence),
              ...normalized,
              validation,
              status: "proposed",
              createdAt: now,
              updatedAt: now,
              provenance: "user-approved-local-learning-proposal",
              activation: "not-activated"
            };
            assertTaskActive(signal);
            await memory.putRecord(record);
            return freezeSafe(record);
          });
        }
        if (input.operation === "review") {
          assertSafeBrainIdPart2(input.candidateId, "Learning Candidate ID");
          if (input.decision !== "accepted" && input.decision !== "rejected") {
            fail("Review Decision accepted या rejected होना चाहिए।", "INVALID_REVIEW_DECISION");
          }
          return withLearningWriteLock(host, "review:" + input.candidateId, signal, async () => {
            assertTaskActive(signal);
            const all = assertCompleteLearningScan(
              await memory.listRecords({ limit: MAX_RECORDS }), "candidate review"
            );
            assertTaskActive(signal);
            const candidate = all.find(item => item && item.schema === CANDIDATE_SCHEMA && item.id === input.candidateId);
            if (!candidate) fail("Review के लिए Learning Candidate नहीं मिला।", "LEARNING_CANDIDATE_NOT_FOUND");
            if (!candidate.validation || candidate.validation.status !== "PASSED" ||
                candidate.validation.failed !== 0) {
              fail("Validation पास किए बिना Candidate को Review नहीं किया जा सकता।", "CANDIDATE_NOT_VALIDATED");
            }
            const reviews = all.filter(item => item && item.schema === REVIEW_SCHEMA &&
              item.targetId === candidate.id);
            if (reviews.length) fail("इस Candidate का Review पहले ही दर्ज है।", "LEARNING_ALREADY_REVIEWED");
            const review = {
              schema: REVIEW_SCHEMA,
              id: makeId("learning-review", host, ++sequence),
              targetId: candidate.id,
              decision: input.decision,
              note: input.note || "",
              candidateVersion: candidate.afterVersion,
              rollbackTarget: candidate.rollbackTarget,
              createdAt: Date.now(),
              provenance: "user-approved-learning-review",
              activation: "not-activated"
            };
            assertTaskActive(signal);
            await memory.putRecord(review);
            return freezeSafe(review);
          });
        }
        fail("अज्ञात Learning Write Operation है।", "UNKNOWN_LEARNING_OPERATION");
      }
    }, value => { writerRegistered = value; });

    registerOne({
      id: BRAIN_LEARNING_OBSERVER_ID_PART2,
      title: "Opt-in Local Task Outcome Experience Observer",
      version: BRAIN_LEARNING_VERSION_PART2,
      risk: "high",
      capabilities: ["memory.read", "memory.write"],
      execute: async ({ memory, input, signal }) => {
        assertTaskActive(signal);
        if (!memory) fail("Core ने Capability-checked Memory Facade उपलब्ध नहीं कराया।", "MEMORY_FACADE_REQUIRED");
        if (!input || typeof input !== "object" || Array.isArray(input) ||
            input.operation !== "observe" ||
            Object.keys(input).some(key => key !== "operation" && key !== "observation")) {
          fail("Automatic Learning Observation Input अमान्य है।", "INVALID_LEARNING_OBSERVATION");
        }
        const observation = input.observation;
        if (!observation || typeof observation !== "object" || Array.isArray(observation) ||
            Object.keys(observation).some(key => ![
              "event", "taskId", "moduleId", "outcome", "startedAt", "completedAt",
              "durationMs", "errorCode"
            ].includes(key)) ||
            !["completed", "failed", "cancelled"].includes(observation.outcome) ||
            typeof observation.taskId !== "string" ||
            typeof observation.moduleId !== "string" ||
            !Number.isFinite(observation.startedAt) ||
            !Number.isFinite(observation.completedAt) ||
            !Number.isFinite(observation.durationMs) ||
            observation.durationMs < 0 ||
            (observation.errorCode !== null &&
              (typeof observation.errorCode !== "string" || observation.errorCode.length > 100))) {
          fail("Automatic Learning Observation का schema अमान्य है।", "INVALID_LEARNING_OBSERVATION");
        }
        assertSafeBrainIdPart2(observation.taskId, "Observed Task ID");
        assertSafeBrainIdPart2(observation.moduleId, "Observed Module ID");
        return withLearningWriteLock(host, "automatic-observations", signal, async () => {
          assertTaskActive(signal);
          const records = assertCompleteLearningScan(
            await memory.listRecords({ limit: MAX_RECORDS }), "automatic observation"
          );
          assertTaskActive(signal);
          const savedCount = records.filter(item => item && item.schema === OBSERVATION_SCHEMA).length;
          if (savedCount >= MAX_AUTOMATIC_OBSERVATIONS) {
            return Object.freeze({ stored: false, reason: "observation-limit-reached", total: savedCount });
          }
          const record = {
            schema: OBSERVATION_SCHEMA,
            id: makeId("learning-observation", host, ++sequence),
            event: observation.event,
            taskId: observation.taskId,
            moduleId: observation.moduleId,
            outcome: observation.outcome,
            startedAt: observation.startedAt,
            completedAt: observation.completedAt,
            durationMs: observation.durationMs,
            errorCode: observation.errorCode,
            createdAt: Date.now(),
            provenance: "explicit-opt-in-local-core-task-observation",
            activation: "observation-only"
          };
          assertTaskActive(signal);
          await memory.putRecord(record);
          automaticObservationCount += 1;
          return Object.freeze({ stored: true, id: record.id, total: savedCount + 1 });
        });
      }
    }, value => { observerRegistered = value; });
  }

  async function initialize() {
    if (state === "disposed" || state === "disposing") {
      fail("Learning Engine बंद हो चुका है।", "LEARNING_ENGINE_DISPOSED");
    }
    if (state === "ready") return diagnostics();
    if (initializePromise) return initializePromise;
    state = "initializing";
    const task = Promise.resolve().then(async () => {
      try {
        if (state === "disposing" || state === "disposed") {
          fail("Learning Engine बंद होने के दौरान Initialize रोका गया।", "LEARNING_ENGINE_DISPOSED");
        }
        if (core.getStatus()?.state !== "ready") {
          fail("पहले Central Brain Core Initialize करना आवश्यक है।", "CORE_NOT_READY");
        }
        registerModules();
        if (state === "disposing" || state === "disposed") {
          fail("Learning Engine बंद होने के दौरान Initialize रोका गया।", "LEARNING_ENGINE_DISPOSED");
        }
        state = "ready";
        return diagnostics();
      } catch (error) {
        if (observerRegistered) {
          try { core.unregisterModule(BRAIN_LEARNING_OBSERVER_ID_PART2); } catch (_) {}
          observerRegistered = false;
        }
        if (writerRegistered) {
          try { core.unregisterModule(BRAIN_LEARNING_WRITER_ID_PART2); } catch (_) {}
          writerRegistered = false;
        }
        if (readerRegistered) {
          try { core.unregisterModule(BRAIN_LEARNING_READER_ID_PART2); } catch (_) {}
          readerRegistered = false;
        }
        if (state !== "disposing" && state !== "disposed") state = "failed";
        initializePromise = null;
        if (error instanceof BrainLearningErrorPart2) throw error;
        throw new BrainLearningErrorPart2("Learning Module Registration विफल हुआ।", "LEARNING_INIT_FAILED", null, error);
      }
    });
    // Publish the Promise before registration emits synchronously to App listeners.
    initializePromise = task;
    return task;
  }

  function requestPermissions(event, options = {}) {
    assertReady();
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      fail("Learning Permission विकल्प साधारण Object होने चाहिए।", "INVALID_PERMISSION_OPTIONS");
    }
    const safe = cloneSafeJsonPart2(options);
    if (Object.keys(safe).some(key => key !== "read" && key !== "write") ||
        (safe.read !== undefined && typeof safe.read !== "boolean") ||
        (safe.write !== undefined && typeof safe.write !== "boolean")) {
      fail("Learning Permission में केवल boolean read/write स्वीकार्य हैं।", "INVALID_PERMISSION_OPTIONS");
    }
    const requested = [];
    // The Learning Writer reads existing candidates before proposing and
    // reads the target candidate before recording a review. A write grant
    // therefore also requires the memory.read capability.
    if (safe.read !== false || safe.write === true) requested.push("memory.read");
    if (safe.write === true) requested.push("memory.write");
    if (!requested.length) fail("कम-से-कम एक Learning Permission चुनना आवश्यक है।", "EMPTY_PERMISSION_REQUEST");
    return core.requestCapabilities([...new Set(requested)], event);
  }

  async function proposeCandidate(input, approval) {
    const normalized = normalizeCandidateInput(input);
    return run(BRAIN_LEARNING_WRITER_ID_PART2, "propose", {
      candidate: normalized,
      approvalId: approval && approval.id
    });
  }

  async function reviewCandidate(candidateId, decision, approval, note = "") {
    assertReady();
    assertSafeBrainIdPart2(candidateId, "Learning Candidate ID");
    if (typeof note !== "string" || note.length > MAX_NOTE) {
      fail("Review Note 1200 वर्णों से अधिक नहीं हो सकता।", "INVALID_REVIEW_NOTE");
    }
    return run(BRAIN_LEARNING_WRITER_ID_PART2, "review", {
      candidateId,
      decision,
      note: note.normalize("NFC").trim(),
      approvalId: approval && approval.id
    });
  }

  async function getCandidate(candidateId) {
    assertSafeBrainIdPart2(candidateId, "Learning Candidate ID");
    return run(BRAIN_LEARNING_READER_ID_PART2, "get", { candidateId });
  }

  async function flushAutomaticLearning() {
    assertReady();
    while (automaticObservationPromises.size) {
      await Promise.allSettled([...automaticObservationPromises]);
    }
    return diagnostics();
  }

  async function listAutomaticObservations(options = {}) {
    assertReady();
    await flushAutomaticLearning();
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      fail("Automatic Learning List विकल्प साधारण Object होने चाहिए।", "INVALID_OBSERVATION_OPTIONS");
    }
    const safe = cloneSafeJsonPart2(options);
    if (Object.keys(safe).some(key => key !== "limit")) {
      fail("Automatic Learning List में केवल limit स्वीकार्य है।", "INVALID_OBSERVATION_OPTIONS");
    }
    const limit = safe.limit === undefined ? MAX_RESULTS : safe.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      fail("Automatic Learning List limit 1 से 100 के बीच होना चाहिए।", "INVALID_LEARNING_LIMIT");
    }
    return run(BRAIN_LEARNING_READER_ID_PART2, "observations", { limit });
  }

  function isTrustedLearningGesture(event) {
    return Boolean(EventConstructor && event instanceof EventConstructor &&
      event.isTrusted === true && ["click", "pointerup", "keydown"].includes(event.type));
  }

  function isInternalLearningTask(moduleId) {
    return typeof moduleId === "string" && moduleId.startsWith("learning.");
  }

  function recordAutomaticTaskStart(detail) {
    if (!automaticLearningEnabled || !detail || typeof detail !== "object" ||
        typeof detail.taskId !== "string" || typeof detail.moduleId !== "string" ||
        isInternalLearningTask(detail.moduleId)) return;
    try {
      assertSafeBrainIdPart2(detail.taskId, "Observed Task ID");
      assertSafeBrainIdPart2(detail.moduleId, "Observed Module ID");
      const startedAt = Number.isFinite(detail.startedAt) ? detail.startedAt : Date.now();
      automaticTaskStarts.set(detail.taskId, { moduleId: detail.moduleId, startedAt });
      while (automaticTaskStarts.size > MAX_AUTOMATIC_OBSERVATIONS) {
        automaticTaskStarts.delete(automaticTaskStarts.keys().next().value);
      }
    } catch (error) {
      automaticLearningLastError = error && error.code || "INVALID_TASK_START_EVENT";
    }
  }

  function enqueueAutomaticTaskOutcome(outcome, detail) {
    if (!automaticLearningEnabled || !detail || typeof detail !== "object" ||
        typeof detail.taskId !== "string" || typeof detail.moduleId !== "string" ||
        isInternalLearningTask(detail.moduleId)) return;
    try {
      assertSafeBrainIdPart2(detail.taskId, "Observed Task ID");
      assertSafeBrainIdPart2(detail.moduleId, "Observed Module ID");
      const started = automaticTaskStarts.get(detail.taskId);
      automaticTaskStarts.delete(detail.taskId);
      const startedAt = Number.isFinite(detail.startedAt)
        ? detail.startedAt
        : started && started.startedAt;
      const completedAt = Number.isFinite(detail.completedAt) ? detail.completedAt : Date.now();
      const errorCode = detail.error && typeof detail.error.code === "string" &&
        /^[a-z0-9._-]{1,100}$/i.test(detail.error.code)
        ? detail.error.code
        : null;
      const observation = {
        event: "brain:task-" + outcome,
        taskId: detail.taskId,
        moduleId: detail.moduleId,
        outcome,
        startedAt: Number.isFinite(startedAt) ? startedAt : completedAt,
        completedAt,
        durationMs: Number.isFinite(startedAt) ? Math.max(0, completedAt - startedAt) : 0,
        errorCode
      };
      const observationPromise = run(
        BRAIN_LEARNING_OBSERVER_ID_PART2, "observe", { observation }
      );
      automaticObservationPromises.add(observationPromise);
      observationPromise
        .catch(error => {
          automaticLearningLastError = error && error.code || "AUTOMATIC_OBSERVATION_FAILED";
        })
        .finally(() => automaticObservationPromises.delete(observationPromise));
    } catch (error) {
      automaticLearningLastError = error && error.code || "INVALID_TASK_OUTCOME_EVENT";
    }
  }

  async function enableAutomaticLearning(event) {
    assertReady();
    if (automaticLearningEnabled) return diagnostics();
    if (!isTrustedLearningGesture(event)) {
      fail("स्वचालित Learning चालू करने के लिए App में वास्तविक User Gesture आवश्यक है।",
        "USER_GESTURE_REQUIRED");
    }
    if (!core.app || typeof core.app.on !== "function") {
      fail("Central Core का Main App Event Bridge उपलब्ध नहीं है।", "CORE_EVENT_BRIDGE_REQUIRED");
    }
    const grant = await Promise.resolve(core.requestCapabilities(["memory.read", "memory.write"], event));
    if (!Array.isArray(grant) ||
        !grant.includes("memory.read") || !grant.includes("memory.write")) {
      fail("स्वचालित Learning के लिए स्थानीय Memory Read/Write अनुमति आवश्यक है।", "CAPABILITY_DENIED");
    }
    const subscriptions = [];
    try {
      subscriptions.push(core.app.on("brain:task-started", detail => recordAutomaticTaskStart(detail)));
      subscriptions.push(core.app.on("brain:task-completed", detail => enqueueAutomaticTaskOutcome("completed", detail)));
      subscriptions.push(core.app.on("brain:task-failed", detail => enqueueAutomaticTaskOutcome("failed", detail)));
      subscriptions.push(core.app.on("brain:task-cancelled", detail => enqueueAutomaticTaskOutcome("cancelled", detail)));
      if (subscriptions.some(unsubscribe => typeof unsubscribe !== "function")) {
        fail("Main App ने Automatic Learning Event Unsubscribe contract पूरा नहीं किया।",
          "EVENT_UNSUBSCRIBE_UNAVAILABLE");
      }
      automaticUnsubscribers.push(...subscriptions);
      automaticLearningEnabled = true;
      automaticLearningLastError = null;
      return diagnostics();
    } catch (error) {
      for (const unsubscribe of subscriptions) {
        if (typeof unsubscribe === "function") {
          try { unsubscribe(); } catch (_) {}
        }
      }
      throw error;
    }
  }

  async function disableAutomaticLearning() {
    if (!automaticLearningEnabled && automaticUnsubscribers.length === 0) return diagnostics();
    automaticLearningEnabled = false;
    for (const unsubscribe of automaticUnsubscribers.splice(0)) {
      try { unsubscribe(); } catch (_) {}
    }
    automaticTaskStarts.clear();
    const pendingIds = [...automaticTaskIds];
    for (const id of pendingIds) {
      try { core.cancelTask(id, "automatic-learning-disabled"); } catch (_) {}
    }
    const pending = pendingIds.map(id => activeTasks.get(id)).filter(Boolean);
    if (pending.length) await Promise.allSettled(pending);
    await flushAutomaticLearning();
    automaticTaskIds.clear();
    return diagnostics();
  }

  async function listCandidates(options = {}) {
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      fail("Learning List options साधारण Object होने चाहिए।", "INVALID_LIST_OPTIONS");
    }
    const safe = cloneSafeJsonPart2(options);
    if (Object.keys(safe).some(key => !["limit", "status", "kind"].includes(key))) {
      fail("Learning List में केवल limit/status/kind स्वीकार्य हैं।", "INVALID_LIST_OPTIONS");
    }
    const limit = safe.limit === undefined ? MAX_RESULTS : safe.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      fail("Learning List limit 1 से 100 के बीच होना चाहिए।", "INVALID_LEARNING_LIMIT");
    }
    if (safe.status !== undefined && !["proposed", "accepted", "rejected"].includes(safe.status)) {
      fail("Learning status अमान्य है।", "INVALID_LEARNING_STATUS");
    }
    if (safe.kind !== undefined && !CANDIDATE_KINDS.has(safe.kind)) {
      fail("Learning kind अमान्य है।", "INVALID_CANDIDATE_KIND");
    }
    return run(BRAIN_LEARNING_READER_ID_PART2, "list", { ...safe, limit });
  }

  async function searchCandidates(query, options = {}) {
    if (typeof query !== "string" || !query.trim() || query.trim().length > 200) {
      fail("Learning Search Query 1 से 200 वर्णों का होना चाहिए।", "INVALID_SEARCH_QUERY");
    }
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      fail("Learning Search options साधारण Object होने चाहिए।", "INVALID_SEARCH_OPTIONS");
    }
    const safe = cloneSafeJsonPart2(options);
    if (Object.keys(safe).some(key => !["limit", "status", "kind"].includes(key))) {
      fail("Learning Search में केवल limit/status/kind स्वीकार्य हैं।", "INVALID_SEARCH_OPTIONS");
    }
    const limit = safe.limit === undefined ? MAX_RESULTS : safe.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
      fail("Learning Search limit 1 से 100 के बीच होना चाहिए।", "INVALID_LEARNING_LIMIT");
    }
    if (safe.status !== undefined && !["proposed", "accepted", "rejected"].includes(safe.status)) {
      fail("Learning status अमान्य है।", "INVALID_LEARNING_STATUS");
    }
    if (safe.kind !== undefined && !CANDIDATE_KINDS.has(safe.kind)) {
      fail("Learning kind अमान्य है।", "INVALID_CANDIDATE_KIND");
    }
    return run(BRAIN_LEARNING_READER_ID_PART2, "search", {
      query: query.trim().normalize("NFC"),
      ...safe,
      limit
    });
  }

  async function cancelActiveTasks(reason = "learning-engine-paused") {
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
      version: BRAIN_LEARNING_VERSION_PART2,
      state,
      initialized: state === "ready",
      architecture: "controlled-local-candidate-learning",
      candidateKinds: Object.freeze(["experience", "symbolic-rule", "neural-training"]),
      storage: "through-core-capability-checked-memory-facade",
      persistence: "local-integration-storage",
      networkAccess: "none",
      executablePayloads: "rejected",
      automaticCoreMutation: false,
      automaticSourceMutation: false,
      automaticModelWeightTraining: false,
      neuralTraining: "approved-dataset-candidates-only; delegated-to-model-runtime",
      modelRuntime: "not-installed",
      activation: "not-installed",
      reviewModel: "append-only-user-approval",
      rollback: "required-target-recorded; activation-managed-by-runtime",
      approvalTtlMs: APPROVAL_TTL_MS,
      maxExamples: MAX_EXAMPLES,
      maxStorageScanRecords: MAX_RECORDS,
      incompleteScanPolicy: "fail-closed",
      registeredModules: Object.freeze({
        reader: readerRegistered,
        proposer: writerRegistered,
        observer: observerRegistered
      }),
      automaticExperienceLearning: automaticLearningEnabled ? "active" : "disabled",
      automaticExperienceCapture: "local-core-task-outcomes-only",
      automaticObservationCount,
      automaticObservationLimit: MAX_AUTOMATIC_OBSERVATIONS,
      automaticObservationLastError: automaticLearningLastError,
      automaticPendingObservationCount: automaticObservationPromises.size,
      automaticRuleActivation: "approval-required",
      activeTaskCount: activeTasks.size,
      coreState: core.getStatus().state
    });
  }

  function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return Promise.resolve(false);
    state = "disposing";
    const pendingInitialization = initializePromise;
    const pending = [...activeTasks.entries()];
    let resolveDispose;
    let rejectDispose;
    disposePromise = new Promise((resolve, reject) => {
      resolveDispose = resolve;
      rejectDispose = reject;
    });
    // Abort tracked tasks synchronously before waiting for registration or
    // task-start microtasks to continue.
    const disposal = (async () => {
      automaticLearningEnabled = false;
      for (const unsubscribe of automaticUnsubscribers.splice(0)) {
        try { unsubscribe(); } catch (_) {}
      }
      automaticTaskStarts.clear();
      approvals.clear();
      try {
        for (const [id] of pending) {
          try { core.cancelTask(id, "learning-engine-disposed"); } catch (_) {}
        }
        if (pendingInitialization) {
          try { await pendingInitialization; } catch (_) {}
        }
        if (pending.length) {
          await Promise.allSettled(pending.map(([, completion]) => completion));
        }
        if (observerRegistered) {
          try { core.unregisterModule(BRAIN_LEARNING_OBSERVER_ID_PART2); } catch (_) {}
          observerRegistered = false;
        }
        if (writerRegistered) {
          try { core.unregisterModule(BRAIN_LEARNING_WRITER_ID_PART2); } catch (_) {}
          writerRegistered = false;
        }
        if (readerRegistered) {
          try { core.unregisterModule(BRAIN_LEARNING_READER_ID_PART2); } catch (_) {}
          readerRegistered = false;
        }
        return true;
      } finally {
        approvals.clear();
        activeTasks.clear();
        state = "disposed";
      }
    })();
    disposal.then(resolveDispose, rejectDispose);
    return disposePromise;
  }

  return Object.freeze({
    version: BRAIN_LEARNING_VERSION_PART2,
    initialize,
    requestPermissions,
    issueWriteApproval,
    enableAutomaticLearning,
    disableAutomaticLearning,
    flushAutomaticLearning,
    listAutomaticObservations,
    proposeCandidate,
    reviewCandidate,
    getCandidate,
    listCandidates,
    searchCandidates,
    cancelActiveTasks,
    diagnostics,
    dispose
  });
}

function createLearningTestCore(options = {}) {
  const modules = new Map();
  const records = new Map();
  const grants = new Set();
  const tasks = new Map();
  const listeners = new Map();
  const testHooks = { beforeListRecords: null };
  const hooks = options.hooks && typeof options.hooks === "object" ? options.hooks : {};
  const app = {
    on(name, callback) {
      if (typeof callback !== "function") fail("invalid test event callback", "INVALID_EVENT_CALLBACK");
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
      return () => listeners.get(name)?.delete(callback);
    },
    emit(name, detail) {
      for (const callback of [...(listeners.get(name) || [])]) callback(detail, null);
      return true;
    }
  };
  return {
    app,
    modules,
    records,
    grants,
    testHooks,
    getStatus: () => ({ state: "ready" }),
    registerModule(descriptor) {
      if (modules.has(descriptor.id)) fail("duplicate test module", "DUPLICATE_MODULE");
      modules.set(descriptor.id, descriptor);
      if (typeof hooks.afterRegisterModule === "function") {
        hooks.afterRegisterModule({ moduleId: descriptor.id, descriptor });
      }
      return { id: descriptor.id };
    },
    unregisterModule(id) { return modules.delete(id); },
    requestCapabilities(capabilities) {
      for (const capability of capabilities) grants.add(capability);
      return capabilities.slice();
    },
    cancelTask(taskId, reason = "cancelled") {
      const controller = tasks.get(taskId);
      if (!controller) return false;
      if (!controller.signal.aborted) controller.abort(String(reason));
      return true;
    },
    async runTask(moduleId, input, options) {
      const module = modules.get(moduleId);
      if (!module) fail("test module missing", "MODULE_NOT_REGISTERED");
      const missing = module.capabilities.filter(capability => !grants.has(capability));
      if (missing.length) fail("test capability denied", "CAPABILITY_REQUIRED", { missingCapabilities: missing });
      const controller = new AbortController();
      tasks.set(options.id, controller);
      try {
        if (typeof hooks.onTaskStarted === "function") {
          hooks.onTaskStarted({ taskId: options.id, moduleId, startedAt: Date.now() });
        }
        if (controller.signal.aborted) fail("test task cancelled before executor start", "TASK_ABORTED");
        const memory = {
          async getRecord(id) {
            return records.has(id) ? freezeSafe(records.get(id)) : null;
          },
          async listRecords(options = {}) {
            if (typeof testHooks.beforeListRecords === "function") {
              await testHooks.beforeListRecords(options, controller.signal);
            }
            return [...records.values()].slice(0, options.limit || MAX_RECORDS).map(freezeSafe);
          },
          async putRecord(record) {
            if (!record || typeof record.id !== "string") fail("invalid test record", "INVALID_RECORD");
            if (records.has(record.id)) fail("duplicate test record", "STORAGE_KEY_CONFLICT");
            records.set(record.id, cloneSafeJsonPart2(record));
            return true;
          }
        };
        const output = await module.execute({
          taskId: options.id,
          module: { id: moduleId },
          input: freezeSafe(input),
          signal: controller.signal,
          memory
        });
        if (controller.signal.aborted) fail("test task aborted", "TASK_ABORTED");
        return { taskId: options.id, status: "completed", output: freezeSafe(output) };
      } finally {
        tasks.delete(options.id);
      }
    }
  };
}

class LearningTestEventPart2 {
  constructor(type) {
    this.type = type;
    this.isTrusted = true;
  }
}

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push({
    id, passed: Boolean(passed), ...(message ? { message } : {})
  });
  const fakeCore = createLearningTestCore();
  const host = {
    Event: LearningTestEventPart2,
    Date,
    Math,
    crypto: { randomUUID: () => "01234567-89ab-cdef-0123-456789abcdef" }
  };
  let engine = null;
  try {
    let contractRejected = false;
    try { createBrainLearningEnginePart2({ core: {} }); }
    catch (error) { contractRejected = error.code === "CORE_CONTRACT_REQUIRED"; }
    check("learning-engine-requires-central-core-contract", contractRejected);

    engine = createBrainLearningEnginePart2({ core: fakeCore, host });
    const notReadyCore = { ...fakeCore, getStatus: () => ({ state: "new" }) };
    let notReadyRejected = false;
    try { await createBrainLearningEnginePart2({ core: notReadyCore, host }).initialize(); }
    catch (error) { notReadyRejected = error.code === "CORE_NOT_READY"; }
    check("learning-engine-requires-ready-central-core", notReadyRejected);

    await engine.initialize();
    check("reader-proposer-and-observer-registered-under-central-core",
      engine.diagnostics().registeredModules.reader &&
      engine.diagnostics().registeredModules.proposer &&
      engine.diagnostics().registeredModules.observer);
    check("automatic-experience-learning-is-opt-in-by-default",
      engine.diagnostics().automaticExperienceLearning === "disabled" &&
      engine.diagnostics().automaticRuleActivation === "approval-required");

    let registrationEngine = null;
    let registrationDisposePromise = null;
    let registrationTriggered = false;
    const registrationCore = createLearningTestCore({ hooks: {
      afterRegisterModule() {
        if (!registrationTriggered) {
          registrationTriggered = true;
          registrationDisposePromise = registrationEngine.dispose();
        }
      }
    }});
    registrationEngine = createBrainLearningEnginePart2({ core: registrationCore, host });
    const registrationOutcome = await registrationEngine.initialize().then(
      () => "ready",
      error => error && error.code ? error.code : "failed"
    );
    if (registrationDisposePromise) await registrationDisposePromise;
    check("dispose-during-module-registration-does-not-resurrect-learning-engine",
      registrationTriggered &&
      registrationOutcome === "LEARNING_ENGINE_DISPOSED" &&
      registrationEngine.diagnostics().state === "disposed" &&
      registrationCore.modules.size === 0);
    await registrationEngine.dispose();

    let forgedGestureRejected = false;
    try { engine.issueWriteApproval({ type: "click", isTrusted: true }); }
    catch (error) { forgedGestureRejected = error.code === "USER_GESTURE_REQUIRED"; }
    check("forged-user-gesture-rejected", forgedGestureRejected);

    let defaultDenied = false;
    try { await engine.listCandidates(); }
    catch (error) { defaultDenied = error.code === "CAPABILITY_REQUIRED"; }
    check("learning-read-is-default-deny", defaultDenied);

    const event = new LearningTestEventPart2("click");
    engine.requestPermissions(event, { read: true, write: false });
    const experience = {
      kind: "experience",
      title: "स्पष्ट उत्तर-प्राथमिकता उदाहरण",
      reason: "उपयोगकर्ता के स्वीकृत फीडबैक से उत्तर-प्राथमिकता का प्रस्ताव तैयार करना।",
      evidence: [{
        type: "user-feedback",
        description: "उत्तर में पहले सीधा निष्कर्ष देने का स्पष्ट फीडबैक।",
        sourceRef: "feedback-example-01"
      }],
      beforeVersion: "1.0.0",
      afterVersion: "1.0.1",
      rollbackTarget: "1.0.0",
      testPlan: ["पुराने स्वीकृत उदाहरणों पर regression परीक्षण।"]
    };

    let readOnlyWriteDenied = false;
    try {
      await engine.proposeCandidate(experience, engine.issueWriteApproval(event));
    } catch (error) { readOnlyWriteDenied = error.code === "CAPABILITY_REQUIRED"; }
    check("read-only-permission-cannot-write-learning-candidate", readOnlyWriteDenied);

    let invalidVersionRejected = false;
    try {
      normalizeCandidateInput({ ...experience, afterVersion: "1.0.0" });
    } catch (error) { invalidVersionRejected = error.code === "NON_INCREASING_VERSION"; }
    check("non-increasing-version-rejected", invalidVersionRejected);

    let rollbackRejected = false;
    try {
      normalizeCandidateInput({ ...experience, rollbackTarget: "0.9.0" });
    } catch (error) { rollbackRejected = error.code === "INVALID_ROLLBACK_TARGET"; }
    check("rollback-target-must-match-before-version", rollbackRejected);

    let credentialRejected = false;
    try {
      normalizeCandidateInput({ ...experience, evidence: [{ type: "manual-review", description: "ok", apiKey: "secret" }] });
    } catch (error) { credentialRejected = error.code === "SECRET_FIELD_REJECTED"; }
    check("credential-shaped-data-rejected", credentialRejected);

    const writeOnlyRequest = engine.requestPermissions(event, { read: false, write: true });
    check("learning-write-permission-includes-required-read-dependency",
      writeOnlyRequest.includes("memory.read") && writeOnlyRequest.includes("memory.write"));

    for (let index = 0; index < MAX_RECORDS; index += 1) {
      const record = {
        schema: "swar-sadhika.learning-test-noise",
        id: "learning-scan-noise-" + index,
        createdAt: index
      };
      fakeCore.records.set(record.id, record);
    }
    let saturatedListRejected = false;
    try { await engine.listCandidates(); }
    catch (error) {
      saturatedListRejected = error.code === "LEARNING_SCAN_INCOMPLETE" &&
        error.details?.operation === "list";
    }
    let saturatedSearchRejected = false;
    try { await engine.searchCandidates("intent"); }
    catch (error) {
      saturatedSearchRejected = error.code === "LEARNING_SCAN_INCOMPLETE" &&
        error.details?.operation === "search";
    }
    let saturatedGetRejected = false;
    try { await engine.getCandidate("learning-candidate-saturated-target"); }
    catch (error) {
      saturatedGetRejected = error.code === "LEARNING_SCAN_INCOMPLETE" &&
        error.details?.operation === "get";
    }
    let saturatedProposalRejected = false;
    try {
      await engine.proposeCandidate(experience, engine.issueWriteApproval(event));
    } catch (error) {
      saturatedProposalRejected = error.code === "LEARNING_SCAN_INCOMPLETE" &&
        error.details?.operation === "candidate proposal";
    }
    let saturatedReviewRejected = false;
    try {
      await engine.reviewCandidate(
        "learning-candidate-saturated-target",
        "accepted",
        engine.issueWriteApproval(event)
      );
    } catch (error) {
      saturatedReviewRejected = error.code === "LEARNING_SCAN_INCOMPLETE" &&
        error.details?.operation === "candidate review";
    }
    check("bounded-learning-scans-fail-closed-at-storage-limit",
      saturatedListRejected && saturatedSearchRejected && saturatedGetRejected &&
      saturatedProposalRejected && saturatedReviewRejected &&
      fakeCore.records.size === MAX_RECORDS);
    fakeCore.records.clear();

    const proposalApproval = engine.issueWriteApproval(event);
    const proposal = await engine.proposeCandidate(experience, proposalApproval);
    check("experience-candidate-is-persisted-as-proposed",
      proposal.schema === CANDIDATE_SCHEMA && proposal.status === "proposed" &&
      proposal.activation === "not-activated" && fakeCore.records.has(proposal.id));

    let approvalReuseRejected = false;
    try { await engine.proposeCandidate(experience, proposalApproval); }
    catch (error) { approvalReuseRejected = error.code === "APPROVAL_INVALID"; }
    check("learning-approval-is-single-use", approvalReuseRejected);

    const fetched = await engine.getCandidate(proposal.id);
    check("candidate-roundtrip-through-core-memory-facade",
      fetched && fetched.id === proposal.id && fetched.status === "proposed");

    const neuralCandidate = {
      kind: "neural-training",
      title: "Hindi intent classifier training set",
      reason: "स्थानीय Neural Runtime को supervised intent examples देने का प्रस्ताव।",
      evidence: [{
        type: "approved-example",
        description: "दो स्वीकृत और अलग intent labels वाले उदाहरण।",
        sourceRef: "approved-training-corpus-01"
      }],
      modelTarget: "intent-classifier",
      examples: [
        { input: "नमस्ते", expectedOutput: "greeting", language: "hi" },
        { input: "मीडिया इंडेक्स खोलो", expectedOutput: "navigate", language: "hi" }
      ],
      beforeVersion: "0.1.0",
      afterVersion: "0.1.1",
      rollbackTarget: "0.1.0",
      testPlan: ["Held-out intent examples पर accuracy जाँचना।"]
    };
    const neuralProposal = await engine.proposeCandidate(
      neuralCandidate, engine.issueWriteApproval(event)
    );
    check("neural-training-is-stored-as-reviewed-data-not-weights",
      neuralProposal.kind === "neural-training" &&
      neuralProposal.examples.length === 2 &&
      neuralProposal.activation === "not-activated" &&
      engine.diagnostics().automaticModelWeightTraining === false);

    let resumeCancelledRead = null;
    let markCancelledReadStarted = null;
    const cancelledReadStarted = new Promise(resolve => { markCancelledReadStarted = resolve; });
    fakeCore.testHooks.beforeListRecords = () => new Promise(resolve => {
      resumeCancelledRead = resolve;
      markCancelledReadStarted();
    });
    const cancelledCandidateTitle = "Cancellation guard regression candidate";
    const pendingCancelledWrite = engine.proposeCandidate(
      { ...experience, title: cancelledCandidateTitle },
      engine.issueWriteApproval(event)
    );
    const cancellationObserved = pendingCancelledWrite.then(
      () => false,
      error => error && error.code === "TASK_ABORTED"
    );
    await cancelledReadStarted;
    const cancellationCountPromise = engine.cancelActiveTasks("learning-self-test-cancel");
    resumeCancelledRead();
    const cancellationCount = await cancellationCountPromise;
    const cancellationRejectedWrite = await cancellationObserved;
    fakeCore.testHooks.beforeListRecords = null;
    const cancelledCandidatePersisted = [...fakeCore.records.values()].some(
      record => record && record.schema === CANDIDATE_SCHEMA && record.title === cancelledCandidateTitle
    );
    check("cancelled-write-is-stopped-after-pending-storage-read",
      cancellationCount === 1 && cancellationRejectedWrite && !cancelledCandidatePersisted);

    let startEngine = null;
    let startDisposePromise = null;
    let startTriggered = false;
    const startCore = createLearningTestCore({ hooks: {
      onTaskStarted(detail) {
        if (detail.moduleId === BRAIN_LEARNING_WRITER_ID_PART2 && !startTriggered) {
          startTriggered = true;
          startDisposePromise = startEngine.dispose();
        }
      }
    }});
    startEngine = createBrainLearningEnginePart2({ core: startCore, host });
    await startEngine.initialize();
    startEngine.requestPermissions(event, { read: false, write: true });
    const startCandidateTitle = "Reentrant task-start disposal regression";
    const startOutcome = await startEngine.proposeCandidate(
      { ...experience, title: startCandidateTitle },
      startEngine.issueWriteApproval(event)
    ).then(
      () => "completed",
      error => error && error.code ? error.code : "failed"
    );
    if (startDisposePromise) await startDisposePromise;
    const startCandidatePersisted = [...startCore.records.values()].some(
      record => record && record.schema === CANDIDATE_SCHEMA && record.title === startCandidateTitle
    );
    check("dispose-during-synchronous-task-start-cancels-learning-write",
      startTriggered &&
      startOutcome === "TASK_ABORTED" &&
      startEngine.diagnostics().state === "disposed" &&
      startCore.modules.size === 0 &&
      !startCandidatePersisted);
    await startEngine.dispose();

    const reviewAttempts = await Promise.allSettled([
      engine.reviewCandidate(
        proposal.id, "accepted", engine.issueWriteApproval(event), "Candidate प्रस्ताव स्वीकार किया गया।"
      ),
      engine.reviewCandidate(
        proposal.id, "rejected", engine.issueWriteApproval(event), "समकालिक दूसरा Review।"
      )
    ]);
    const reviewRecords = [...fakeCore.records.values()].filter(
      record => record && record.schema === REVIEW_SCHEMA && record.targetId === proposal.id
    );
    const review = reviewAttempts[0].status === "fulfilled" ? reviewAttempts[0].value : null;
    check("concurrent-reviews-are-serialized-to-one-append",
      Boolean(review) && review.decision === "accepted" &&
      reviewAttempts[1].status === "rejected" &&
      reviewAttempts[1].reason && reviewAttempts[1].reason.code === "LEARNING_ALREADY_REVIEWED" &&
      reviewRecords.length === 1);
    check("candidate-review-is-append-only-and-version-bound",
      Boolean(review) &&
      review.schema === REVIEW_SCHEMA &&
      review.targetId === proposal.id &&
      review.candidateVersion === "1.0.1" &&
      review.rollbackTarget === "1.0.0");

    const accepted = await engine.getCandidate(proposal.id);
    check("accepted-review-does-not-claim-activation",
      accepted.status === "accepted" && accepted.activation === "not-activated");

    let duplicateReviewRejected = false;
    try {
      await engine.reviewCandidate(
        proposal.id, "rejected", engine.issueWriteApproval(event)
      );
    } catch (error) { duplicateReviewRejected = error.code === "LEARNING_ALREADY_REVIEWED"; }
    check("candidate-review-cannot-be-overwritten", duplicateReviewRejected);

    const search = await engine.searchCandidates("intent", { kind: "neural-training" });
    check("candidate-search-filters-neural-datasets", search.results.length === 1 &&
      search.results[0].kind === "neural-training");

    const autoCore = createLearningTestCore();
    const autoEngine = createBrainLearningEnginePart2({ core: autoCore, host });
    await autoEngine.initialize();
    const automaticState = await autoEngine.enableAutomaticLearning(event);
    check("automatic-learning-requires-explicit-memory-read-write-consent",
      automaticState.automaticExperienceLearning === "active" &&
      autoCore.grants.has("memory.read") && autoCore.grants.has("memory.write"));
    const startedAt = Date.now() - 25;
    autoCore.app.emit("brain:task-started", {
      taskId: "observed-task-success",
      moduleId: "main-brain.app-status",
      startedAt
    });
    autoCore.app.emit("brain:task-completed", {
      taskId: "observed-task-success",
      moduleId: "main-brain.app-status",
      startedAt,
      completedAt: startedAt + 25
    });
    await autoEngine.flushAutomaticLearning();
    const observations = await autoEngine.listAutomaticObservations({ limit: 10 });
    const storedObservation = observations.results.find(item =>
      item && item.schema === OBSERVATION_SCHEMA &&
      item.taskId === "observed-task-success"
    );
    check("automatic-learning-persists-local-task-outcomes-without-chat-content",
      Boolean(storedObservation) &&
      storedObservation.outcome === "completed" &&
      storedObservation.moduleId === "main-brain.app-status" &&
      storedObservation.durationMs === 25 &&
      !Object.prototype.hasOwnProperty.call(storedObservation, "prompt") &&
      !Object.prototype.hasOwnProperty.call(storedObservation, "content"));
    const countBeforeDisable = observations.total;
    while (autoCore.records.size < MAX_RECORDS) {
      const index = autoCore.records.size;
      const record = {
        schema: "swar-sadhika.learning-test-noise",
        id: "automatic-learning-scan-noise-" + index,
        createdAt: index
      };
      autoCore.records.set(record.id, record);
    }
    const beforeSaturatedObservation = autoEngine.diagnostics().automaticObservationCount;
    const saturatedStartedAt = Date.now();
    autoCore.app.emit("brain:task-started", {
      taskId: "observed-task-with-saturated-memory",
      moduleId: "main-brain.app-status",
      startedAt: saturatedStartedAt
    });
    autoCore.app.emit("brain:task-completed", {
      taskId: "observed-task-with-saturated-memory",
      moduleId: "main-brain.app-status",
      startedAt: saturatedStartedAt,
      completedAt: saturatedStartedAt + 5
    });
    await autoEngine.flushAutomaticLearning();
    const saturatedObservationDiagnostics = autoEngine.diagnostics();
    check("automatic-observation-refuses-incomplete-bounded-storage-scan",
      saturatedObservationDiagnostics.automaticObservationLastError === "LEARNING_SCAN_INCOMPLETE" &&
      saturatedObservationDiagnostics.automaticObservationCount === beforeSaturatedObservation);
    await autoEngine.disableAutomaticLearning();
    check("automatic-learning-can-be-disabled-and-unsubscribes",
      autoEngine.diagnostics().automaticExperienceLearning === "disabled");
    autoCore.app.emit("brain:task-started", {
      taskId: "observed-task-after-disable",
      moduleId: "main-brain.app-status",
      startedAt: Date.now()
    });
    autoCore.app.emit("brain:task-completed", {
      taskId: "observed-task-after-disable",
      moduleId: "main-brain.app-status",
      startedAt: Date.now() - 1,
      completedAt: Date.now()
    });
    await autoEngine.flushAutomaticLearning();
    const afterDisable = await autoEngine.listAutomaticObservations({ limit: 10 });
    check("disabled-automatic-learning-stops-future-observation-writes",
      afterDisable.total === countBeforeDisable);
    check("automatic-observation-never-activates-rules-or-model-weights",
      autoEngine.diagnostics().automaticRuleActivation === "approval-required" &&
      autoEngine.diagnostics().automaticModelWeightTraining === false &&
      afterDisable.results.every(item => item.activation === "observation-only"));
    await autoEngine.dispose();

    const diagnostics = engine.diagnostics();
    check("diagnostics-distinguish-learning-from-neural-weight-training",
      diagnostics.neuralTraining.includes("approved-dataset-candidates-only") &&
      diagnostics.activation === "not-installed");

    await engine.dispose();
    await engine.dispose();
    check("dispose-unregisters-learning-modules-and-is-idempotent",
      engine.diagnostics().state === "disposed" && fakeCore.modules.size === 0);
  } catch (error) {
    checks.push({
      id: "learning-engine-self-test-unexpected-error",
      passed: false,
      message: error && error.message ? error.message : String(error)
    });
  } finally {
    if (engine) {
      try { await engine.dispose(); } catch (_) {}
    }
  }

  return Object.freeze({
    module: "brain-learning-engine-part2",
    version: BRAIN_LEARNING_VERSION_PART2,
    status: checks.every(item => item.passed) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks.map(item => Object.freeze({ ...item })))
  });
}
