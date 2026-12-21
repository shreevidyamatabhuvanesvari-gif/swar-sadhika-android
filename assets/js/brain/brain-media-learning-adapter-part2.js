/* Swar-Sadhika AI Brain — Local Media Learning Adapter Part 2.
 *
 * Accepts user-provided media after explicit consent, routes processing through
 * the Central Brain Core, and turns reviewed observations into controlled
 * Learning Engine candidates. Original media bytes are session-only and are
 * never written to Learning/Memory storage by this adapter.
 *
 * This module does not implement transcription, OCR, vision, audio feature
 * extraction, model inference, training, automatic approval, or activation.
 * Those capabilities require an independently audited local processor.
 */

import {
  assertSafeBrainIdPart2,
  cloneSafeJsonPart2
} from "./brain-security-part2.js";
import { createBrainLearningEnginePart2 } from "./brain-learning-engine-part2.js";

export const BRAIN_MEDIA_LEARNING_VERSION_PART2 = "1.0.0";
export const BRAIN_MEDIA_LEARNING_ID_PART2 = "brain.media-learning";
export const BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2 = "brain.media-learning-audio";
export const BRAIN_MEDIA_LEARNING_MODE_PART2 = "consented-local-media-to-learning-candidate";

const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_PENDING_MEDIA = 8;
const MAX_PENDING_ANALYSES = 32;
const MAX_SUMMARY_CHARS = 4000;
const MAX_TRANSCRIPT_CHARS = 12000;
const MAX_OBSERVATIONS = 24;
const MAX_OBSERVATION_CHARS = 1200;
const MAX_TITLE_CHARS = 180;
const CONSENT_TTL_MS = 60000;
const HANDLE_TTL_MS = 5 * 60 * 1000;
const ANALYSIS_TTL_MS = 10 * 60 * 1000;
const ALLOWED_GESTURES = new Set(["click", "pointerup", "keydown"]);
const ANALYSIS_CAPABILITIES = new Set(["audio.analyze"]);
const MIME_BY_EXTENSION = Object.freeze({
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac",
  ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", mp4a: "audio/mp4",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  ogv: "video/ogg", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif"
});

export class BrainMediaLearningErrorPart2 extends Error {
  constructor(message, code = "BRAIN_MEDIA_LEARNING_ERROR", details = null, retryable = false, cause = null) {
    super(message);
    this.name = "BrainMediaLearningErrorPart2";
    this.code = code;
    this.retryable = Boolean(retryable);
    if (details !== null && details !== undefined) this.details = details;
    if (cause) this.cause = cause;
  }
}

function fail(message, code, details = null, retryable = false, cause = null) {
  throw new BrainMediaLearningErrorPart2(message, code, details, retryable, cause);
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function safeText(value, label, maximum, optional = false) {
  if (optional && (value === undefined || value === null || value === "")) return "";
  if (typeof value !== "string") fail(label + " पाठ होना चाहिए।", "INVALID_MEDIA_TEXT");
  const result = value.normalize("NFC").trim();
  if ((!optional && !result) || result.length > maximum) {
    fail(label + " खाली है या अनुमत आकार से बड़ा है।", "INVALID_MEDIA_TEXT");
  }
  return result;
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.keys(value).forEach(key => deepFreeze(value[key]));
  return Object.freeze(value);
}

function freezeData(value) {
  return deepFreeze(cloneSafeJsonPart2(value));
}

function makeId(prefix, host, sequence) {
  const dateRef = host && host.Date && typeof host.Date.now === "function" ? host.Date : Date;
  const cryptoRef = host && host.crypto;
  const random = cryptoRef && typeof cryptoRef.randomUUID === "function"
    ? cryptoRef.randomUUID().replace(/-/g, "")
    : Math.random().toString(36).slice(2, 14);
  return prefix + "-" + Number(dateRef.now()).toString(36) + "-" +
    Number(sequence).toString(36) + "-" + random;
}

function assertTrustedGesture(event, EventConstructor) {
  if (!EventConstructor || !(event instanceof EventConstructor) ||
      event.isTrusted !== true || !ALLOWED_GESTURES.has(event.type)) {
    fail("Media consent के लिए वास्तविक user gesture आवश्यक है।", "USER_GESTURE_REQUIRED");
  }
}

function normalizeProcessor(processor) {
  if (processor === null || processor === undefined) return null;
  if (!isPlainObject(processor)) fail("Local media processor साधारण Object होना चाहिए।", "INVALID_PROCESSOR");
  if (typeof processor.id !== "string" || !/^[a-z0-9][a-z0-9._-]{0,95}$/i.test(processor.id)) {
    fail("Local media processor ID अमान्य है।", "INVALID_PROCESSOR_ID");
  }
  if (typeof processor.version !== "string" ||
      !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(processor.version)) {
    fail("Local media processor version x.y.z होना चाहिए।", "INVALID_PROCESSOR_VERSION");
  }
  if (processor.executionMode !== "local" || processor.networkAccess !== "none" ||
      processor.inferenceRequiresNetwork !== false) {
    fail("केवल network-free local media processor स्वीकार्य है।", "NON_LOCAL_PROCESSOR_REJECTED");
  }
  if (typeof processor.analyze !== "function") {
    fail("Local media processor में analyze(file, options) आवश्यक है।", "PROCESSOR_CONTRACT_INCOMPLETE");
  }
  const capabilities = processor.capabilities === undefined ? [] : processor.capabilities;
  if (!Array.isArray(capabilities) || capabilities.some(item => !ANALYSIS_CAPABILITIES.has(item)) ||
      new Set(capabilities).size !== capabilities.length) {
    fail("Processor की capability सूची में केवल unique audio.analyze स्वीकार्य है।", "INVALID_PROCESSOR_CAPABILITIES");
  }
  return Object.freeze({
    id: processor.id,
    version: processor.version,
    executionMode: "local",
    networkAccess: "none",
    inferenceRequiresNetwork: false,
    capabilities: Object.freeze(capabilities.slice()),
    analyze: processor.analyze
  });
}

function classifyMedia(file) {
  if (!file || typeof file !== "object" || typeof file.arrayBuffer !== "function") {
    fail("स्थानीय File/Blob-जैसा media input आवश्यक है; URL या remote resource स्वीकार्य नहीं है।", "LOCAL_MEDIA_FILE_REQUIRED");
  }
  const size = Number(file.size);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE_BYTES) {
    fail("Media file का आकार 1 byte से 32 MiB के बीच होना चाहिए।", "MEDIA_SIZE_LIMIT", { maxBytes: MAX_FILE_BYTES });
  }
  const name = typeof file.name === "string" ? file.name.slice(0, 240) : "";
  const extension = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  const declaredType = typeof file.type === "string" ? file.type.toLowerCase().trim() : "";
  const mimeType = declaredType || MIME_BY_EXTENSION[extension] || "";
  if (!/^(audio|video|image)\/[a-z0-9.+-]+$/i.test(mimeType)) {
    fail("केवल स्पष्ट audio, video या image MIME media स्वीकार्य है।", "UNSUPPORTED_MEDIA_TYPE", { mimeType: mimeType || null });
  }
  const mediaType = mimeType.slice(0, mimeType.indexOf("/"));
  return Object.freeze({ mediaType, mimeType, byteLength: size });
}

function normalizeAnnotations(value = {}) {
  if (!isPlainObject(value)) fail("Media annotations साधारण Object होने चाहिए।", "INVALID_ANNOTATIONS");
  const safe = cloneSafeJsonPart2(value);
  const allowed = new Set(["summary", "transcript", "observations", "language"]);
  if (Object.keys(safe).some(key => !allowed.has(key))) {
    fail("Media annotations में अज्ञात property मिली।", "UNKNOWN_ANNOTATION_PROPERTY");
  }
  const summary = safeText(safe.summary, "Summary", MAX_SUMMARY_CHARS, true);
  const transcript = safeText(safe.transcript, "Transcript", MAX_TRANSCRIPT_CHARS, true);
  const language = safeText(safe.language, "Language", 24, true);
  const observations = safe.observations === undefined ? [] : safe.observations;
  if (!Array.isArray(observations) || observations.length > MAX_OBSERVATIONS) {
    fail("अधिकतम 24 media observations स्वीकार्य हैं।", "INVALID_OBSERVATIONS");
  }
  const normalizedObservations = observations.map((item, index) =>
    safeText(item, "Observation " + index, MAX_OBSERVATION_CHARS)
  );
  if (!summary && !transcript && !normalizedObservations.length) {
    return Object.freeze({ summary: "", transcript: "", observations: Object.freeze([]), language });
  }
  return Object.freeze({
    summary,
    transcript,
    observations: Object.freeze(normalizedObservations),
    language
  });
}

function normalizeProcessorOutput(value) {
  if (!isPlainObject(value)) fail("Local processor को plain data Object लौटाना होगा।", "INVALID_PROCESSOR_OUTPUT");
  const safe = cloneSafeJsonPart2(value);
  const allowed = new Set(["summary", "transcript", "observations", "language"]);
  if (Object.keys(safe).some(key => !allowed.has(key))) {
    fail("Processor output में अज्ञात property मिली।", "UNKNOWN_PROCESSOR_OUTPUT_PROPERTY");
  }
  return normalizeAnnotations(safe);
}

async function hashMediaFile(file, host) {
  const cryptoRef = host && host.crypto;
  if (!cryptoRef || !cryptoRef.subtle || typeof cryptoRef.subtle.digest !== "function") {
    return Object.freeze({ sha256: null, integrity: "unavailable" });
  }
  try {
    const bytes = await file.arrayBuffer();
    const digest = await cryptoRef.subtle.digest("SHA-256", bytes);
    const hash = Array.from(new Uint8Array(digest), item => item.toString(16).padStart(2, "0")).join("");
    return Object.freeze({ sha256: hash, integrity: "sha256-computed" });
  } catch (error) {
    throw new BrainMediaLearningErrorPart2("स्थानीय media integrity hash तैयार नहीं हो सका।",
      "MEDIA_HASH_FAILED", null, true, error);
  }
}

function mergeAnalysis(primary, secondary) {
  const summary = [primary.summary, secondary.summary].filter(Boolean).filter((item, index, all) => all.indexOf(item) === index)
    .join("\n").slice(0, MAX_SUMMARY_CHARS);
  const transcript = primary.transcript || secondary.transcript;
  const observations = [...primary.observations, ...secondary.observations].slice(0, MAX_OBSERVATIONS);
  const language = primary.language || secondary.language;
  if (!summary && !transcript && !observations.length) {
    fail("Media content पर कम-से-कम एक user annotation या local processor observation आवश्यक है।",
      "MEDIA_REVIEW_CONTENT_REQUIRED");
  }
  return Object.freeze({ summary, transcript, observations: Object.freeze(observations), language });
}

export function createBrainMediaLearningAdapterPart2(options = {}) {
  if (!isPlainObject(options)) fail("Media Adapter options साधारण Object होना चाहिए।", "INVALID_OPTIONS");
  const core = options.core;
  const learningEngine = options.learningEngine;
  const host = options.host || globalThis;
  const processor = normalizeProcessor(options.processor || null);
  const maxFileBytes = options.maxFileBytes === undefined ? MAX_FILE_BYTES : options.maxFileBytes;
  if (!Number.isInteger(maxFileBytes) || maxFileBytes < 1 || maxFileBytes > MAX_FILE_BYTES) {
    fail("maxFileBytes 1 से 32 MiB के बीच होना चाहिए।", "INVALID_MAX_FILE_SIZE");
  }
  if (!core || typeof core.getStatus !== "function" ||
      typeof core.registerModule !== "function" ||
      typeof core.unregisterModule !== "function" ||
      typeof core.runTask !== "function" ||
      typeof core.requestCapabilities !== "function" ||
      typeof core.cancelTask !== "function") {
    fail("Media Adapter को वास्तविक Central Brain Core contract आवश्यक है।", "CORE_CONTRACT_REQUIRED");
  }
  if (!learningEngine || typeof learningEngine.diagnostics !== "function" ||
      typeof learningEngine.requestPermissions !== "function" ||
      typeof learningEngine.issueWriteApproval !== "function" ||
      typeof learningEngine.proposeCandidate !== "function") {
    fail("Media Adapter को वास्तविक Controlled Learning Engine contract आवश्यक है।", "LEARNING_ENGINE_CONTRACT_REQUIRED");
  }
  const EventConstructor = host && typeof host.Event === "function" ? host.Event : null;
  let state = "new";
  let registered = false;
  let audioSkillRegistered = false;
  let sequence = 0;
  let disposePromise = null;
  const consents = new Map();
  const mediaHandles = new Map();
  const analyses = new Map();
  const activeTasks = new Map();
  const registeringSkills = new Set();

  function ensureUsable() {
    if (state === "disposed" || state === "disposing") fail("Media Adapter बंद हो चुका है।", "ADAPTER_DISPOSED");
    if (state !== "ready") fail("Media Adapter अभी Initialize नहीं हुआ है।", "ADAPTER_NOT_READY");
    if (core.getStatus()?.state !== "ready") fail("Central Brain Core Ready नहीं है।", "CORE_NOT_READY");
  }

  function pruneExpired() {
    const now = Date.now();
    for (const [id, item] of consents) if (now - item.createdAt > CONSENT_TTL_MS) consents.delete(id);
    for (const [id, item] of mediaHandles) if (now - item.createdAt > HANDLE_TTL_MS) mediaHandles.delete(id);
    for (const [id, item] of analyses) if (now - item.createdAt > ANALYSIS_TTL_MS) analyses.delete(id);
  }

  function consumeConsent(consentId) {
    pruneExpired();
    if (typeof consentId !== "string") fail("Media को पढ़ने से पहले explicit consent आवश्यक है।", "MEDIA_CONSENT_REQUIRED");
    const item = consents.get(consentId);
    consents.delete(consentId);
    if (!item || Date.now() - item.createdAt > CONSENT_TTL_MS) {
      fail("Media consent अनुपस्थित, पहले उपयोग किया हुआ या expired है।", "MEDIA_CONSENT_INVALID");
    }
    return item;
  }

  function authorizeMedia(event, consent = {}) {
    ensureUsable();
    assertTrustedGesture(event, EventConstructor);
    if (!isPlainObject(consent) || consent.localProcessing !== true ||
        consent.learningProposal !== true || consent.retainOriginal !== false ||
        consent.externalSharing !== false) {
      fail("Consent में localProcessing और learningProposal true तथा retainOriginal और externalSharing false होना आवश्यक है।",
        "MEDIA_CONSENT_INCOMPLETE");
    }
    pruneExpired();
    if (consents.size >= MAX_PENDING_MEDIA) fail("अधिकतम 8 pending media consents रखे जा सकते हैं।", "MEDIA_CONSENT_LIMIT");
    const id = makeId("media-consent", host, ++sequence);
    consents.set(id, Object.freeze({ createdAt: Date.now(), learningProposal: true }));
    return Object.freeze({ id, purpose: "one-time-local-media-learning", expiresInMs: CONSENT_TTL_MS });
  }

  function registerMedia(file, consentToken) {
    ensureUsable();
    const consent = consumeConsent(consentToken && consentToken.id);
    const metadata = classifyMedia(file);
    if (metadata.byteLength > maxFileBytes) {
      fail("Media file configured size limit से बड़ा है।", "MEDIA_SIZE_LIMIT", { maxBytes: maxFileBytes });
    }
    pruneExpired();
    if (mediaHandles.size >= MAX_PENDING_MEDIA) fail("अधिकतम 8 pending media files रखी जा सकती हैं।", "MEDIA_HANDLE_LIMIT");
    const id = makeId("media-handle", host, ++sequence);
    mediaHandles.set(id, {
      id,
      file,
      metadata,
      learningProposal: consent.learningProposal,
      createdAt: Date.now()
    });
    return Object.freeze({
      id,
      mediaType: metadata.mediaType,
      mimeType: metadata.mimeType,
      byteLength: metadata.byteLength,
      persisted: false,
      retention: "session-memory-only-until-one-use-processing-or-expiry",
      expiresInMs: HANDLE_TTL_MS
    });
  }

  async function executeAnalysis(input, signal, emit) {
    const allowed = new Set(["operation", "handleId", "annotations"]);
    if (!isPlainObject(input) || Object.keys(input).some(key => !allowed.has(key)) ||
        input.operation !== "analyze") {
      fail("Media Skill input contract अमान्य है।", "INVALID_MEDIA_TASK_INPUT");
    }
    assertSafeBrainIdPart2(input.handleId, "Media Handle ID");
    const handle = mediaHandles.get(input.handleId);
    if (!handle) fail("स्थानीय media handle अनुपस्थित या expired है।", "MEDIA_HANDLE_NOT_FOUND");
    if (Date.now() - handle.createdAt > HANDLE_TTL_MS) {
      mediaHandles.delete(input.handleId);
      fail("स्थानीय media handle expired है।", "MEDIA_HANDLE_EXPIRED");
    }
    const userAnnotations = normalizeAnnotations(input.annotations || {});
    try {
      if (signal && signal.aborted) fail("Media analysis रद्द हुआ।", "TASK_ABORTED");
      const integrity = await hashMediaFile(handle.file, host);
      if (signal && signal.aborted) fail("Media analysis hash के बाद रद्द हुआ।", "TASK_ABORTED");
      let processorOutput = Object.freeze({ summary: "", transcript: "", observations: Object.freeze([]), language: "" });
      let automated = false;
      // This revision exposes only the independently declared audio.analyze
      // capability. Video/image OCR, vision and scene analysis remain manual
      // annotation paths until their own processors and capabilities exist.
      const runProcessor = Boolean(processor &&
        handle.metadata.mediaType === "audio" && processor.capabilities.includes("audio.analyze"));
      if (runProcessor) {
        if (signal && signal.aborted) fail("Media analysis रद्द हुआ।", "TASK_ABORTED");
        const raw = await processor.analyze(handle.file, Object.freeze({
          mediaType: handle.metadata.mediaType,
          mimeType: handle.metadata.mimeType,
          signal,
          executionMode: "local"
        }));
        if (signal && signal.aborted) fail("Media analysis रद्द हुआ।", "TASK_ABORTED");
        processorOutput = normalizeProcessorOutput(raw);
        automated = true;
      }
      const analysis = mergeAnalysis(userAnnotations, processorOutput);
      const id = makeId("media-analysis", host, ++sequence);
      if (signal && signal.aborted) fail("Media analysis परिणाम सुरक्षित करने से पहले रद्द हुआ।", "TASK_ABORTED");
      const record = freezeData({
        id,
        createdAt: Date.now(),
        media: {
          mediaType: handle.metadata.mediaType,
          mimeType: handle.metadata.mimeType,
          byteLength: handle.metadata.byteLength,
          sha256: integrity.sha256,
          integrity: integrity.integrity,
          originalBytesRetained: false
        },
        analysis,
        processing: {
          mode: "local",
          automated,
          processorId: automated ? processor.id : null,
          processorVersion: automated ? processor.version : null,
          reviewRequired: true,
          candidateActivation: "not-activated"
        },
        learningProposalAllowed: handle.learningProposal
      });
      pruneExpired();
      if (analyses.size >= MAX_PENDING_ANALYSES) {
        const oldest = [...analyses.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
        if (oldest) analyses.delete(oldest[0]);
      }
      analyses.set(id, { record, createdAt: Date.now() });
      if (typeof emit === "function") emit("media-analysis-completed", {
        analysisId: id,
        mediaType: record.media.mediaType,
        automated,
        reviewRequired: true
      });
      return record;
    } finally {
      // The File/Blob reference is one-use and session-only, even on failure.
      mediaHandles.delete(input.handleId);
    }
  }

  function skillDescriptor(id = BRAIN_MEDIA_LEARNING_ID_PART2, audioAnalysis = false) {
    const capabilities = audioAnalysis ? ["media.read", "audio.analyze"] : ["media.read"];
    return Object.freeze({
      id,
      title: audioAnalysis ? "Consented Local Audio Analysis Skill" : "Consented Local Media Learning Adapter",
      version: BRAIN_MEDIA_LEARNING_VERSION_PART2,
      risk: "medium",
      capabilities: Object.freeze(capabilities),
      execute: async ({ input, signal, emit }) => executeAnalysis(input, signal, emit)
    });
  }

  function registerCoreSkill(descriptor) {
    const id = descriptor.id;
    registeringSkills.add(id);
    try {
      core.registerModule(descriptor);
      // Core publishes module-registered synchronously. A subscriber may dispose
      // this adapter from that event; dispose() removes the in-flight registration.
      if (state === "disposing" || state === "disposed") {
        fail("Skill registration के दौरान Adapter बंद कर दिया गया।", "ADAPTER_DISPOSED");
      }
      if (id === BRAIN_MEDIA_LEARNING_ID_PART2) registered = true;
      if (id === BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2) audioSkillRegistered = true;
    } finally {
      registeringSkills.delete(id);
    }
  }

  async function initialize() {
    if (state === "disposed" || state === "disposing") fail("Media Adapter बंद हो चुका है।", "ADAPTER_DISPOSED");
    if (state === "ready") return diagnostics();
    if (core.getStatus()?.state !== "ready") fail("पहले Central Brain Core Initialize करना आवश्यक है।", "CORE_NOT_READY");
    const learningStatus = learningEngine.diagnostics();
    if (!learningStatus || learningStatus.state !== "ready") {
      fail("पहले Controlled Learning Engine Initialize करना आवश्यक है।", "LEARNING_ENGINE_NOT_READY");
    }
    try {
      registerCoreSkill(skillDescriptor());
      if (processor && processor.capabilities.includes("audio.analyze")) {
        registerCoreSkill(skillDescriptor(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2, true));
      }
      if (state === "disposing" || state === "disposed") {
        fail("Skill registration के बाद Adapter बंद कर दिया गया।", "ADAPTER_DISPOSED");
      }
      state = "ready";
      return diagnostics();
    } catch (error) {
      if (audioSkillRegistered || registeringSkills.has(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2)) {
        try { core.unregisterModule(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2); } catch (_) {}
        audioSkillRegistered = false;
      }
      if (registered || registeringSkills.has(BRAIN_MEDIA_LEARNING_ID_PART2)) {
        try { core.unregisterModule(BRAIN_MEDIA_LEARNING_ID_PART2); } catch (_) {}
        registered = false;
      }
      if (state !== "disposing" && state !== "disposed") state = "failed";
      if (error instanceof BrainMediaLearningErrorPart2) throw error;
      throw new BrainMediaLearningErrorPart2("Media Learning Skill Core में register नहीं हो सका।",
        "MEDIA_SKILL_REGISTRATION_FAILED", null, false, error);
    }
  }

  function requestPermissions(event, request = {}) {
    ensureUsable();
    if (!isPlainObject(request) || Object.keys(request).some(key => key !== "audioAnalysis") ||
        (request.audioAnalysis !== undefined && typeof request.audioAnalysis !== "boolean")) {
      fail("Media permissions में केवल boolean audioAnalysis स्वीकार्य है।", "INVALID_MEDIA_PERMISSION_OPTIONS");
    }
    const capabilities = ["media.read"];
    if (request.audioAnalysis === true) {
      if (!processor || !processor.capabilities.includes("audio.analyze")) {
        fail("Audio analysis के लिए सत्यापित local processor उपलब्ध नहीं है।", "AUDIO_ANALYZER_UNAVAILABLE");
      }
      capabilities.push("audio.analyze");
    }
    return core.requestCapabilities(capabilities, event);
  }

  function requestLearningPermissions(event, request = { read: true, write: true }) {
    ensureUsable();
    return learningEngine.requestPermissions(event, request);
  }

  async function analyzeMedia(handleId, annotations = {}) {
    ensureUsable();
    assertSafeBrainIdPart2(handleId, "Media Handle ID");
    const safeAnnotations = normalizeAnnotations(annotations);
    const handle = mediaHandles.get(handleId);
    if (!handle) fail("स्थानीय media handle अनुपस्थित या expired है।", "MEDIA_HANDLE_NOT_FOUND");
    const moduleId = handle.metadata.mediaType === "audio" && processor &&
      processor.capabilities.includes("audio.analyze")
      ? BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2
      : BRAIN_MEDIA_LEARNING_ID_PART2;
    const taskId = makeId("media-task", host, ++sequence);
    let resolveCompletion;
    const completion = new Promise(resolve => { resolveCompletion = resolve; });
    // Track before runTask: Core emits brain:task-started synchronously, and a
    // listener may cancel or dispose this adapter from that event.
    activeTasks.set(taskId, completion);
    let promise;
    try {
      promise = core.runTask(moduleId, {
        operation: "analyze",
        handleId,
        annotations: safeAnnotations
      }, { id: taskId });
    } catch (error) {
      activeTasks.delete(taskId);
      resolveCompletion();
      throw error;
    }
    Promise.resolve(promise).then(resolveCompletion, resolveCompletion);
    try {
      const result = await promise;
      return result.output;
    } finally {
      activeTasks.delete(taskId);
    }
  }

  function getAnalysis(analysisId) {
    ensureUsable();
    assertSafeBrainIdPart2(analysisId, "Media Analysis ID");
    pruneExpired();
    const item = analyses.get(analysisId);
    return item ? item.record : null;
  }

  async function proposeLearningCandidate(analysisId, event, proposal = {}) {
    ensureUsable();
    assertSafeBrainIdPart2(analysisId, "Media Analysis ID");
    if (!isPlainObject(proposal)) fail("Learning proposal options साधारण Object होने चाहिए।", "INVALID_PROPOSAL_OPTIONS");
    const allowed = new Set(["title", "beforeVersion", "afterVersion", "testPlan"]);
    if (Object.keys(proposal).some(key => !allowed.has(key))) {
      fail("Learning proposal में अज्ञात property मिली।", "UNKNOWN_PROPOSAL_PROPERTY");
    }
    const item = analyses.get(analysisId);
    if (!item || Date.now() - item.createdAt > ANALYSIS_TTL_MS) {
      analyses.delete(analysisId);
      fail("Media analysis अनुपस्थित या expired है।", "MEDIA_ANALYSIS_NOT_FOUND");
    }
    const record = item.record;
    if (record.learningProposalAllowed !== true) fail("इस media consent में Learning Proposal की अनुमति नहीं थी।", "LEARNING_PROPOSAL_NOT_CONSENTED");
    const title = safeText(proposal.title || ("Media learning observation — " + record.media.mediaType),
      "Candidate title", MAX_TITLE_CHARS);
    const beforeVersion = proposal.beforeVersion || "0.0.0";
    const afterVersion = proposal.afterVersion || "0.0.1";
    const testPlan = proposal.testPlan === undefined ? [
      "मूल user-provided media के विरुद्ध transcript/observations की मानव समीक्षा करें।",
      "Source provenance और local-processing metadata को downstream उपयोग से पहले जाँचें।"
    ] : proposal.testPlan;
    if (!Array.isArray(testPlan) || testPlan.length < 1 || testPlan.length > 24 ||
        testPlan.some(value => typeof value !== "string" || !value.trim() || value.length > 300)) {
      fail("Learning candidate testPlan में 1 से 24 text checks आवश्यक हैं।", "INVALID_CANDIDATE_TEST_PLAN");
    }
    const summary = record.analysis.summary || "User-provided media annotations";
    const contentNotes = [
      summary,
      record.analysis.transcript ? "Transcript: " + record.analysis.transcript : "",
      ...record.analysis.observations.map((value, index) => "Observation " + (index + 1) + ": " + value)
    ].filter(Boolean).join("\n");
    const note = [
      "User-provided " + record.media.mediaType + " media; local processing only.",
      "MIME: " + record.media.mimeType + "; bytes: " + record.media.byteLength + ".",
      "SHA-256: " + (record.media.sha256 || "unavailable") + ".",
      "Original media bytes retained: false.",
      contentNotes
    ].join(" ").slice(0, 1200);
    const candidate = {
      kind: "experience",
      title,
      reason: contentNotes.slice(0, 4000),
      evidence: [{
        type: record.processing.automated ? "app-observation" : "user-feedback",
        description: note,
        sourceRef: "local-media:" + analysisId
      }],
      examples: [],
      beforeVersion,
      afterVersion,
      rollbackTarget: beforeVersion,
      testPlan,
      sourceRecordIds: []
    };
    const approval = learningEngine.issueWriteApproval(event);
    const stored = await learningEngine.proposeCandidate(candidate, approval);
    analyses.delete(analysisId);
    return stored;
  }

  async function cancelActiveTasks(reason = "media-adapter-paused") {
    ensureUsable();
    const pending = [...activeTasks.entries()];
    for (const [id] of pending) {
      try { core.cancelTask(id, String(reason).slice(0, 120)); } catch (_) {}
    }
    if (pending.length) await Promise.allSettled(pending.map(([, promise]) => promise));
    return pending.length;
  }

  function diagnostics() {
    return Object.freeze({
      id: BRAIN_MEDIA_LEARNING_ID_PART2,
      version: BRAIN_MEDIA_LEARNING_VERSION_PART2,
      state,
      initialized: state === "ready",
      architecture: BRAIN_MEDIA_LEARNING_MODE_PART2,
      integration: registered ? "core-module-registered" : "not-registered",
      audioAnalysisSkillRegistered: audioSkillRegistered,
      mainAppPageIntegration: "not-installed",
      adapterNetworkAccess: "none",
      processorExecutionGuarantee: processor ? "declared-local-not-sandboxed-or-device-certified" : "no-processor-configured",
      externalNetworkAccess: "adapter-does-not-call-network; supplied processor requires independent source audit",
      processor: processor ? Object.freeze({ id: processor.id, version: processor.version, mode: "declared-local-not-sandboxed" }) : null,
      manualAnnotationAvailable: true,
      automatedMediaAnalysis: Boolean(processor),
      originalMediaRetention: "none; in-memory handle only until one-use processing or expiry",
      automaticLearningActivation: false,
      reviewRequired: true,
      registered,
      pendingConsentCount: consents.size,
      pendingMediaCount: mediaHandles.size,
      pendingAnalysisCount: analyses.size,
      activeTaskCount: activeTasks.size,
      coreState: core.getStatus().state,
      learningEngineState: learningEngine.diagnostics().state
    });
  }

  async function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return false;
    state = "disposing";
    disposePromise = (async () => {
      const pending = [...activeTasks.entries()];
      for (const [id] of pending) {
        try { core.cancelTask(id, "media-adapter-disposed"); } catch (_) {}
      }
      if (pending.length) await Promise.allSettled(pending.map(([, promise]) => promise));
      if (audioSkillRegistered || registeringSkills.has(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2)) {
        try { core.unregisterModule(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2); } catch (_) {}
        audioSkillRegistered = false;
      }
      if (registered || registeringSkills.has(BRAIN_MEDIA_LEARNING_ID_PART2)) {
        try { core.unregisterModule(BRAIN_MEDIA_LEARNING_ID_PART2); } catch (_) {}
        registered = false;
      }
      consents.clear();
      mediaHandles.clear();
      analyses.clear();
      state = "disposed";
      return true;
    })();
    return disposePromise;
  }

  return Object.freeze({
    version: BRAIN_MEDIA_LEARNING_VERSION_PART2,
    id: BRAIN_MEDIA_LEARNING_ID_PART2,
    initialize,
    authorizeMedia,
    registerMedia,
    requestPermissions,
    requestLearningPermissions,
    analyzeMedia,
    getAnalysis,
    proposeLearningCandidate,
    cancelActiveTasks,
    diagnostics,
    dispose
  });
}

function createTestCore(options = {}) {
  const modules = new Map();
  const grants = new Set();
  const records = new Map();
  const tasks = new Map();
  const listeners = new Map();
  const app = Object.freeze({
    version: "media-adapter-self-test",
    on(name, callback) {
      if (typeof callback !== "function") fail("invalid test event callback", "INVALID_EVENT_CALLBACK");
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
      return () => listeners.get(name)?.delete(callback);
    },
    emit(name, detail) {
      for (const callback of [...(listeners.get(name) || [])]) {
        try { callback(detail, { type: name }); } catch (_) {}
      }
      return true;
    }
  });
  const memory = Object.freeze({
    async getRecord(id) { return records.has(id) ? freezeData(records.get(id)) : null; },
    async listRecords(request = {}) {
      const limit = Number.isInteger(request.limit) ? request.limit : 500;
      return [...records.values()].slice(0, limit).map(freezeData);
    },
    async putRecord(record) {
      if (!record || typeof record.id !== "string") fail("invalid test record", "INVALID_RECORD");
      if (records.has(record.id)) fail("duplicate test record", "STORAGE_KEY_CONFLICT");
      records.set(record.id, cloneSafeJsonPart2(record));
      return true;
    },
    async deleteRecord(id) { return records.delete(id); }
  });
  return {
    app,
    modules,
    grants,
    records,
    getStatus: () => ({ state: "ready" }),
    registerModule(descriptor) {
      if (modules.has(descriptor.id)) fail("duplicate test module", "DUPLICATE_MODULE");
      modules.set(descriptor.id, descriptor);
      app.emit("brain:module-registered", { moduleId: descriptor.id });
      return { id: descriptor.id };
    },
    unregisterModule(id) {
      const removed = modules.delete(id);
      if (removed) app.emit("brain:module-unregistered", { moduleId: id });
      return removed;
    },
    requestCapabilities(capabilities, event) {
      if (!Array.isArray(capabilities) || !capabilities.length ||
          (event && event.isTrusted !== true)) {
        fail("test capability request invalid", "USER_GESTURE_REQUIRED");
      }
      capabilities.forEach(item => grants.add(item));
      return capabilities.slice();
    },
    cancelTask(taskId, reason = "cancelled") {
      const controller = tasks.get(taskId);
      if (!controller) return false;
      if (!controller.signal.aborted) controller.abort(String(reason));
      return true;
    },
    async runTask(moduleId, input, taskOptions = {}) {
      const module = modules.get(moduleId);
      if (!module) fail("test module missing", "MODULE_NOT_REGISTERED");
      const missing = module.capabilities.filter(item => !grants.has(item));
      if (missing.length) fail("test capability denied", "CAPABILITY_REQUIRED", { missingCapabilities: missing });
      const taskId = taskOptions.id || "test-task-" + (tasks.size + 1);
      if (tasks.has(taskId)) fail("duplicate test task", "DUPLICATE_TASK_ID");
      const controller = new AbortController();
      const startedAt = Date.now();
      tasks.set(taskId, controller);
      app.emit("brain:task-started", { taskId, moduleId, startedAt });
      if (typeof options.onTaskStarted === "function") {
        try { options.onTaskStarted({ taskId, moduleId, startedAt }); } catch (_) {}
      }
      try {
        if (controller.signal.aborted) fail("test task cancelled before execution", "TASK_ABORTED");
        const needsMemory = module.capabilities.some(item => item === "memory.read" || item === "memory.write");
        const output = await module.execute({
          taskId,
          module: { id: moduleId },
          input: freezeData(input),
          signal: controller.signal,
          app,
          memory: needsMemory ? memory : null,
          emit(name, detail) { return app.emit("brain:module:" + name, detail); }
        });
        if (controller.signal.aborted) fail("test task cancelled", "TASK_ABORTED");
        const completedAt = Date.now();
        app.emit("brain:task-completed", { taskId, moduleId, startedAt, completedAt });
        return { taskId, status: "completed", output: freezeData(output) };
      } catch (error) {
        app.emit(controller.signal.aborted ? "brain:task-cancelled" : "brain:task-failed", {
          taskId, moduleId, startedAt, completedAt: Date.now(),
          error: { code: error?.code || "TEST_TASK_FAILED", message: error?.message || String(error) }
        });
        throw error;
      } finally {
        tasks.delete(taskId);
      }
    }
  };
}
class MediaTestEventPart2 {
  constructor(type, trusted = true) { this.type = type; this.isTrusted = trusted; }
}

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push({ id, passed: Boolean(passed), ...(message ? { message } : {}) });
  const fakeCore = createTestCore();

  const host = {
    Event: MediaTestEventPart2,
    Date,
    Math,
    crypto: { randomUUID: () => "01234567-89ab-cdef-0123-456789abcdef" }
  };
  const learningEngine = createBrainLearningEnginePart2({ core: fakeCore, host });
  let adapter = null;
  try {
    let coreRejected = false;
    try { createBrainMediaLearningAdapterPart2({ core: {}, learningEngine, host }); }
    catch (error) { coreRejected = error.code === "CORE_CONTRACT_REQUIRED"; }
    check("adapter-requires-central-core-contract", coreRejected);

    let remoteProcessorRejected = false;
    try {
      createBrainMediaLearningAdapterPart2({
        core: fakeCore, learningEngine, host,
        processor: { id: "remote", version: "1.0.0", executionMode: "remote", networkAccess: "allowed", inferenceRequiresNetwork: true, analyze: async () => ({}) }
      });
    } catch (error) { remoteProcessorRejected = error.code === "NON_LOCAL_PROCESSOR_REJECTED"; }
    check("remote-processor-contract-rejected", remoteProcessorRejected);

    let processorCalls = 0;
    const processor = {
      id: "test-local-media-processor",
      version: "1.0.0",
      executionMode: "local",
      networkAccess: "none",
      inferenceRequiresNetwork: false,
      capabilities: ["audio.analyze"],
      async analyze() {
        processorCalls += 1;
        return { summary: "स्थानीय processor ने media का परीक्षण सार दिया।", observations: ["एक परीक्षण observation"] };
      }
    };
    await learningEngine.initialize();
    adapter = createBrainMediaLearningAdapterPart2({ core: fakeCore, learningEngine, processor, host });
    await adapter.initialize();
    check("adapter-registers-one-core-owned-skill", fakeCore.modules.has(BRAIN_MEDIA_LEARNING_ID_PART2));
    check("skill-declares-media-read-capability", fakeCore.modules.get(BRAIN_MEDIA_LEARNING_ID_PART2).capabilities.includes("media.read"));
    check("audio-analysis-uses-separate-capability-skill", fakeCore.modules.has(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2) &&
      fakeCore.modules.get(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2).capabilities.includes("audio.analyze"));

    let forgedGestureRejected = false;
    try { adapter.authorizeMedia(new MediaTestEventPart2("click", false), {
      localProcessing: true, learningProposal: true, retainOriginal: false, externalSharing: false
    }); } catch (error) { forgedGestureRejected = error.code === "USER_GESTURE_REQUIRED"; }
    check("untrusted-media-consent-gesture-rejected", forgedGestureRejected);

    let remoteFileRejected = false;
    const consent = adapter.authorizeMedia(new MediaTestEventPart2("click"), {
      localProcessing: true, learningProposal: true, retainOriginal: false, externalSharing: false
    });
    try { adapter.registerMedia("https://example.invalid/audio.mp3", consent); }
    catch (error) { remoteFileRejected = error.code === "LOCAL_MEDIA_FILE_REQUIRED"; }
    check("remote-media-url-rejected", remoteFileRejected);

    adapter.requestPermissions(new MediaTestEventPart2("click"), { audioAnalysis: true });
    adapter.requestLearningPermissions(new MediaTestEventPart2("click"), { read: true, write: true });
    const acceptedConsent = adapter.authorizeMedia(new MediaTestEventPart2("click"), {
      localProcessing: true, learningProposal: true, retainOriginal: false, externalSharing: false
    });
    const file = {
      name: "learning-sample.wav",
      type: "audio/wav",
      size: 128,
      async arrayBuffer() { return new Uint8Array(128).buffer; }
    };
    const handle = adapter.registerMedia(file, acceptedConsent);
    check("consented-local-media-handle-is-session-only-and-not-persisted",
      handle.persisted === false && handle.retention === "session-memory-only-until-one-use-processing-or-expiry" && handle.mediaType === "audio");

    const analysis = await adapter.analyzeMedia(handle.id, { summary: "उपयोगकर्ता द्वारा समीक्षा के लिए media sample." });
    check("local-analysis-uses-declared-processor", analysis.processing.mode === "local" && analysis.processing.automated === true);
    check("analysis-record-does-not-retain-original-media", analysis.media.originalBytesRetained === false && adapter.diagnostics().pendingMediaCount === 0);
    const candidate = await adapter.proposeLearningCandidate(analysis.id, new MediaTestEventPart2("click"));
    check("real-learning-engine-stores-proposed-not-activated-candidate",
      candidate.schema === "swar-sadhika.learning-candidate" &&
      candidate.status === "proposed" && candidate.activation === "not-activated" &&
      candidate.kind === "experience" && fakeCore.records.has(candidate.id));
    check("real-learning-engine-candidate-preserves-transcript-and-observations",
      candidate.reason.includes("स्थानीय processor") &&
      candidate.reason.includes("परीक्षण observation") &&
      candidate.evidence.some(item => item.sourceRef === "local-media:" + analysis.id));

    const imageConsent = adapter.authorizeMedia(new MediaTestEventPart2("click"), {
      localProcessing: true, learningProposal: true, retainOriginal: false, externalSharing: false
    });
    const imageHandle = adapter.registerMedia({
      name: "study-image.png", type: "image/png", size: 64,
      async arrayBuffer() { return new Uint8Array(64).buffer; }
    }, imageConsent);
    const imageAnalysis = await adapter.analyzeMedia(imageHandle.id, {
      summary: "उपयोगकर्ता द्वारा image का वर्णन।"
    });
    check("image-processing-remains-manual-until-vision-capability-exists",
      imageAnalysis.processing.automated === false && processorCalls === 1);

    let invalidMimeRejected = false;
    const badConsent = adapter.authorizeMedia(new MediaTestEventPart2("click"), {
      localProcessing: true, learningProposal: true, retainOriginal: false, externalSharing: false
    });
    try {
      adapter.registerMedia({ size: 8, type: "application/octet-stream", arrayBuffer: async () => new ArrayBuffer(8) }, badConsent);
    } catch (error) { invalidMimeRejected = error.code === "UNSUPPORTED_MEDIA_TYPE"; }
    check("unsupported-media-type-rejected", invalidMimeRejected);

    await adapter.dispose();
    check("dispose-clears-handles-and-unregisters-core-skill",
      adapter.diagnostics().state === "disposed" && !fakeCore.modules.has(BRAIN_MEDIA_LEARNING_ID_PART2) &&
      !fakeCore.modules.has(BRAIN_MEDIA_LEARNING_AUDIO_ID_PART2));

    let reentrantAdapter = null;
    let reentrantDispose = null;
    const reentrantCore = createTestCore({
      onTaskStarted(detail) {
        if (detail.moduleId === BRAIN_MEDIA_LEARNING_ID_PART2 && reentrantAdapter) {
          reentrantDispose = reentrantAdapter.dispose();
        }
      }
    });
    const reentrantLearning = createBrainLearningEnginePart2({ core: reentrantCore, host });
    await reentrantLearning.initialize();
    reentrantAdapter = createBrainMediaLearningAdapterPart2({
      core: reentrantCore,
      learningEngine: reentrantLearning,
      host
    });
    await reentrantAdapter.initialize();
    reentrantAdapter.requestPermissions(new MediaTestEventPart2("click"), { audioAnalysis: false });
    const raceConsent = reentrantAdapter.authorizeMedia(new MediaTestEventPart2("click"), {
      localProcessing: true, learningProposal: true, retainOriginal: false, externalSharing: false
    });
    const raceHandle = reentrantAdapter.registerMedia({
      name: "race-sample.wav", type: "audio/wav", size: 32,
      async arrayBuffer() { return new Uint8Array(32).buffer; }
    }, raceConsent);
    const raceOutcome = await reentrantAdapter.analyzeMedia(raceHandle.id, {
      summary: "Reentrant disposal regression."
    }).then(() => "completed", error => error?.code || "failed");
    if (reentrantDispose) await reentrantDispose;
    check("dispose-from-synchronous-core-task-start-cancels-and-cleans-media-task",
      raceOutcome === "TASK_ABORTED" &&
      reentrantAdapter.diagnostics().state === "disposed" &&
      reentrantAdapter.diagnostics().pendingMediaCount === 0 &&
      !reentrantCore.modules.has(BRAIN_MEDIA_LEARNING_ID_PART2));
    await reentrantLearning.dispose();
  } catch (error) {
    check("media-adapter-self-test-runtime", false, error && error.message ? error.message : String(error));
  } finally {
    if (adapter) {
      try { await adapter.dispose(); } catch (_) {}
    }
    try { await learningEngine.dispose(); } catch (_) {}
  }
  const passed = checks.filter(item => item.passed).length;
  return Object.freeze({
    module: "brain-media-learning-adapter-part2",
    version: BRAIN_MEDIA_LEARNING_VERSION_PART2,
    status: passed === checks.length ? "PASSED" : "FAILED",
    total: checks.length,
    passed,
    failed: checks.length - passed,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks.map(item => Object.freeze(item)))
  });
}
