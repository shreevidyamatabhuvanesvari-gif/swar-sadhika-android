/* Swar-Sadhika — Local Neuro-Symbolic Reasoning Engine Part 2.
 *
 * A Core-owned reasoning service combining deterministic symbolic intent
 * assessment, structured fact/evidence separation, contradiction detection,
 * bounded conditional rules, result validation and cooperative cancellation.
 *
 * This is not a general-purpose LLM. It does not invent missing facts, perform
 * network requests, load remote code, grant permissions or execute App actions.
 */

import {
  assertSafeBrainIdPart2,
  cloneSafeJsonPart2
} from "./brain-security-part2.js";
import {
  createBrainSymbolicReasoningEnginePart2
} from "./brain-symbolic-reasoning-engine-part2.js";

export const BRAIN_REASONING_ENGINE_VERSION_PART2 = "1.0.0";
export const BRAIN_REASONING_ENGINE_ID_PART2 = "brain.reasoning-engine";
export const BRAIN_REASONING_ENGINE_MODE_PART2 = "local-neuro-symbolic-evidence-analysis";

const RESULT_SCHEMA = "swar-sadhika.brain-reasoning-result";
const MODULE_TITLE = "Local Neuro-Symbolic Evidence Reasoning Engine";
const MAX_REQUEST_CHARS = 8000;
const MAX_CONTEXT_CHARS = 24000;
const MAX_FACTS = 80;
const MAX_EVIDENCE = 160;
const MAX_ASSUMPTIONS = 40;
const MAX_RULES = 80;
const MAX_TEXT_CHARS = 2000;
const MAX_NOTE_CHARS = 1200;
const MAX_RULE_ANTECEDENTS = 12;
const MAX_ACTIVE_TASKS = 32;
const SECRET_KEY_PATTERN = /(?:password|passwd|passphrase|secret|access.?token|refresh.?token|api.?key|private.?key|credential)/i;
const SOURCE_TYPES = new Set([
  "user-statement", "approved-knowledge-record", "manual-review",
  "regression-test", "app-observation", "calculation",
  "external-document", "unknown"
]);
const EVIDENCE_STANCES = new Set(["supports", "refutes"]);
const FACT_POLARITIES = new Set(["positive", "negative"]);
const RULE_TYPES = new Set(["implies"]);

export class BrainReasoningEngineErrorPart2 extends Error {
  constructor(message, code = "BRAIN_REASONING_ENGINE_ERROR", details = null, cause = null) {
    super(message);
    this.name = "BrainReasoningEngineErrorPart2";
    this.code = code;
    if (details !== null && details !== undefined) this.details = details;
    if (cause) this.cause = cause;
  }
}

function fail(message, code, details = null, cause = null) {
  throw new BrainReasoningEngineErrorPart2(message, code, details, cause);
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

function normalizeText(value, label, maximum, optional = false) {
  if (optional && value === undefined) return "";
  if (typeof value !== "string") fail(label + " string होना चाहिए।", "INVALID_REASONING_TEXT");
  const normalized = value.normalize("NFC").trim();
  if ((!optional && !normalized) || normalized.length > maximum) {
    fail(label + " खाली है या अनुमत आकार से बड़ा है।", "INVALID_REASONING_TEXT");
  }
  return normalized;
}

function assertNoSecrets(value, path = "reasoning", depth = 0) {
  if (depth > 18) fail("Reasoning input की nesting सीमा पार हुई।", "REASONING_DEPTH_LIMIT");
  if (!value || typeof value !== "object") return;
  for (const key of Object.keys(value)) {
    if (SECRET_KEY_PATTERN.test(key)) {
      fail("Credential-जैसी property अस्वीकृत है: " + path + "." + key, "SECRET_FIELD_REJECTED");
    }
    assertNoSecrets(value[key], path + "." + key, depth + 1);
  }
}

function assertOnlyKeys(value, allowed, label) {
  const unexpected = Object.keys(value).find(key => !allowed.has(key));
  if (unexpected) {
    fail(label + " में अज्ञात property है: " + unexpected, "UNKNOWN_REASONING_PROPERTY", {
      property: unexpected
    });
  }
}

function normalizeId(value, label) {
  return assertSafeBrainIdPart2(value, label);
}

function normalizeContext(value) {
  if (value === undefined) return freezeSafe({});
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("Reasoning context साधारण Object होना चाहिए।", "INVALID_REASONING_CONTEXT");
  }
  const context = freezeSafe(value);
  if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) {
    fail("Reasoning context अनुमत आकार से बड़ा है।", "REASONING_CONTEXT_TOO_LARGE");
  }
  return context;
}

function normalizeFact(input, index) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Fact " + index + " साधारण Object होना चाहिए।", "INVALID_REASONING_FACT");
  }
  assertOnlyKeys(input, new Set(["id", "statement", "subject", "predicate", "object", "polarity"]), "Fact " + index);
  const id = normalizeId(input.id, "Fact ID");
  const statement = normalizeText(input.statement, "Fact statement", MAX_TEXT_CHARS);
  const parts = ["subject", "predicate", "object"];
  const supplied = parts.filter(key => input[key] !== undefined);
  if (supplied.length !== 0 && supplied.length !== parts.length) {
    fail("Structured proposition में subject, predicate और object तीनों आवश्यक हैं।",
      "INCOMPLETE_PROPOSITION", { factId: id });
  }
  let proposition = null;
  let polarity = "neutral";
  if (supplied.length === parts.length) {
    proposition = Object.freeze({
      subject: normalizeText(input.subject, "Proposition subject", 240),
      predicate: normalizeText(input.predicate, "Proposition predicate", 240),
      object: normalizeText(input.object, "Proposition object", 500)
    });
    polarity = input.polarity === undefined ? "positive" : input.polarity;
    if (!FACT_POLARITIES.has(polarity)) {
      fail("Structured proposition polarity positive या negative होनी चाहिए।",
        "INVALID_PROPOSITION_POLARITY", { factId: id });
    }
  } else if (input.polarity !== undefined) {
    fail("Polarity केवल पूर्ण structured proposition के साथ स्वीकार्य है।",
      "POLARITY_WITHOUT_PROPOSITION", { factId: id });
  }
  return Object.freeze({ id, statement, proposition, polarity });
}

function normalizeEvidence(input, index, factIds) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Evidence " + index + " साधारण Object होना चाहिए।", "INVALID_REASONING_EVIDENCE");
  }
  assertOnlyKeys(input, new Set(["id", "factId", "stance", "source", "sourceType", "note"]), "Evidence " + index);
  const id = normalizeId(input.id, "Evidence ID");
  const factId = normalizeId(input.factId, "Evidence factId");
  if (!factIds.has(factId)) {
    fail("Evidence अनुपलब्ध Fact को संदर्भित करता है: " + factId,
      "EVIDENCE_FACT_NOT_FOUND", { evidenceId: id, factId });
  }
  if (!EVIDENCE_STANCES.has(input.stance)) {
    fail("Evidence stance supports या refutes होना चाहिए।", "INVALID_EVIDENCE_STANCE", { evidenceId: id });
  }
  if (!SOURCE_TYPES.has(input.sourceType)) {
    fail("Evidence sourceType स्वीकृत सूची में नहीं है।", "INVALID_EVIDENCE_SOURCE_TYPE", { evidenceId: id });
  }
  return Object.freeze({
    id,
    factId,
    stance: input.stance,
    source: normalizeText(input.source, "Evidence source", 240),
    sourceType: input.sourceType,
    note: normalizeText(input.note === undefined ? "" : input.note, "Evidence note", MAX_NOTE_CHARS, true),
    provenance: "caller-supplied-unverified"
  });
}

function normalizeAssumption(input, index) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Assumption " + index + " साधारण Object होना चाहिए।", "INVALID_REASONING_ASSUMPTION");
  }
  assertOnlyKeys(input, new Set(["id", "statement", "reason"]), "Assumption " + index);
  return Object.freeze({
    id: normalizeId(input.id, "Assumption ID"),
    statement: normalizeText(input.statement, "Assumption statement", MAX_TEXT_CHARS),
    reason: normalizeText(input.reason === undefined ? "" : input.reason, "Assumption reason", MAX_NOTE_CHARS, true),
    status: "UNVERIFIED_ASSUMPTION"
  });
}

function normalizeRule(input, index, factIds) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Rule " + index + " साधारण Object होना चाहिए।", "INVALID_REASONING_RULE");
  }
  assertOnlyKeys(input, new Set(["id", "type", "antecedentFactIds", "consequentFactId"]), "Rule " + index);
  const id = normalizeId(input.id, "Rule ID");
  if (!RULE_TYPES.has(input.type)) {
    fail("केवल सीमित 'implies' rule स्वीकार्य है।", "UNSUPPORTED_REASONING_RULE", { ruleId: id });
  }
  if (!Array.isArray(input.antecedentFactIds) ||
      input.antecedentFactIds.length < 1 ||
      input.antecedentFactIds.length > MAX_RULE_ANTECEDENTS) {
    fail("Rule antecedents की संख्या 1 से " + MAX_RULE_ANTECEDENTS + " के बीच होनी चाहिए।",
      "INVALID_RULE_ANTECEDENTS", { ruleId: id });
  }
  const antecedentFactIds = input.antecedentFactIds.map(item => normalizeId(item, "Rule antecedent Fact ID"));
  if (new Set(antecedentFactIds).size !== antecedentFactIds.length) {
    fail("Rule में duplicate antecedent Fact ID मिली।", "DUPLICATE_RULE_ANTECEDENT", { ruleId: id });
  }
  const consequentFactId = normalizeId(input.consequentFactId, "Rule consequent Fact ID");
  if (!factIds.has(consequentFactId) || antecedentFactIds.some(id => !factIds.has(id))) {
    fail("Rule किसी अनुपलब्ध Fact को संदर्भित करता है।", "RULE_FACT_NOT_FOUND", { ruleId: id });
  }
  if (antecedentFactIds.includes(consequentFactId)) {
    fail("Rule का consequent उसके antecedents में शामिल नहीं हो सकता।", "SELF_REFERENTIAL_RULE", { ruleId: id });
  }
  return Object.freeze({
    id,
    type: input.type,
    antecedentFactIds: Object.freeze(antecedentFactIds),
    consequentFactId,
    provenance: "caller-declared-rule"
  });
}

function normalizeReasoningInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Reasoning input साधारण Object होना चाहिए।", "INVALID_REASONING_INPUT");
  }
  const safe = cloneSafeJsonPart2(input);
  assertNoSecrets(safe);
  assertOnlyKeys(safe, new Set(["request", "context", "facts", "evidence", "assumptions", "rules"]), "Reasoning input");
  const request = normalizeText(safe.request, "User request", MAX_REQUEST_CHARS);
  const context = normalizeContext(safe.context);
  const rawFacts = safe.facts === undefined ? [] : safe.facts;
  const rawEvidence = safe.evidence === undefined ? [] : safe.evidence;
  const rawAssumptions = safe.assumptions === undefined ? [] : safe.assumptions;
  const rawRules = safe.rules === undefined ? [] : safe.rules;
  if (!Array.isArray(rawFacts) || rawFacts.length > MAX_FACTS) {
    fail("Facts की संख्या 0 से " + MAX_FACTS + " के बीच होनी चाहिए।", "INVALID_FACTS_LIST");
  }
  if (!Array.isArray(rawEvidence) || rawEvidence.length > MAX_EVIDENCE) {
    fail("Evidence records की संख्या 0 से " + MAX_EVIDENCE + " के बीच होनी चाहिए।", "INVALID_EVIDENCE_LIST");
  }
  if (!Array.isArray(rawAssumptions) || rawAssumptions.length > MAX_ASSUMPTIONS) {
    fail("Assumptions की संख्या 0 से " + MAX_ASSUMPTIONS + " के बीच होनी चाहिए।", "INVALID_ASSUMPTIONS_LIST");
  }
  if (!Array.isArray(rawRules) || rawRules.length > MAX_RULES) {
    fail("Rules की संख्या 0 से " + MAX_RULES + " के बीच होनी चाहिए।", "INVALID_RULES_LIST");
  }

  const facts = rawFacts.map(normalizeFact);
  const factIds = new Set();
  for (const fact of facts) {
    if (factIds.has(fact.id)) fail("Duplicate Fact ID मिली: " + fact.id, "DUPLICATE_FACT_ID");
    factIds.add(fact.id);
  }
  const evidence = rawEvidence.map((item, index) => normalizeEvidence(item, index, factIds));
  const evidenceIds = new Set();
  for (const item of evidence) {
    if (evidenceIds.has(item.id)) fail("Duplicate Evidence ID मिली: " + item.id, "DUPLICATE_EVIDENCE_ID");
    evidenceIds.add(item.id);
  }
  const assumptions = rawAssumptions.map(normalizeAssumption);
  const assumptionIds = new Set();
  for (const item of assumptions) {
    if (assumptionIds.has(item.id)) fail("Duplicate Assumption ID मिली: " + item.id, "DUPLICATE_ASSUMPTION_ID");
    assumptionIds.add(item.id);
  }
  const rules = rawRules.map((item, index) => normalizeRule(item, index, factIds));
  const ruleIds = new Set();
  for (const rule of rules) {
    if (ruleIds.has(rule.id)) fail("Duplicate Rule ID मिली: " + rule.id, "DUPLICATE_RULE_ID");
    ruleIds.add(rule.id);
  }
  return Object.freeze({
    request, context,
    facts: Object.freeze(facts),
    evidence: Object.freeze(evidence),
    assumptions: Object.freeze(assumptions),
    rules: Object.freeze(rules)
  });
}

function propositionKey(proposition) {
  if (!proposition) return "";
  return [proposition.subject, proposition.predicate, proposition.object]
    .map(value => value.normalize("NFC").trim().toLocaleLowerCase())
    .join("\u001f");
}

function findContradictions(facts) {
  const groups = new Map();
  for (const fact of facts) {
    const key = propositionKey(fact.proposition);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(fact);
  }
  const contradictions = [];
  for (const group of groups.values()) {
    const positive = group.filter(item => item.polarity === "positive");
    const negative = group.filter(item => item.polarity === "negative");
    for (const left of positive) {
      for (const right of negative) {
        contradictions.push(Object.freeze({
          id: "contradiction:" + left.id + ":" + right.id,
          factIds: Object.freeze([left.id, right.id]),
          proposition: left.proposition,
          positiveFactId: left.id,
          negativeFactId: right.id,
          status: "UNRESOLVED_CONTRADICTION",
          resolution: "manual-evidence-review-required"
        }));
      }
    }
  }
  return Object.freeze(contradictions);
}

function evaluateFacts(facts, evidence) {
  const byFact = new Map();
  for (const record of evidence) {
    if (!byFact.has(record.factId)) byFact.set(record.factId, []);
    byFact.get(record.factId).push(record);
  }
  return Object.freeze(facts.map(fact => {
    const records = byFact.get(fact.id) || [];
    const supporting = records.filter(record => record.stance === "supports");
    const refuting = records.filter(record => record.stance === "refutes");
    let status = "UNSUBSTANTIATED";
    if (supporting.length && refuting.length) status = "CONTESTED";
    else if (supporting.length) status = "SUPPORTED_BY_SUPPLIED_EVIDENCE";
    else if (refuting.length) status = "REFUTED_BY_SUPPLIED_EVIDENCE";
    return Object.freeze({
      factId: fact.id,
      status,
      supportEvidenceIds: Object.freeze(supporting.map(item => item.id)),
      refuteEvidenceIds: Object.freeze(refuting.map(item => item.id)),
      supportCount: supporting.length,
      refuteCount: refuting.length,
      evidenceBalance: records.length ? Number((supporting.length / records.length).toFixed(4)) : null,
      factualVerification: "not-established-by-this-engine"
    });
  }));
}

function evaluateRules(rules, evaluations, contradictions) {
  const byFact = new Map(evaluations.map(item => [item.factId, item]));
  const conflicted = new Set(contradictions.flatMap(item => item.factIds));
  return Object.freeze(rules.map(rule => {
    const premises = rule.antecedentFactIds.map(id => byFact.get(id));
    const allSupported = premises.every(item =>
      item && item.status === "SUPPORTED_BY_SUPPLIED_EVIDENCE" && !conflicted.has(item.factId));
    const blocked = premises.filter(item =>
      !item || item.status !== "SUPPORTED_BY_SUPPLIED_EVIDENCE" || conflicted.has(item.factId)
    ).map(item => item ? item.factId : "missing");
    return Object.freeze({
      ruleId: rule.id,
      type: rule.type,
      antecedentFactIds: rule.antecedentFactIds,
      consequentFactId: rule.consequentFactId,
      status: allSupported ? "CONDITIONAL_INFERENCE_AVAILABLE" : "BLOCKED_INSUFFICIENT_PREMISES",
      conditional: true,
      provenance: rule.provenance,
      blockedPremiseFactIds: Object.freeze(blocked),
      note: allSupported
        ? "यह caller-declared rule और supplied premises पर आधारित conditional inference है; rule स्वतंत्र रूप से सत्यापित नहीं है।"
        : "सभी antecedent Facts supplied evidence से समर्थित और contradiction-free होने चाहिए।"
    });
  }));
}

function compactIntentAssessment(result) {
  if (!result || typeof result !== "object") return null;
  return Object.freeze({
    engine: result.engine || "symbolic-reasoner",
    intent: typeof result.intent === "string" ? result.intent : "unknown",
    status: typeof result.status === "string" ? result.status : "unknown",
    confidence: Number.isFinite(result.confidence) ? Math.max(0, Math.min(1, result.confidence)) : 0,
    requiredSkill: typeof result.requiredSkill === "string" ? result.requiredSkill : null,
    authority: "intent-assessment-only"
  });
}

function summarizeAnalysis(input, intent, evaluations, contradictions, inferences) {
  if (contradictions.length) {
    return Object.freeze({
      status: "CONFLICTED",
      message: "दिए गए structured propositions में विरोधी दावे मिले हैं। निष्कर्ष से पहले स्रोतों की समीक्षा आवश्यक है।",
      automaticConclusion: false,
      reviewRequired: true
    });
  }
  if (!input.facts.length) {
    return Object.freeze({
      status: "NEEDS_EVIDENCE",
      message: "Intent का आकलन हुआ, पर जाँचने योग्य Facts उपलब्ध नहीं हैं। प्रमाण के बिना तथ्यात्मक निष्कर्ष प्रस्तुत नहीं किया गया।",
      automaticConclusion: false,
      reviewRequired: true
    });
  }
  const supported = evaluations.filter(item => item.status === "SUPPORTED_BY_SUPPLIED_EVIDENCE").length;
  const refuted = evaluations.filter(item => item.status === "REFUTED_BY_SUPPLIED_EVIDENCE").length;
  const contested = evaluations.filter(item => item.status === "CONTESTED").length;
  const unsubstantiated = evaluations.filter(item => item.status === "UNSUBSTANTIATED").length;
  const allHaveEvidence = evaluations.every(item =>
    item.status !== "UNSUBSTANTIATED" && item.status !== "CONTESTED");
  return Object.freeze({
    status: allHaveEvidence ? "EVIDENCE_PRESENT_REVIEW_REQUIRED" : "PARTIAL_EVIDENCE",
    message: "स्थानीय तर्क-विश्लेषण पूरा हुआ। " + supported + " Fact supplied evidence से समर्थित, " +
      refuted + " refuted और " + (contested + unsubstantiated) +
      " को अतिरिक्त समीक्षा की आवश्यकता है। Evidence caller-supplied है; स्वतंत्र सत्यापन स्थापित नहीं है।",
    automaticConclusion: false,
    reviewRequired: true,
    counts: Object.freeze({
      facts: input.facts.length, supported, refuted, contested, unsubstantiated,
      conditionalInferencesAvailable: inferences.filter(item =>
        item.status === "CONDITIONAL_INFERENCE_AVAILABLE").length
    }),
    intent: intent ? intent.intent : "unclassified"
  });
}

function analyzeNormalized(input, symbolicEngine) {
  let intentAssessment = null;
  let symbolicError = null;
  if (symbolicEngine && typeof symbolicEngine.reason === "function") {
    try {
      intentAssessment = compactIntentAssessment(symbolicEngine.reason(input.request));
    } catch (error) {
      symbolicError = Object.freeze({
        code: typeof error?.code === "string" ? error.code : "SYMBOLIC_ENGINE_FAILED",
        message: typeof error?.message === "string" ? error.message.slice(0, 300) : "Symbolic assessment unavailable."
      });
    }
  }
  const evaluations = evaluateFacts(input.facts, input.evidence);
  const contradictions = findContradictions(input.facts);
  const inferences = evaluateRules(input.rules, evaluations, contradictions);
  const missingEvidenceFactIds = evaluations
    .filter(item => item.status === "UNSUBSTANTIATED" || item.status === "CONTESTED")
    .map(item => item.factId);
  const decision = summarizeAnalysis(input, intentAssessment, evaluations, contradictions, inferences);
  return freezeSafe({
    schema: RESULT_SCHEMA,
    schemaVersion: 1,
    engine: BRAIN_REASONING_ENGINE_ID_PART2,
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    mode: BRAIN_REASONING_ENGINE_MODE_PART2,
    localOnly: true,
    externalAiApi: false,
    cloudInference: false,
    request: input.request,
    context: input.context,
    intentAssessment,
    symbolicError,
    facts: input.facts,
    evidence: input.evidence,
    assumptions: input.assumptions,
    evaluations,
    contradictions,
    conditionalInferences: inferences,
    missingEvidenceFactIds,
    decision,
    auditSteps: Object.freeze([
      "input-validated-and-bounded",
      "facts-evidence-assumptions-separated",
      "structured-propositions-compared",
      "support-and-refutation-counted",
      "caller-declared-rules-evaluated-conditionally",
      "missing-evidence-and-limitations-reported"
    ]),
    limitations: Object.freeze([
      "Evidence sources are caller-supplied; this engine does not independently authenticate documents or people.",
      "Caller-declared rules are evaluated conditionally and are not treated as independently validated laws.",
      "No neural language model or external AI service is used by this module.",
      "The engine does not execute actions, grant capabilities or activate learning candidates."
    ]),
    authority: Object.freeze({
      factualTruth: "not-asserted",
      inference: "conditional-only",
      execution: "central-core-only",
      permissionGranting: false
    })
  });
}

export function validateBrainReasoningResultPart2(input) {
  const checks = [];
  const add = (id, passed) => checks.push(Object.freeze({ id, passed: Boolean(passed) }));
  let result;
  try { result = cloneSafeJsonPart2(input); }
  catch (_) {
    return Object.freeze({
      status: "FAILED", total: 1, passed: 0, failed: 1,
      checks: Object.freeze([Object.freeze({ id: "result-is-safe-json", passed: false })])
    });
  }
  const isObject = result && typeof result === "object" && !Array.isArray(result);
  add("result-is-an-object", isObject);
  if (!isObject) return Object.freeze({
    status: "FAILED", total: checks.length, passed: 0, failed: checks.length, checks: Object.freeze(checks)
  });
  add("result-schema-is-supported", result.schema === RESULT_SCHEMA && result.schemaVersion === 1);
  add("result-identity-is-supported", result.engine === BRAIN_REASONING_ENGINE_ID_PART2 &&
    result.version === BRAIN_REASONING_ENGINE_VERSION_PART2);
  add("result-declares-local-only", result.localOnly === true &&
    result.externalAiApi === false && result.cloudInference === false);
  add("facts-evidence-and-assumptions-remain-separate",
    Array.isArray(result.facts) && Array.isArray(result.evidence) &&
    Array.isArray(result.assumptions) && Array.isArray(result.evaluations));
  add("contradictions-are-explicit", Array.isArray(result.contradictions));
  add("inferences-are-conditional", Array.isArray(result.conditionalInferences) &&
    result.conditionalInferences.every(item => item.conditional === true));
  add("automatic-conclusion-is-disabled", result.decision &&
    result.decision.automaticConclusion === false && result.decision.reviewRequired === true);
  add("execution-and-permission-authority-remain-protected", result.authority &&
    result.authority.execution === "central-core-only" && result.authority.permissionGranting === false);
  const passed = checks.filter(item => item.passed).length;
  const failed = checks.length - passed;
  return Object.freeze({
    status: failed === 0 ? "PASSED" : "FAILED",
    total: checks.length, passed, failed, checks: Object.freeze(checks)
  });
}

function validateCore(core) {
  const required = ["getStatus", "registerModule", "unregisterModule", "listModules", "runTask", "cancelTask"];
  if (!core || typeof core !== "object") fail("Reasoning Engine को वास्तविक Central Brain Core चाहिए।", "CORE_CONTRACT_REQUIRED");
  const missing = required.filter(name => typeof core[name] !== "function");
  if (missing.length) {
    fail("Central Brain Core contract में methods अनुपस्थित हैं: " + missing.join(", "),
      "CORE_CONTRACT_INCOMPLETE", { missing });
  }
}

function makeTaskId(host, sequence) {
  const dateRef = host && host.Date && typeof host.Date.now === "function" ? host.Date : Date;
  const cryptoRef = host && host.crypto;
  const suffix = cryptoRef && typeof cryptoRef.randomUUID === "function"
    ? cryptoRef.randomUUID().replace(/-/g, "").slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return "reasoning-task-" + Number(dateRef.now()).toString(36) + "-" +
    Number(sequence).toString(36) + "-" + suffix;
}

export function createBrainReasoningEnginePart2(options = {}) {
  const core = options.core;
  const host = options.host || globalThis;
  validateCore(core);
  const ownsSymbolicEngine = !options.symbolicEngine;
  const symbolicEngine = options.symbolicEngine || createBrainSymbolicReasoningEnginePart2({ host });
  if (!symbolicEngine || typeof symbolicEngine.reason !== "function") {
    fail("Symbolic Reasoning dependency को reason(text) method देना आवश्यक है。",
      "SYMBOLIC_ENGINE_CONTRACT_REQUIRED");
  }

  let state = "new";
  let registered = false;
  let sequence = 0;
  let initializationPromise = null;
  let disposalPromise = null;
  const activeTasks = new Map();

  function assertNotDisposed() {
    if (state === "disposed" || state === "disposing") {
      fail("Reasoning Engine बंद किया जा चुका है।", "REASONING_ENGINE_DISPOSED");
    }
  }

  function assertReady() {
    assertNotDisposed();
    if (state !== "ready") fail("Reasoning Engine Initialize नहीं हुआ है।", "REASONING_ENGINE_NOT_READY");
    if (core.getStatus()?.state !== "ready") fail("Central Brain Core Ready स्थिति में नहीं है।", "CORE_NOT_READY");
  }

  function analyze(input) {
    assertReady();
    return analyzeNormalized(normalizeReasoningInput(input), symbolicEngine);
  }

  function createCoreSkillDescriptor() {
    assertNotDisposed();
    return Object.freeze({
      id: BRAIN_REASONING_ENGINE_ID_PART2,
      title: MODULE_TITLE,
      version: BRAIN_REASONING_ENGINE_VERSION_PART2,
      risk: "medium",
      capabilities: Object.freeze([]),
      enabled: true,
      execute: async context => {
        if (!context || !context.input || context.input.operation !== "analyze") {
          fail("Reasoning Skill में समर्थित operation 'analyze' आवश्यक है।", "UNKNOWN_REASONING_OPERATION");
        }
        if (context.signal?.aborted) fail("Reasoning Task प्रारंभ होने से पहले रद्द हुआ।", "TASK_ABORTED");
        const result = analyze(context.input.request);
        if (context.signal?.aborted) fail("Reasoning Task के दौरान रद्द हुआ।", "TASK_ABORTED");
        return result;
      }
    });
  }

  async function initialize() {
    assertNotDisposed();
    if (state === "ready") return diagnostics();
    if (initializationPromise) return initializationPromise;
    state = "initializing";
    initializationPromise = (async () => {
      try {
        if (core.getStatus()?.state !== "ready") fail("पहले Central Brain Core Initialize करना आवश्यक है।", "CORE_NOT_READY");
        if (core.listModules().some(item => item.id === BRAIN_REASONING_ENGINE_ID_PART2)) {
          fail("Reasoning Engine ID पहले से Core में पंजीकृत है।", "DUPLICATE_REASONING_MODULE");
        }
        core.registerModule(createCoreSkillDescriptor());
        registered = true;
        state = "ready";
        return diagnostics();
      } catch (error) {
        if (registered) {
          try { core.unregisterModule(BRAIN_REASONING_ENGINE_ID_PART2); } catch (_) {}
          registered = false;
        }
        state = "failed";
        initializationPromise = null;
        if (error instanceof BrainReasoningEngineErrorPart2) throw error;
        throw new BrainReasoningEngineErrorPart2(
          "Reasoning Engine का Core registration विफल हुआ।",
          "REASONING_ENGINE_INIT_FAILED", null, error
        );
      }
    })();
    return initializationPromise;
  }

  async function run(input, taskOptions = {}) {
    assertReady();
    const safeInput = cloneSafeJsonPart2(input);
    if (activeTasks.size >= MAX_ACTIVE_TASKS) fail("बहुत अधिक Reasoning Tasks सक्रिय हैं।", "REASONING_TASK_LIMIT");
    const taskId = taskOptions.id || makeTaskId(host, ++sequence);
    assertSafeBrainIdPart2(taskId, "Reasoning Task ID");
    if (activeTasks.has(taskId)) fail("Reasoning Task ID पहले से सक्रिय है।", "DUPLICATE_TASK_ID");
    const promise = core.runTask(BRAIN_REASONING_ENGINE_ID_PART2,
      { operation: "analyze", request: safeInput }, { id: taskId });
    activeTasks.set(taskId, promise);
    try {
      const completed = await promise;
      return completed.output;
    } finally {
      activeTasks.delete(taskId);
    }
  }

  async function cancelActiveTasks(reason = "reasoning-engine-paused") {
    assertReady();
    const pending = [...activeTasks.entries()];
    for (const [taskId] of pending) {
      try { core.cancelTask(taskId, reason); } catch (_) {}
    }
    if (pending.length) await Promise.allSettled(pending.map(([, promise]) => promise));
    return pending.length;
  }

  function diagnostics() {
    return Object.freeze({
      id: BRAIN_REASONING_ENGINE_ID_PART2,
      version: BRAIN_REASONING_ENGINE_VERSION_PART2,
      state,
      initialized: state === "ready",
      registeredWithCore: registered,
      coreState: core.getStatus()?.state || "unavailable",
      mode: BRAIN_REASONING_ENGINE_MODE_PART2,
      localOnly: true,
      externalAiApi: false,
      cloudInference: false,
      networkAccess: "none",
      symbolicReasoner: "delegated-local-engine",
      factEvidenceSeparation: true,
      structuredContradictionDetection: true,
      conditionalRuleEvaluation: true,
      automaticFactualConclusion: false,
      permissionGranting: false,
      actionExecution: false,
      neuralModelRuntime: "separate-module-not-invoked",
      activeTaskCount: activeTasks.size,
      maximumActiveTasks: MAX_ACTIVE_TASKS
    });
  }

  function dispose() {
    if (disposalPromise) return disposalPromise;
    if (state === "disposed") return Promise.resolve(false);
    state = "disposing";
    disposalPromise = (async () => {
      const pending = [...activeTasks.entries()];
      for (const [taskId] of pending) {
        try { core.cancelTask(taskId, "reasoning-engine-disposed"); } catch (_) {}
      }
      if (pending.length) await Promise.allSettled(pending.map(([, promise]) => promise));
      if (registered) {
        try { core.unregisterModule(BRAIN_REASONING_ENGINE_ID_PART2); } catch (_) {}
        registered = false;
      }
      if (ownsSymbolicEngine && typeof symbolicEngine.dispose === "function") {
        try { await symbolicEngine.dispose(); } catch (_) {}
      }
      state = "disposed";
      return true;
    })();
    return disposalPromise;
  }

  return Object.freeze({
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    id: BRAIN_REASONING_ENGINE_ID_PART2,
    initialize, analyze, run, createCoreSkillDescriptor, cancelActiveTasks, diagnostics, dispose
  });
}

function createFakeReasoningCore(initialState = "ready") {
  const modules = new Map();
  const tasks = new Map();
  let state = initialState;
  return {
    modules, tasks,
    getStatus: () => Object.freeze({ state }),
    listModules: () => Object.freeze([...modules.values()].map(item => ({
      id: item.id, title: item.title, version: item.version,
      risk: item.risk, capabilities: item.capabilities, enabled: item.enabled !== false
    }))),
    registerModule(descriptor) {
      if (modules.has(descriptor.id)) fail("Duplicate fake Core module.", "DUPLICATE_MODULE");
      modules.set(descriptor.id, descriptor);
      return { id: descriptor.id };
    },
    unregisterModule(id) { return modules.delete(id); },
    runTask(moduleId, input, taskOptions = {}) {
      const descriptor = modules.get(moduleId);
      if (!descriptor) fail("Fake Core module not found.", "MODULE_NOT_REGISTERED");
      const taskId = taskOptions.id;
      if (tasks.has(taskId)) fail("Duplicate fake task.", "DUPLICATE_TASK_ID");
      const controller = new AbortController();
      const task = { controller, promise: null };
      tasks.set(taskId, task);
      task.promise = Promise.resolve()
        .then(() => descriptor.execute({ input, signal: controller.signal, taskId }))
        .then(output => ({ taskId, moduleId, status: "completed", output }))
        .finally(() => tasks.delete(taskId));
      return task.promise;
    },
    cancelTask(taskId, reason = "cancelled") {
      const task = tasks.get(taskId);
      if (!task) return false;
      task.controller.abort(reason);
      return true;
    },
    setState(value) { state = value; }
  };
}

function baseReasoningInput() {
  return {
    request: "दिए गए प्रमाणों के आधार पर दावों का विश्लेषण करें।",
    context: { locale: "hi-IN", source: "reasoning-self-test" },
    facts: [
      { id: "fact.rain", statement: "आज वर्षा हुई।", subject: "आज", predicate: "वर्षा", object: "हुई", polarity: "positive" },
      { id: "fact.no-rain", statement: "आज वर्षा नहीं हुई।", subject: "आज", predicate: "वर्षा", object: "हुई", polarity: "negative" },
      { id: "fact.umbrella", statement: "छाता साथ रखा गया।" }
    ],
    evidence: [
      { id: "evidence.rain", factId: "fact.rain", stance: "supports", source: "स्थानीय निरीक्षण", sourceType: "app-observation" },
      { id: "evidence.umbrella", factId: "fact.umbrella", stance: "supports", source: "उपयोगकर्ता का कथन", sourceType: "user-statement" }
    ],
    assumptions: [
      { id: "assumption.weather", statement: "निरीक्षण का स्थान उपयोगकर्ता का वर्तमान स्थान है।",
        reason: "स्थान संदर्भ अलग से सत्यापित होना शेष है।" }
    ],
    rules: [
      { id: "rule.rain-implies-wet", type: "implies",
        antecedentFactIds: ["fact.rain"], consequentFactId: "fact.umbrella" }
    ]
  };
}

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push({
    id, passed: Boolean(passed), ...(message ? { message } : {})
  });
  const core = createFakeReasoningCore();
  let engine = null;

  try {
    let invalidCoreRejected = false;
    try { createBrainReasoningEnginePart2({ core: {} }); }
    catch (error) { invalidCoreRejected = error.code === "CORE_CONTRACT_INCOMPLETE" ||
      error.code === "CORE_CONTRACT_REQUIRED"; }
    check("engine-requires-central-core-contract", invalidCoreRejected);

    let symbolicDependencyRejected = false;
    try {
      createBrainReasoningEnginePart2({ core, symbolicEngine: { classify() { return {}; } } });
    } catch (error) { symbolicDependencyRejected = error.code === "SYMBOLIC_ENGINE_CONTRACT_REQUIRED"; }
    check("symbolic-dependency-contract-is-validated", symbolicDependencyRejected);

    let readinessRejected = false;
    try { await createBrainReasoningEnginePart2({ core: createFakeReasoningCore("new") }).initialize(); }
    catch (error) { readinessRejected = error.code === "CORE_NOT_READY"; }
    check("engine-requires-ready-core", readinessRejected);

    engine = createBrainReasoningEnginePart2({ core });
    await engine.initialize();
    check("engine-registers-one-core-owned-module",
      core.modules.has(BRAIN_REASONING_ENGINE_ID_PART2) && engine.diagnostics().registeredWithCore);

    const result = engine.analyze(baseReasoningInput());
    const validation = validateBrainReasoningResultPart2(result);
    check("structured-input-produces-valid-local-result",
      result.schema === RESULT_SCHEMA && result.localOnly && validation.status === "PASSED");
    check("facts-evidence-and-assumptions-remain-separated",
      result.facts.length === 3 && result.evidence.length === 2 &&
      result.assumptions.length === 1 && result.evaluations.length === 3);
    check("opposing-structured-propositions-are-detected",
      result.contradictions.length === 1 &&
      result.contradictions[0].factIds.includes("fact.rain") &&
      result.contradictions[0].factIds.includes("fact.no-rain"));
    check("unsupported-facts-remain-unsubstantiated",
      result.evaluations.find(item => item.factId === "fact.umbrella").status === "SUPPORTED_BY_SUPPLIED_EVIDENCE" &&
      result.evaluations.find(item => item.factId === "fact.no-rain").status === "UNSUBSTANTIATED");
    check("conditional-rule-is-blocked-by-contradictory-premise",
      result.conditionalInferences[0].status === "BLOCKED_INSUFFICIENT_PREMISES");

    const nonConflicted = baseReasoningInput();
    nonConflicted.facts = [nonConflicted.facts[0], nonConflicted.facts[2]];
    const inferred = engine.analyze(nonConflicted);
    check("rule-fires-only-as-a-conditional-inference",
      inferred.conditionalInferences[0].status === "CONDITIONAL_INFERENCE_AVAILABLE" &&
      inferred.conditionalInferences[0].conditional &&
      inferred.decision.automaticConclusion === false);

    const noEvidence = engine.analyze({ request: "इसका उत्तर दीजिए।" });
    check("missing-evidence-does-not-create-facts",
      noEvidence.decision.status === "NEEDS_EVIDENCE" && noEvidence.facts.length === 0 &&
      noEvidence.decision.automaticConclusion === false);

    let missingEvidenceReferenceRejected = false;
    try {
      const invalid = baseReasoningInput();
      invalid.evidence[0].factId = "fact.missing";
      engine.analyze(invalid);
    } catch (error) { missingEvidenceReferenceRejected = error.code === "EVIDENCE_FACT_NOT_FOUND"; }
    check("evidence-cannot-reference-missing-fact", missingEvidenceReferenceRejected);

    let secretRejected = false;
    try { engine.analyze({ request: "विश्लेषण करें।", context: { apiKey: "never-store" } }); }
    catch (error) { secretRejected = error.code === "SECRET_FIELD_REJECTED"; }
    check("credential-shaped-context-is-rejected", secretRejected);

    let executablePropertyRejected = false;
    try {
      const invalid = baseReasoningInput();
      invalid.facts[0].script = "return true";
      engine.analyze(invalid);
    } catch (error) { executablePropertyRejected = error.code === "UNKNOWN_REASONING_PROPERTY"; }
    check("executable-or-unknown-fact-properties-are-rejected", executablePropertyRejected);

    const coreResult = await engine.run({ request: "नमस्कार।" });
    check("reasoning-runs-through-central-core-task-api",
      coreResult.schema === RESULT_SCHEMA && coreResult.authority.execution === "central-core-only");
    check("intent-assessment-delegates-to-symbolic-engine",
      coreResult.intentAssessment && coreResult.intentAssessment.intent === "greeting" &&
      coreResult.intentAssessment.authority === "intent-assessment-only");

    const tampered = cloneSafeJsonPart2(result);
    tampered.decision.automaticConclusion = true;
    check("result-validator-rejects-automatic-conclusion",
      validateBrainReasoningResultPart2(tampered).status === "FAILED");
    check("engine-does-not-claim-external-or-neural-inference",
      engine.diagnostics().externalAiApi === false &&
      engine.diagnostics().cloudInference === false &&
      engine.diagnostics().neuralModelRuntime === "separate-module-not-invoked");

    const firstDispose = await engine.dispose();
    const secondDispose = await engine.dispose();
    check("dispose-unregisters-module-and-is-idempotent",
      firstDispose === true && secondDispose === true &&
      engine.diagnostics().state === "disposed" &&
      !core.modules.has(BRAIN_REASONING_ENGINE_ID_PART2));
  } catch (error) {
    checks.push({
      id: "reasoning-engine-self-test-unexpected-error",
      passed: false,
      message: error && error.message ? error.message : String(error)
    });
  } finally {
    if (engine) {
      try { await engine.dispose(); } catch (_) {}
    }
  }

  return Object.freeze({
    module: "brain-reasoning-engine-part2",
    version: BRAIN_REASONING_ENGINE_VERSION_PART2,
    status: checks.every(item => item.passed) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks.map(item => Object.freeze({ ...item })))
  });
}
