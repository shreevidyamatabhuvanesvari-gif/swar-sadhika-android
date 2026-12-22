/* Swar-Sadhika Nano Brain — Reasoning Engine Part 2.
 * Local deterministic reasoning orchestration over the audited Symbolic Engine.
 *
 * Responsibilities:
 * - resolve a narrowly defined follow-up reference from supplied conversation context;
 * - preserve facts, assumptions and evidence as separate result collections;
 * - validate arithmetic output and all proposed Core skill dispatches;
 * - register a single Core module without executing protected App actions;
 * - remain model-free, network-free and cooperative with Core cancellation.
 *
 * The Task Planner owns task ordering. Memory, Knowledge and App actions remain
 * owned by their existing modules and are never invoked by this reasoning layer.
 */

import {
  BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
  BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
  createBrainSymbolicReasoningEnginePart2,
  evaluateBrainArithmeticPart2
} from "./brain-symbolic-reasoning-engine-part2.js";
import { cloneSafeJsonPart2 } from "./brain-security-part2.js";

export const BRAIN_REASONING_ENGINE_VERSION_PART2 = "1.1.2";
export const BRAIN_REASONING_ENGINE_ID_PART2 = "brain.reasoning.analyze";
export const BRAIN_REASONING_ENGINE_MODE_PART2 = "deterministic-contextual-symbolic";

const MAX_INPUT_CHARS = 8000;
const MAX_CONTEXT_MESSAGES = 10;
const MAX_CONTEXT_MESSAGE_CHARS = 2000;
const MAX_FACTS = 24;
const MAX_EVIDENCE = 16;
const MAX_ASSUMPTIONS = 12;
const MAX_DISPATCH_RESULTS = 10;

const INTENTS = new Set([
  "empty", "greeting", "help", "identity", "date-time", "app-status",
  "navigate", "calculate", "memory-search", "knowledge-search", "singing-prepare", "unsupported"
]);
const SYMBOLIC_STATUSES = new Set(["completed", "dispatch-required", "unsupported"]);
const ROUTES = new Set([
  "index", "jump-text", "nano-brain", "nano-server", "avatar", "video",
  "diagnostics"
]);
const DISPATCH_RULES = Object.freeze({
  "main-brain.app-status": "app-status",
  "main-brain.app-navigation": "navigate",
  "main-brain.memory-search": "memory-search",
  "main-brain.knowledge-search": "knowledge-search",
  "brain-speech-singing.prepare": "singing-prepare"
});
const FOLLOW_UP_REFERENCE = /^(?:(?:ठीक है|अच्छा|हाँ|अब|okay|ok|yes)\s+)?(?:उसे|इसे|उसको|वही|उसी|वही पेज|उस पेज को|उस पृष्ठ को|that|it|that page)\s+(?:खोलें?|खोलो|दिखाएँ?|दिखाइए|दिखाओ|जाएँ?|जाइए|open|show|navigate)(?:\s+(?:कृपया|please))?[.!?।\s]*$/iu;

export class BrainReasoningErrorPart2 extends Error {
  constructor(message, code = "BRAIN_REASONING_ERROR", details = null, cause = null) {
    super(message);
    this.name = "BrainReasoningErrorPart2";
    this.code = code;
    if (details) this.details = details;
    if (cause) this.cause = cause;
  }
}

function fail(message, code, details = null, cause = null) {
  throw new BrainReasoningErrorPart2(message, code, details, cause);
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.keys(value).forEach(key => deepFreeze(value[key]));
  return Object.freeze(value);
}

function freezeJson(value) {
  return deepFreeze(cloneSafeJsonPart2(value));
}

function validateCore(core) {
  const methods = [
    "getStatus", "registerModule", "unregisterModule",
    "listModules", "runTask", "cancelTask"
  ];
  if (!core || typeof core !== "object") {
    fail("Reasoning Engine को Central Brain Core आवश्यक है।", "CORE_CONTRACT_REQUIRED");
  }
  const missing = methods.filter(name => typeof core[name] !== "function");
  if (missing.length) {
    fail("Central Brain Core में आवश्यक methods अनुपस्थित हैं: " + missing.join(", "),
      "CORE_CONTRACT_INCOMPLETE", { missing });
  }
}

function validateSymbolicEngine(engine) {
  const methods = ["initialize", "classify", "reason", "diagnostics", "dispose"];
  if (!engine || typeof engine !== "object") {
    fail("Audited Symbolic Reasoning Engine आवश्यक है।", "SYMBOLIC_ENGINE_REQUIRED");
  }
  const missing = methods.filter(name => typeof engine[name] !== "function");
  if (missing.length) {
    fail("Symbolic Engine contract अधूरा है: " + missing.join(", "),
      "SYMBOLIC_ENGINE_CONTRACT_INCOMPLETE", { missing });
  }
}

function normalizeContext(context) {
  if (context === undefined) return Object.freeze([]);
  const safe = cloneSafeJsonPart2(context);
  if (!safe || typeof safe !== "object" || Array.isArray(safe) ||
      Object.keys(safe).some(key => key !== "messages")) {
    fail("Reasoning Context में केवल messages सूची स्वीकार्य है।", "INVALID_REASONING_CONTEXT");
  }
  if (!Array.isArray(safe.messages) || safe.messages.length > MAX_CONTEXT_MESSAGES) {
    fail("Context में अधिकतम 10 संदेश स्वीकार्य हैं।", "INVALID_REASONING_CONTEXT");
  }
  const messages = safe.messages.map((message, index) => {
    if (!message || typeof message !== "object" || Array.isArray(message) ||
        Object.keys(message).some(key => key !== "role" && key !== "content")) {
      fail("Context Message " + index + " का आकार अमान्य है।", "INVALID_CONTEXT_MESSAGE");
    }
    if (message.role !== "user" && message.role !== "assistant") {
      fail("Context में केवल user और assistant roles स्वीकार्य हैं।", "INVALID_CONTEXT_ROLE");
    }
    if (typeof message.content !== "string" ||
        message.content.length > MAX_CONTEXT_MESSAGE_CHARS) {
      fail("Context Message " + index + " का पाठ अमान्य या बहुत बड़ा है।", "INVALID_CONTEXT_CONTENT");
    }
    return Object.freeze({
      role: message.role,
      content: message.content.normalize("NFC").trim()
    });
  });
  return Object.freeze(messages);
}

function normalizeInput(input) {
  let text;
  let context;
  if (typeof input === "string") {
    text = input;
    context = Object.freeze([]);
  } else {
    const safe = cloneSafeJsonPart2(input);
    if (!safe || typeof safe !== "object" || Array.isArray(safe) ||
        Object.keys(safe).some(key => key !== "text" && key !== "context")) {
      fail("Reasoning Input में केवल text और context स्वीकार्य हैं।", "INVALID_REASONING_INPUT");
    }
    text = safe.text;
    context = normalizeContext(safe.context);
  }
  if (typeof text !== "string") {
    fail("Reasoning Input का text string होना चाहिए।", "INVALID_REASONING_INPUT");
  }
  if (text.length > MAX_INPUT_CHARS) {
    fail("Reasoning Input 8,000 वर्णों से बड़ा है।", "REASONING_INPUT_TOO_LARGE");
  }
  return Object.freeze({
    text: text.normalize("NFC").trim(),
    context
  });
}

function resolveContextReference(text, messages, symbolic) {
  if (!FOLLOW_UP_REFERENCE.test(text)) {
    return Object.freeze({ status: "not-needed", text, previousUserMessage: null });
  }

  let previousUserMessage = null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "user" && messages[index].content) {
      previousUserMessage = Object.freeze({
        index,
        content: messages[index].content
      });
      break;
    }
  }

  if (!previousUserMessage) {
    return Object.freeze({ status: "unresolved", text, previousUserMessage: null });
  }
  const priorIntent = symbolic.classify(previousUserMessage.content);
  if (!priorIntent || priorIntent.intent !== "navigate" ||
      typeof priorIntent.route !== "string" || !ROUTES.has(priorIntent.route)) {
    return Object.freeze({
      status: "unresolved",
      text,
      previousUserMessage
    });
  }
  return Object.freeze({
    status: "resolved",
    text: previousUserMessage.content,
    previousUserMessage,
    route: priorIntent.route,
    ruleId: "context.previous-explicit-navigation"
  });
}

function validateFact(fact, index) {
  if (!fact || typeof fact !== "object" ||
      typeof fact.id !== "string" ||
      typeof fact.value !== "string" &&
        typeof fact.value !== "number" ||
      typeof fact.source !== "string" ||
      typeof fact.confidence !== "number" ||
      !Number.isFinite(fact.confidence) ||
      fact.confidence < 0 || fact.confidence > 1) {
    fail("Symbolic Fact " + index + " का अनुबंध अमान्य है।", "INVALID_REASONING_FACT");
  }
  return Object.freeze({
    id: fact.id,
    value: String(fact.value),
    source: fact.source,
    confidence: fact.confidence
  });
}

function validateEvidence(item, index) {
  if (!item || typeof item !== "object" ||
      typeof item.ruleId !== "string" ||
      typeof item.statement !== "string" ||
      typeof item.confidence !== "number" ||
      !Number.isFinite(item.confidence) ||
      item.confidence < 0 || item.confidence > 1) {
    fail("Symbolic Evidence " + index + " का अनुबंध अमान्य है。", "INVALID_REASONING_EVIDENCE");
  }
  return Object.freeze({
    kind: typeof item.kind === "string" ? item.kind : "deterministic-rule",
    ruleId: item.ruleId,
    statement: item.statement,
    confidence: item.confidence
  });
}

function validateSymbolicResult(result) {
  if (!result || typeof result !== "object" ||
      result.schema !== "swar-sadhika.brain-symbolic-reasoning-result" ||
      result.schemaVersion !== 1 ||
      result.mode !== BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2 ||
      !INTENTS.has(result.intent) ||
      !SYMBOLIC_STATUSES.has(result.status) ||
      typeof result.answer !== "string" ||
      typeof result.confidence !== "number" ||
      !Number.isFinite(result.confidence) ||
      result.confidence < 0 || result.confidence > 1 ||
      !Array.isArray(result.facts) ||
      !Array.isArray(result.assumptions) ||
      !Array.isArray(result.evidence)) {
    fail("Symbolic Engine ने अमान्य reasoning result दिया।", "INVALID_SYMBOLIC_RESULT");
  }
  if (result.status === "dispatch-required" && result.intent === "unsupported") {
    fail("Unsupported Intent protected action dispatch नहीं कर सकता।", "INVALID_REASONING_DECISION");
  }
  return Object.freeze({
    facts: result.facts.slice(0, MAX_FACTS).map(validateFact),
    assumptions: result.assumptions.slice(0, MAX_ASSUMPTIONS)
      .map(item => {
        if (typeof item !== "string") fail("Reasoning Assumption पाठ होना चाहिए।", "INVALID_REASONING_ASSUMPTION");
        return item.slice(0, 500);
      }),
    evidence: result.evidence.slice(0, MAX_EVIDENCE).map(validateEvidence)
  });
}

function validateDispatch(result) {
  if (result.status !== "dispatch-required") return null;
  const expectedIntent = DISPATCH_RULES[result.requiredSkill];
  if (!expectedIntent || expectedIntent !== result.intent) {
    fail("Reasoning ने अनधिकृत या Intent से असंगत Skill सुझाई।", "DISPATCH_SKILL_NOT_ALLOWED",
      { requiredSkill: result.requiredSkill || null, intent: result.intent });
  }
  const input = result.skillInput === null
    ? Object.create(null)
    : cloneSafeJsonPart2(result.skillInput);
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Dispatch Input साधारण Object होना चाहिए।", "INVALID_DISPATCH_INPUT");
  }
  const keys = Object.keys(input);

  if (result.requiredSkill === "main-brain.app-status") {
    if (keys.length) fail("App Status Dispatch में अतिरिक्त Input स्वीकार्य नहीं है।", "INVALID_DISPATCH_INPUT");
  } else if (result.requiredSkill === "main-brain.app-navigation") {
    if (keys.length !== 1 || keys[0] !== "route" ||
        typeof input.route !== "string" || !ROUTES.has(input.route) ||
        result.route !== input.route) {
      fail("Navigation Dispatch में केवल allowlisted Route स्वीकार्य है।", "INVALID_DISPATCH_ROUTE");
    }
  } else if (result.requiredSkill === "brain-speech-singing.prepare") {
    if (keys.length !== 1 || keys[0] !== "text" ||
        typeof input.text !== "string" || !input.text.trim() ||
        Array.from(input.text).length > 20000) {
      fail("गायन-योजना Dispatch में केवल 20,000 अक्षर तक का गैर-रिक्त text स्वीकार्य है।",
        "INVALID_SINGING_PREPARATION_INPUT");
    }
  } else {
    if (keys.some(key => key !== "query" && key !== "limit") ||
        typeof input.query !== "string" || !input.query.trim() ||
        input.query.length > 200 ||
        !Number.isInteger(input.limit) ||
        input.limit < 1 || input.limit > MAX_DISPATCH_RESULTS) {
      fail("Memory/Knowledge Dispatch Input अमान्य है।", "INVALID_DISPATCH_INPUT");
    }
  }
  return Object.freeze({
    skill: result.requiredSkill,
    input: freezeJson(input)
  });
}

function validateCalculation(result) {
  if (result.intent !== "calculate") return null;
  const calculation = result.calculation;
  if (!calculation || typeof calculation.expression !== "string" ||
      typeof calculation.value !== "number" || !Number.isFinite(calculation.value)) {
    fail("Calculation Result का अनुबंध अमान्य है।", "INVALID_CALCULATION_RESULT");
  }
  const verified = evaluateBrainArithmeticPart2(calculation.expression);
  if (verified !== calculation.value) {
    fail("Calculation Result की स्वतंत्र पुनर्गणना मेल नहीं खाती।", "CALCULATION_VERIFICATION_FAILED");
  }
  return Object.freeze({
    expression: calculation.expression,
    value: verified,
    verified: true
  });
}

function makeValidation(checks) {
  return Object.freeze({
    valid: true,
    checks: Object.freeze(checks.map(name => Object.freeze({
      id: name,
      passed: true
    })))
  });
}

function makeResult({
  inputText,
  resolvedText,
  contextStatus,
  symbolicResult,
  extraAssumptions = [],
  extraEvidence = [],
  decision,
  validation,
  calculation
}) {
  const validated = validateSymbolicResult(symbolicResult);
  const contextFacts = [Object.freeze({
    id: "reasoning.context.message-count",
    value: String(contextStatus.messageCount),
    source: "validated-local-conversation-context",
    confidence: 1
  })];
  if (contextStatus.status === "resolved") {
    contextFacts.push(Object.freeze({
      id: "reasoning.context.resolved-route",
      value: contextStatus.route,
      source: "previous-explicit-user-navigation-request",
      confidence: 1
    }));
  }
  // Reserve the bounded tail for context facts so full Symbolic outputs cannot
  // silently evict the provenance needed to explain a resolved follow-up.
  const facts = validated.facts
    .slice(0, Math.max(0, MAX_FACTS - contextFacts.length))
    .concat(contextFacts)
    .slice(0, MAX_FACTS);

  // Context-derived evidence and assumptions are first-class decision
  // provenance; prioritize them while retaining the public collection bounds.
  const evidence = extraEvidence.concat(validated.evidence).slice(0, MAX_EVIDENCE);
  const assumptions = extraAssumptions.concat(validated.assumptions).slice(0, MAX_ASSUMPTIONS);
  const status = decision.kind === "dispatch" ? "dispatch-required"
    : decision.kind === "unsupported" ? "unsupported"
      : decision.kind === "clarify" ? "clarification-required"
        : symbolicResult.status;

  return freezeJson({
    schema: "swar-sadhika.brain-reasoning-result",
    schemaVersion: 1,
    engine: BRAIN_REASONING_ENGINE_ID_PART2,
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    mode: BRAIN_REASONING_ENGINE_MODE_PART2,
    symbolicEngine: {
      id: "main-brain.symbolic-reasoning",
      version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
      mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2
    },
    status,
    intent: symbolicResult.intent,
    answer: decision.kind === "clarify"
      ? "कृपया स्पष्ट करें कि आप किस पेज या विषय की बात कर रही हैं।"
      : symbolicResult.answer,
    confidence: decision.kind === "clarify" ? 0.35 : symbolicResult.confidence,
    input: {
      text: inputText,
      resolvedText: resolvedText === inputText ? null : resolvedText
    },
    context: {
      messageCount: contextStatus.messageCount,
      reference: contextStatus.status,
      resolvedRoute: contextStatus.route || null
    },
    facts,
    assumptions,
    evidence,
    calculation: calculation || null,
    decision: {
      kind: decision.kind,
      requiredSkill: decision.requiredSkill || null,
      skillInput: decision.skillInput || null,
      validation
    },
    limitations: Object.freeze([
      "deterministic-local-rules",
      "no-neural-language-model",
      "no-automatic-fact-verification",
      "protected-actions-require-separate-Core-skill-and-permission"
    ])
  });
}

function makeFailureResult(inputText, error, contextCount) {
  return freezeJson({
    schema: "swar-sadhika.brain-reasoning-result",
    schemaVersion: 1,
    engine: BRAIN_REASONING_ENGINE_ID_PART2,
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    mode: BRAIN_REASONING_ENGINE_MODE_PART2,
    status: "failed",
    intent: "unsupported",
    answer: "अनुरोध का निर्णय सुरक्षित रूप से सत्यापित नहीं हो सका।",
    confidence: 0,
    input: { text: inputText, resolvedText: null },
    context: { messageCount: contextCount, reference: "not-applied", resolvedRoute: null },
    facts: [],
    assumptions: [],
    evidence: [{
      kind: "decision-validation",
      ruleId: "reasoning.decision-validation.failed",
      statement: error && error.message ? error.message : String(error),
      confidence: 0
    }],
    calculation: null,
    decision: {
      kind: "failed",
      requiredSkill: null,
      skillInput: null,
      validation: {
        valid: false,
        error: {
          code: error && error.code ? error.code : "REASONING_FAILED",
          message: error && error.message ? error.message : String(error)
        }
      }
    },
    limitations: ["no-protected-action-executed"]
  });
}

export function createBrainReasoningEnginePart2(options = {}) {
  const core = options.core;
  validateCore(core);
  const host = options.host || globalThis;
  const symbolic = options.symbolicEngine ||
    createBrainSymbolicReasoningEnginePart2({ host });
  validateSymbolicEngine(symbolic);

  let state = "new";
  let registered = false;
  let registrationInProgress = false;
  let sequence = 0;
  let disposePromise = null;
  const activeRuns = new Map();

  function assertUsable() {
    if (state === "disposing" || state === "disposed") {
      fail("Reasoning Engine बंद हो चुका है।", "REASONING_ENGINE_DISPOSED");
    }
    if (state !== "ready") {
      fail("Reasoning Engine अभी Initialize नहीं हुआ है।", "REASONING_ENGINE_NOT_READY");
    }
    const coreStatus = core.getStatus();
    if (!coreStatus || coreStatus.state !== "ready") {
      fail("Central Brain Core Ready स्थिति में नहीं है।", "CORE_NOT_READY");
    }
  }

  function analyze(input, analyzeOptions = {}) {
    assertUsable();
    const normalized = normalizeInput(input);
    const signal = analyzeOptions && analyzeOptions.signal;
    if (signal && signal.aborted) {
      fail("Reasoning Task प्रारंभ होने से पहले रद्द किया गया।", "TASK_ABORTED");
    }

    const contextReference = resolveContextReference(
      normalized.text,
      normalized.context,
      symbolic
    );
    const contextStatus = {
      status: contextReference.status,
      messageCount: normalized.context.length,
      route: contextReference.route || null
    };

    if (contextReference.status === "unresolved") {
      const previous = contextReference.previousUserMessage;
      const extraEvidence = [{
        kind: "context-resolution",
        ruleId: "context.reference.unresolved",
        statement: previous
          ? "पिछला User संदेश allowlisted Navigation Request नहीं था; उसका लक्ष्य अनुमान से नहीं चुना गया।"
          : "संदर्भ में पिछला स्पष्ट Navigation Request उपलब्ध नहीं था।",
        confidence: 1
      }];
      return makeResult({
        inputText: normalized.text,
        resolvedText: normalized.text,
        contextStatus,
        symbolicResult: symbolic.reason(normalized.text, { signal }),
        extraAssumptions: ["Follow-up का referent स्पष्ट होने तक कोई Navigation निर्णय नहीं लिया गया।"],
        extraEvidence,
        decision: { kind: "clarify" },
        validation: makeValidation(["context-reference-not-guessed"]),
        calculation: null
      });
    }

    const resolvedText = contextReference.status === "resolved"
      ? contextReference.text
      : normalized.text;
    try {
      const symbolicResult = symbolic.reason(resolvedText, { signal });
      if (signal && signal.aborted) {
        fail("Reasoning Task रद्द किया गया।", "TASK_ABORTED");
      }

      const validated = validateSymbolicResult(symbolicResult);
      const dispatch = validateDispatch(symbolicResult);
      const calculation = validateCalculation(symbolicResult);
      const checks = [
        "symbolic-result-schema-and-bounds",
        "facts-assumptions-evidence-separated",
        "decision-intent-consistency"
      ];
      let decision;
      if (symbolicResult.status === "dispatch-required") {
        decision = {
          kind: "dispatch",
          requiredSkill: dispatch.skill,
          skillInput: dispatch.input
        };
        checks.push("dispatch-target-and-input-allowlisted");
      } else if (symbolicResult.status === "unsupported") {
        decision = { kind: "unsupported" };
      } else {
        decision = { kind: "respond" };
      }
      if (calculation) checks.push("arithmetic-independently-recomputed");
      const extraAssumptions = contextReference.status === "resolved"
        ? ["Follow-up निर्देश को पिछली स्पष्ट User Navigation Request से जोड़ा गया।"]
        : [];
      const extraEvidence = contextReference.status === "resolved"
        ? [{
            kind: "context-resolution",
            ruleId: contextReference.ruleId,
            statement: "पिछले User संदेश ने allowlisted Route स्पष्ट रूप से माँगा था।",
            confidence: 1
          }]
        : [];
      return makeResult({
        inputText: normalized.text,
        resolvedText,
        contextStatus,
        symbolicResult,
        extraAssumptions,
        extraEvidence,
        decision,
        validation: makeValidation(checks),
        calculation
      });
    } catch (error) {
      if (error && error.code === "TASK_ABORTED") throw error;
      return makeFailureResult(normalized.text, error, normalized.context.length);
    }
  }

  function createCoreSkillDescriptor() {
    if (state === "disposing" || state === "disposed") {
      fail("बंद Reasoning Engine का Core Module Descriptor नहीं बनाया जा सकता।",
        "REASONING_ENGINE_DISPOSED");
    }
    return Object.freeze({
      id: BRAIN_REASONING_ENGINE_ID_PART2,
      title: "Local Contextual Symbolic Reasoning and Decision Verification",
      version: BRAIN_REASONING_ENGINE_VERSION_PART2,
      risk: "medium",
      capabilities: Object.freeze([]),
      enabled: true,
      execute: async context => {
        if (!context || typeof context !== "object" ||
            !context.input || typeof context.input !== "object") {
          fail("Core Reasoning Task Input साधारण Object होना चाहिए。", "INVALID_CORE_REASONING_INPUT");
        }
        if (context.signal && context.signal.aborted) {
          fail("Reasoning Task रद्द किया गया।", "TASK_ABORTED");
        }
        const taskId = typeof context.taskId === "string"
          ? context.taskId
          : "reasoning-task-" + (++sequence).toString(36);
        let release;
        const completion = new Promise(resolve => { release = resolve; });
        activeRuns.set(taskId, completion);
        try {
          const result = analyze(context.input, { signal: context.signal });
          if (context.signal && context.signal.aborted) {
            fail("Reasoning Task रद्द किया गया।", "TASK_ABORTED");
          }
          if (result.status === "failed") {
            const failure = result.decision.validation.error;
            fail(result.answer, failure.code, failure);
          }
          return result;
        } finally {
          activeRuns.delete(taskId);
          release();
        }
      }
    });
  }

  function registerWithCore() {
    if (state === "disposing" || state === "disposed") {
      fail("Reasoning Engine बंद हो चुका है।", "REASONING_ENGINE_DISPOSED");
    }
    const coreStatus = core.getStatus();
    if (!coreStatus || coreStatus.state !== "ready") {
      fail("Reasoning Engine को Ready Core आवश्यक है।", "CORE_NOT_READY");
    }
    if (registered) {
      return Object.freeze({
        registered: true,
        alreadyRegistered: true,
        id: BRAIN_REASONING_ENGINE_ID_PART2
      });
    }
    if (registrationInProgress) {
      fail("Reasoning Engine का Core Registration पहले से चल रहा है।",
        "CORE_REGISTRATION_IN_PROGRESS");
    }
    if (core.listModules().some(item => item.id === BRAIN_REASONING_ENGINE_ID_PART2)) {
      fail("Reasoning Module ID पहले से Core में पंजीकृत है।", "DUPLICATE_MODULE");
    }

    registrationInProgress = true;
    try {
      // Core publishes module-registered synchronously. A listener can dispose
      // this Engine before registerModule() returns, so remember the in-flight
      // registration and re-check lifecycle state before publishing readiness.
      core.registerModule(createCoreSkillDescriptor());
      if (state === "disposing" || state === "disposed") {
        try { core.unregisterModule(BRAIN_REASONING_ENGINE_ID_PART2); } catch (_) {}
        fail("Core Registration के दौरान Reasoning Engine बंद कर दिया गया।",
          "REASONING_ENGINE_DISPOSED");
      }
      registered = true;
      state = "ready";
      return Object.freeze({
        registered: true,
        alreadyRegistered: false,
        id: BRAIN_REASONING_ENGINE_ID_PART2
      });
    } catch (error) {
      try { core.unregisterModule(BRAIN_REASONING_ENGINE_ID_PART2); } catch (_) {}
      registered = false;
      if (state !== "disposing" && state !== "disposed") state = "new";
      if (error instanceof BrainReasoningErrorPart2) throw error;
      throw new BrainReasoningErrorPart2(
        "Reasoning Module का Core Registration विफल हुआ।",
        "CORE_REGISTRATION_FAILED",
        null,
        error
      );
    } finally {
      registrationInProgress = false;
    }
  }

  function initialize() {
    if (state === "ready") return diagnostics();
    if (state === "disposing" || state === "disposed") {
      fail("Reasoning Engine बंद हो चुका है।", "REASONING_ENGINE_DISPOSED");
    }
    const coreStatus = core.getStatus();
    if (!coreStatus || coreStatus.state !== "ready") {
      fail("पहले Central Brain Core Initialize होना आवश्यक है।", "CORE_NOT_READY");
    }
    symbolic.initialize();
    registerWithCore();
    return diagnostics();
  }

  function run(input, taskOptions = {}) {
    assertUsable();
    if (!taskOptions || typeof taskOptions !== "object" || Array.isArray(taskOptions) ||
        Object.keys(cloneSafeJsonPart2(taskOptions)).some(key => key !== "id")) {
      fail("Reasoning Task विकल्पों में केवल id स्वीकार्य है।", "INVALID_REASONING_TASK_OPTIONS");
    }
    const taskId = taskOptions.id === undefined
      ? "reasoning-" + Date.now().toString(36) + "-" + (++sequence).toString(36)
      : taskOptions.id;
    if (typeof taskId !== "string" || !/^[a-z0-9][a-z0-9._-]{0,95}$/i.test(taskId)) {
      fail("Reasoning Task ID अमान्य है।", "INVALID_REASONING_TASK_ID");
    }
    const normalized = normalizeInput(input);
    const coreInput = {
      text: normalized.text,
      context: { messages: normalized.context }
    };
    return core.runTask(BRAIN_REASONING_ENGINE_ID_PART2, coreInput, { id: taskId })
      .then(result => result.output);
  }

  function diagnostics() {
    const coreStatus = core.getStatus();
    const symbolicStatus = symbolic.diagnostics();
    return Object.freeze({
      id: BRAIN_REASONING_ENGINE_ID_PART2,
      version: BRAIN_REASONING_ENGINE_VERSION_PART2,
      state,
      initialized: state === "ready",
      registeredWithCore: registered,
      coreState: coreStatus && coreStatus.state || "unknown",
      activeTaskCount: activeRuns.size,
      mode: BRAIN_REASONING_ENGINE_MODE_PART2,
      localOnly: true,
      symbolicEngine: Object.freeze({
        version: symbolicStatus.version,
        mode: symbolicStatus.mode,
        localOnly: symbolicStatus.localOnly === true
      }),
      contextResolution: "previous-explicit-user-navigation-only",
      factsAndEvidence: "separate-validated-collections",
      arithmeticVerification: "independent-safe-parser-recalculation",
      protectedActionExecution: "delegated-to-existing-core-skills",
      externalAiApi: false,
      networkAccess: "none",
      neuralModel: "not-installed",
      taskPlanner: "separate-module"
    });
  }

  function getStatus() {
    return Object.freeze({
      id: BRAIN_REASONING_ENGINE_ID_PART2,
      state,
      registeredWithCore: registered,
      activeTaskCount: activeRuns.size,
      disposed: state === "disposed"
    });
  }

  function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return Promise.resolve(false);
    state = "disposing";
    disposePromise = (async () => {
      const active = [...activeRuns.entries()];
      for (const [taskId] of active) {
        try { core.cancelTask(taskId, "reasoning-engine-disposed"); } catch (_) {}
      }
      if (active.length) {
        await Promise.allSettled(active.map(([, completion]) => completion));
      }
      let cleanupError = null;
      const coreState = core.getStatus() && core.getStatus().state;
      if ((registered || registrationInProgress) && coreState === "ready") {
        try { core.unregisterModule(BRAIN_REASONING_ENGINE_ID_PART2); }
        catch (error) { cleanupError = error; }
      }
      registered = false;
      try { await symbolic.dispose(); }
      catch (error) { if (!cleanupError) cleanupError = error; }
      state = "disposed";
      if (cleanupError) {
        throw new BrainReasoningErrorPart2(
          "Reasoning Engine बंद हुआ, लेकिन dependency cleanup विफल हुआ।",
          "REASONING_ENGINE_DISPOSE_FAILED",
          null,
          cleanupError
        );
      }
      return true;
    })();
    return disposePromise;
  }

  return Object.freeze({
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    initialize,
    classify: input => {
      assertUsable();
      const normalized = normalizeInput(input);
      return symbolic.classify(normalized.text);
    },
    analyze,
    reason: analyze,
    run,
    createCoreSkillDescriptor,
    registerWithCore,
    diagnostics,
    getStatus,
    dispose
  });
}

function createTestCore(options = {}) {
  const modules = new Map();
  const state = options.state || "ready";
  return {
    getStatus() { return { state }; },
    registerModule(descriptor) {
      if (modules.has(descriptor.id)) fail("duplicate test module", "DUPLICATE_MODULE");
      modules.set(descriptor.id, descriptor);
      if (typeof options.onRegister === "function") {
        options.onRegister(descriptor, this);
      }
      return { id: descriptor.id };
    },
    unregisterModule(id) { return modules.delete(id); },
    listModules() { return [...modules.values()].map(item => ({ id: item.id })); },
    cancelTask() { return false; },
    async runTask(moduleId, input, taskOptions) {
      const descriptor = modules.get(moduleId);
      if (!descriptor) fail("test module missing", "MODULE_NOT_REGISTERED");
      const controller = new AbortController();
      const output = await descriptor.execute({
        taskId: taskOptions.id,
        module: { id: descriptor.id },
        input: freezeJson(input),
        signal: controller.signal
      });
      return { taskId: taskOptions.id, status: "completed", output };
    },
    modules
  };
}

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push(Object.freeze({
    id,
    passed: Boolean(passed),
    ...(message ? { message } : {})
  }));
  let engine = null;
  try {
    let missingCoreRejected = false;
    try { createBrainReasoningEnginePart2({ core: {} }); }
    catch (error) { missingCoreRejected = error.code === "CORE_CONTRACT_INCOMPLETE"; }
    check("requires-complete-central-core-contract", missingCoreRejected);

    let notReadyRejected = false;
    try {
      const pending = createBrainReasoningEnginePart2({
        core: createTestCore({ state: "new" }),
        host: globalThis
      });
      pending.initialize();
    } catch (error) { notReadyRejected = error.code === "CORE_NOT_READY"; }
    check("requires-ready-core-before-registration", notReadyRejected);

    const core = createTestCore();
    engine = createBrainReasoningEnginePart2({ core, host: globalThis });
    await engine.initialize();
    check("registers-local-reasoning-module-with-core",
      engine.getStatus().registeredWithCore &&
      core.modules.has(BRAIN_REASONING_ENGINE_ID_PART2));
    check("initialize-is-idempotent",
      engine.initialize().state === "ready" &&
      core.modules.size === 1);

    let reentrantEngine = null;
    let reentrantDispose = null;
    const reentrantCore = createTestCore({
      onRegister(descriptor) {
        if (descriptor.id === BRAIN_REASONING_ENGINE_ID_PART2 && reentrantEngine) {
          reentrantDispose = reentrantEngine.dispose();
        }
      }
    });
    reentrantEngine = createBrainReasoningEnginePart2({
      core: reentrantCore,
      host: globalThis
    });
    let reentrantInitializationRejected = false;
    try { reentrantEngine.initialize(); }
    catch (error) {
      reentrantInitializationRejected = error.code === "REASONING_ENGINE_DISPOSED";
    }
    if (reentrantDispose) await reentrantDispose;
    const reentrantStatus = reentrantEngine.getStatus();
    check("reentrant-core-registration-cannot-resurrect-disposed-engine",
      reentrantInitializationRejected &&
      reentrantStatus.state === "disposed" &&
      reentrantStatus.registeredWithCore === false &&
      !reentrantCore.modules.has(BRAIN_REASONING_ENGINE_ID_PART2));
    await reentrantEngine.dispose();

    const greeting = engine.analyze("नमस्कार");
    check("returns-versioned-structured-reasoning-result",
      greeting.schema === "swar-sadhika.brain-reasoning-result" &&
      greeting.status === "completed" && greeting.decision.kind === "respond");
    check("facts-assumptions-and-evidence-remain-separated",
      Array.isArray(greeting.facts) && Array.isArray(greeting.assumptions) &&
      Array.isArray(greeting.evidence) &&
      !greeting.facts.some(item => item.ruleId) &&
      !greeting.evidence.some(item => item.source));

    const calculation = engine.analyze("१२५ × २४ कितना होगा");
    check("arithmetic-result-independently-verified",
      calculation.calculation && calculation.calculation.value === 3000 &&
      calculation.calculation.verified === true &&
      calculation.decision.validation.checks.some(item =>
        item.id === "arithmetic-independently-recomputed"));

    const navigation = engine.analyze("TTS खोलें");
    check("navigation-becomes-allowlisted-dispatch-proposal",
      navigation.status === "dispatch-required" &&
      navigation.decision.kind === "dispatch" &&
      navigation.decision.requiredSkill === "main-brain.app-navigation" &&
      navigation.decision.skillInput.route === "jump-text");

    const memory = engine.analyze("मेरी स्मृति में क्या सुरक्षित है?");
    check("memory-search-is-proposed-not-executed",
      memory.decision.kind === "dispatch" &&
      memory.decision.requiredSkill === "main-brain.memory-search");

    const knowledge = engine.analyze("स्वीकृत ज्ञान में शिव मंत्र खोजें");
    check("knowledge-search-is-proposed-not-executed",
      knowledge.decision.kind === "dispatch" &&
      knowledge.decision.requiredSkill === "main-brain.knowledge-search");

    const singingPreparation = engine.analyze("गायन योजना बनाइए: ॐ नमः शिवाय");
    check("singing-preparation-becomes-validated-core-dispatch",
      singingPreparation.status === "dispatch-required" &&
      singingPreparation.intent === "singing-prepare" &&
      singingPreparation.decision.kind === "dispatch" &&
      singingPreparation.decision.requiredSkill === "brain-speech-singing.prepare" &&
      singingPreparation.decision.skillInput.text === "ॐ नमः शिवाय");

    const unsupported = engine.analyze("क्वांटम क्षेत्र सिद्धांत का पूरा प्रमाण दें");
    check("unsupported-request-is-not-presented-as-known",
      unsupported.status === "unsupported" &&
      unsupported.decision.kind === "unsupported");

    const selfNavigation = engine.analyze("मुख्य दिमाग खोलें");
    check("main-brain-self-navigation-is-rejected-by-current-page-contract",
      selfNavigation.status === "failed" &&
      selfNavigation.decision.validation.error.code === "INVALID_DISPATCH_ROUTE");

    const contextual = engine.analyze({
      text: "उसे खोलें",
      context: { messages: [{ role: "user", content: "TTS खोलें" }] }
    });
    check("explicit-follow-up-resolves-previous-allowlisted-navigation",
      contextual.status === "dispatch-required" &&
      contextual.decision.skillInput.route === "jump-text" &&
      contextual.context.reference === "resolved" &&
      contextual.assumptions.length > 0);

    const unresolved = engine.analyze({
      text: "उसे खोलें",
      context: { messages: [{ role: "user", content: "नमस्कार" }] }
    });
    check("ambiguous-follow-up-asks-for-clarification",
      unresolved.status === "clarification-required" &&
      unresolved.decision.kind === "clarify" &&
      unresolved.decision.requiredSkill === null);

    let boundedEngine = null;
    try {
      const fullSymbolicResult = {
        schema: "swar-sadhika.brain-symbolic-reasoning-result",
        schemaVersion: 1,
        mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
        intent: "navigate",
        status: "dispatch-required",
        answer: "Bounded context provenance test",
        confidence: 1,
        facts: Array.from({ length: MAX_FACTS }, (_, index) => ({
          id: "symbolic.fact." + index,
          value: index,
          source: "bounded-self-test",
          confidence: 1
        })),
        assumptions: Array.from({ length: MAX_ASSUMPTIONS }, (_, index) =>
          "symbolic assumption " + index),
        evidence: Array.from({ length: MAX_EVIDENCE }, (_, index) => ({
          kind: "deterministic-rule",
          ruleId: "symbolic.evidence." + index,
          statement: "symbolic evidence " + index,
          confidence: 1
        })),
        requiredSkill: "main-brain.app-navigation",
        skillInput: { route: "jump-text" },
        route: "jump-text"
      };
      const boundedSymbolicEngine = {
        initialize() { return { state: "ready" }; },
        classify() { return { intent: "navigate", route: "jump-text" }; },
        reason() { return fullSymbolicResult; },
        diagnostics() {
          return {
            version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
            mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
            localOnly: true
          };
        },
        async dispose() { return true; }
      };
      boundedEngine = createBrainReasoningEnginePart2({
        core: createTestCore(),
        host: globalThis,
        symbolicEngine: boundedSymbolicEngine
      });
      boundedEngine.initialize();
      const boundedFollowUp = boundedEngine.analyze({
        text: "उसे खोलें",
        context: { messages: [{ role: "user", content: "TTS खोलें" }] }
      });
      check("context-facts-are-preserved-within-maximum-fact-bound",
        boundedFollowUp.facts.length === MAX_FACTS &&
        boundedFollowUp.facts.some(item => item.id === "reasoning.context.message-count") &&
        boundedFollowUp.facts.some(item => item.id === "reasoning.context.resolved-route"));
      check("follow-up-context-evidence-is-preserved-within-evidence-bound",
        boundedFollowUp.evidence.length === MAX_EVIDENCE &&
        boundedFollowUp.evidence[0].ruleId === "context.previous-explicit-navigation");
      check("follow-up-context-assumption-is-preserved-within-assumption-bound",
        boundedFollowUp.assumptions.length === MAX_ASSUMPTIONS &&
        boundedFollowUp.assumptions[0].includes("पिछली स्पष्ट User Navigation Request"));
    } catch (error) {
      check("bounded-context-provenance-regression-unexpected-error", false,
        error && error.message ? error.message : String(error));
    } finally {
      if (boundedEngine) await boundedEngine.dispose();
    }

    async function injectedDispatchRejected(injectedResult, expectedCode, inputText = "TTS खोलें") {
      let isolated = null;
      try {
        const injectedSymbolicEngine = {
          initialize() { return { state: "ready" }; },
          classify() { return { intent: "navigate", route: "jump-text" }; },
          reason() { return injectedResult; },
          diagnostics() {
            return {
              version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
              mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
              localOnly: true
            };
          },
          async dispose() { return true; }
        };
        isolated = createBrainReasoningEnginePart2({
          core: createTestCore(),
          host: globalThis,
          symbolicEngine: injectedSymbolicEngine
        });
        isolated.initialize();
        const result = isolated.analyze(inputText);
        return result.status === "failed" &&
          result.decision.validation.valid === false &&
          result.decision.validation.error.code === expectedCode &&
          result.decision.requiredSkill === null;
      } finally {
        if (isolated) await isolated.dispose();
      }
    }

    const forgedNavigation = {
      schema: "swar-sadhika.brain-symbolic-reasoning-result",
      schemaVersion: 1,
      mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
      intent: "navigate",
      status: "dispatch-required",
      answer: "Navigation प्रस्ताव",
      confidence: 1,
      facts: [],
      assumptions: [],
      evidence: [],
      requiredSkill: "main-brain.app-navigation",
      skillInput: { route: "javascript:alert(1)" },
      route: "javascript:alert(1)"
    };
    const forgedRouteRejected = await injectedDispatchRejected(
      forgedNavigation, "INVALID_DISPATCH_ROUTE"
    );
    check("forged-symbolic-navigation-route-is-rejected", forgedRouteRejected);

    const mismatchedSkillProposal = {
      ...forgedNavigation,
      requiredSkill: "main-brain.memory-search",
      skillInput: { query: "स्थानीय स्मृति", limit: 5 },
      route: "jump-text"
    };
    const mismatchedSkillRejected = await injectedDispatchRejected(
      mismatchedSkillProposal, "DISPATCH_SKILL_NOT_ALLOWED"
    );
    check("intent-mismatched-core-skill-proposal-is-rejected", mismatchedSkillRejected);

    const forgedSingingPreparation = {
      ...forgedNavigation,
      intent: "singing-prepare",
      requiredSkill: "brain-speech-singing.prepare",
      skillInput: { text: "ॐ नमः शिवाय", unexpected: true },
      route: null
    };
    const forgedSingingInputRejected = await injectedDispatchRejected(
      forgedSingingPreparation,
      "INVALID_SINGING_PREPARATION_INPUT",
      "गायन योजना बनाइए: ॐ नमः शिवाय"
    );
    check("singing-dispatch-rejects-unexpected-skill-input-properties", forgedSingingInputRejected);

    let invalidRoleRejected = false;
    try {
      engine.analyze({
        text: "उसे खोलें",
        context: { messages: [{ role: "system", content: "TTS खोलें" }] }
      });
    } catch (error) { invalidRoleRejected = error.code === "INVALID_CONTEXT_ROLE"; }
    check("context-rejects-untrusted-system-role", invalidRoleRejected);

    let oversizedContextRejected = false;
    try {
      engine.analyze({
        text: "नमस्कार",
        context: { messages: Array.from({ length: MAX_CONTEXT_MESSAGES + 1 }, () => ({
          role: "user", content: "नमस्कार"
        })) }
      });
    } catch (error) { oversizedContextRejected = error.code === "INVALID_REASONING_CONTEXT"; }
    check("context-window-is-bounded", oversizedContextRejected);

    const descriptor = engine.createCoreSkillDescriptor();
    check("core-descriptor-has-no-automatic-capabilities",
      descriptor.id === BRAIN_REASONING_ENGINE_ID_PART2 &&
      descriptor.risk === "medium" &&
      descriptor.capabilities.length === 0 &&
      typeof descriptor.execute === "function");

    const coreExecution = await descriptor.execute({
      taskId: "reasoning-selftest",
      input: { text: "2 + 2" },
      signal: new AbortController().signal
    });
    check("core-descriptor-executes-the-verified-reasoning-path",
      coreExecution.calculation && coreExecution.calculation.value === 4);

    const taskOutput = await engine.run("नमस्कार", { id: "reasoning-selftest-run" });
    check("run-dispatches-through-central-core",
      taskOutput.schema === "swar-sadhika.brain-reasoning-result" &&
      taskOutput.decision.kind === "respond");

    const contextualTaskOutput = await engine.run({
      text: "उसे खोलें",
      context: { messages: [{ role: "user", content: "TTS खोलें" }] }
    }, { id: "reasoning-selftest-context-run" });
    check("core-run-preserves-normalized-conversation-context",
      contextualTaskOutput.status === "dispatch-required" &&
      contextualTaskOutput.decision.kind === "dispatch" &&
      contextualTaskOutput.decision.skillInput.route === "jump-text" &&
      contextualTaskOutput.context.reference === "resolved");

    const singingTaskOutput = await engine.run("गायन योजना बनाइए: ॐ नमः शिवाय", {
      id: "reasoning-selftest-singing-run"
    });
    check("singing-preparation-dispatch-runs-through-central-core",
      singingTaskOutput.status === "dispatch-required" &&
      singingTaskOutput.decision.kind === "dispatch" &&
      singingTaskOutput.decision.requiredSkill === "brain-speech-singing.prepare" &&
      singingTaskOutput.decision.skillInput.text === "ॐ नमः शिवाय");

    let duplicateRejected = false;
    const duplicateCore = createTestCore();
    duplicateCore.registerModule({ id: BRAIN_REASONING_ENGINE_ID_PART2 });
    const duplicateEngine = createBrainReasoningEnginePart2({ core: duplicateCore, host: globalThis });
    try { duplicateEngine.initialize(); }
    catch (error) { duplicateRejected = error.code === "DUPLICATE_MODULE"; }
    check("duplicate-core-module-registration-is-rejected", duplicateRejected);
    await duplicateEngine.dispose();

    const diagnostics = engine.diagnostics();
    check("diagnostics-state-local-only-and-do-not-claim-neural-model",
      diagnostics.localOnly === true &&
      diagnostics.externalAiApi === false &&
      diagnostics.neuralModel === "not-installed" &&
      diagnostics.taskPlanner === "separate-module");

    await engine.dispose();
    await engine.dispose();
    check("dispose-unregisters-module-and-is-idempotent",
      engine.getStatus().state === "disposed" && core.modules.size === 0);
  } catch (error) {
    checks.push(Object.freeze({
      id: "reasoning-engine-selftest-unexpected-error",
      passed: false,
      message: error && error.message ? error.message : String(error)
    }));
  } finally {
    if (engine) {
      try { await engine.dispose(); } catch (_) {}
    }
  }

  const passed = checks.filter(item => item.passed).length;
  return Object.freeze({
    module: "brain-reasoning-engine-part2",
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    status: passed === checks.length ? "PASSED" : "FAILED",
    total: checks.length,
    passed,
    failed: checks.length - passed,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks)
  });
}
