/* Swar-Sadhika Nano Brain — Local Model Runtime Part 2.
 *
 * Validates local model manifests and caller-supplied local assets, applies
 * device/resource budgets, and delegates inference only to an injected,
 * audited local backend. This module never downloads assets, imports code,
 * contacts a remote service, trains weights, or invents a backend.
 */

import {
  assertSafeBrainIdPart2,
  cloneSafeJsonPart2,
  sha256HexPart2
} from "./brain-security-part2.js";

export const BRAIN_MODEL_RUNTIME_VERSION_PART2 = "1.0.0";
export const BRAIN_MODEL_RUNTIME_ID_PART2 = "brain.model-runtime";
export const BRAIN_MODEL_RUNTIME_MODE_PART2 = "local-injected-backend-only";

const MODEL_SCHEMA = "swar-sadhika.local-model-manifest";
const MODEL_SCHEMA_VERSION = 1;
const MAX_ASSETS = 64;
const MAX_ASSET_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_TOTAL_ASSET_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_CONTEXT_TOKENS = 32768;
const MAX_OUTPUT_TOKENS = 8192;
const MAX_PROMPT_CHARS = 262144;
const MAX_OUTPUT_CHARS = 1048576;
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,95}$/i;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const LICENSE_PATTERN = /^[a-z0-9][a-z0-9.+_-]{0,63}$/i;
const MODEL_FORMATS = new Set(["gguf", "onnx", "safetensors", "webgpu-binary", "custom-local"]);
const ASSET_KINDS = new Set(["weights", "tokenizer", "vocabulary", "config", "runtime-data"]);
const BACKEND_METHODS = Object.freeze(["probe", "load", "infer", "unload", "diagnostics"]);
const ALLOWED_MODEL_CAPABILITIES = new Set([
  "text-generation", "embedding", "classification", "reranking"
]);

export class BrainModelRuntimeErrorPart2 extends Error {
  constructor(message, code = "BRAIN_MODEL_RUNTIME_ERROR", details = null, retryable = false, cause = null) {
    super(message);
    this.name = "BrainModelRuntimeErrorPart2";
    this.code = code;
    this.retryable = Boolean(retryable);
    if (details !== null && details !== undefined) this.details = details;
    if (cause) this.cause = cause;
  }
}

function fail(message, code, details = null, retryable = false, cause = null) {
  throw new BrainModelRuntimeErrorPart2(message, code, details, retryable, cause);
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function boundedInteger(value, fallback, minimum, maximum, label) {
  const next = value === undefined ? fallback : value;
  if (!Number.isSafeInteger(next) || next < minimum || next > maximum) {
    fail(label + " सीमा से बाहर है।", "INVALID_RESOURCE_LIMIT", { value: next, minimum, maximum });
  }
  return next;
}

function normalizeRelativeAssetPath(value) {
  if (typeof value !== "string" || !value || value.length > 240 ||
      value.startsWith("/") || value.startsWith("\\") ||
      /^[a-z][a-z0-9+.-]*:/i.test(value) || value.includes("\\") ||
      value.split("/").some(part => !part || part === "." || part === "..")) {
    fail("Model asset path सुरक्षित relative path होना चाहिए।", "UNSAFE_MODEL_ASSET_PATH");
  }
  return value;
}

function normalizeModelManifest(input) {
  let manifest;
  try { manifest = cloneSafeJsonPart2(input); }
  catch (error) { fail("Model manifest सुरक्षित JSON contract पूरा नहीं करता।", error.code || "INVALID_MODEL_MANIFEST", null, false, error); }
  if (!isPlainObject(manifest) || manifest.schema !== MODEL_SCHEMA ||
      manifest.schemaVersion !== MODEL_SCHEMA_VERSION) {
    fail("Model manifest schema या version अमान्य है।", "INVALID_MODEL_MANIFEST");
  }
  const allowed = new Set([
    "schema", "schemaVersion", "id", "version", "title", "format", "license",
    "source", "provenance", "manifestSha256", "assets", "capabilities",
    "contextTokens", "maxOutputTokens", "minimumMemoryBytes", "minimumHardwareConcurrency",
    "languageTags", "quantization", "createdAt", "notes"
  ]);
  if (Object.keys(manifest).some(key => !allowed.has(key))) {
    fail("Model manifest में अज्ञात property मिली।", "UNKNOWN_MODEL_MANIFEST_PROPERTY");
  }
  assertSafeBrainIdPart2(manifest.id, "Model ID");
  if (typeof manifest.version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9a-z.-]+)?$/i.test(manifest.version)) {
    fail("Model version semantic version होना चाहिए।", "INVALID_MODEL_VERSION");
  }
  if (typeof manifest.title !== "string" || !manifest.title.trim() || manifest.title.length > 160) {
    fail("Model title अमान्य है।", "INVALID_MODEL_TITLE");
  }
  if (!MODEL_FORMATS.has(manifest.format)) fail("Model format समर्थित सूची में नहीं है।", "UNSUPPORTED_MODEL_FORMAT");
  if (typeof manifest.license !== "string" || !LICENSE_PATTERN.test(manifest.license)) {
    fail("Model licence identifier आवश्यक है।", "MODEL_LICENSE_REQUIRED");
  }
  if (typeof manifest.source !== "string" || manifest.source.length > 512) {
    fail("Model source provenance URL आवश्यक है।", "MODEL_SOURCE_REQUIRED");
  }
  let source;
  try { source = new URL(manifest.source); }
  catch (_) { fail("Model source URL अमान्य है।", "INVALID_MODEL_SOURCE"); }
  if (source.protocol !== "https:" || source.username || source.password || source.hash) {
    fail("Model source केवल credential-विहीन HTTPS provenance reference हो सकता है।", "UNSAFE_MODEL_SOURCE");
  }
  if (!isPlainObject(manifest.provenance) ||
      typeof manifest.provenance.publisher !== "string" || !manifest.provenance.publisher.trim() ||
      typeof manifest.provenance.reviewedAt !== "string" || !manifest.provenance.reviewedAt.trim() ||
      typeof manifest.provenance.licenseReviewed !== "boolean" ||
      manifest.provenance.licenseReviewed !== true) {
    fail("Model publisher, review date और explicit licence review आवश्यक हैं।", "MODEL_PROVENANCE_INCOMPLETE");
  }
  if (!Array.isArray(manifest.assets) || manifest.assets.length < 1 || manifest.assets.length > MAX_ASSETS) {
    fail("Model में 1 से 64 घोषित local assets आवश्यक हैं।", "INVALID_MODEL_ASSETS");
  }
  const ids = new Set();
  const paths = new Set();
  let totalBytes = 0;
  const assets = manifest.assets.map(asset => {
    if (!isPlainObject(asset)) fail("Model asset descriptor साधारण Object होना चाहिए।", "INVALID_MODEL_ASSET");
    const assetAllowed = new Set(["id", "path", "kind", "sizeBytes", "sha256", "mediaType"]);
    if (Object.keys(asset).some(key => !assetAllowed.has(key))) fail("Model asset में अज्ञात property मिली।", "UNKNOWN_MODEL_ASSET_PROPERTY");
    assertSafeBrainIdPart2(asset.id, "Model asset ID");
    if (ids.has(asset.id)) fail("Model asset ID दोहराया गया है।", "DUPLICATE_MODEL_ASSET_ID");
    ids.add(asset.id);
    const path = normalizeRelativeAssetPath(asset.path);
    if (paths.has(path)) fail("Model asset path दोहराया गया है।", "DUPLICATE_MODEL_ASSET_PATH");
    paths.add(path);
    if (!ASSET_KINDS.has(asset.kind)) fail("Model asset kind अमान्य है।", "INVALID_MODEL_ASSET_KIND");
    const sizeBytes = boundedInteger(asset.sizeBytes, null, 1, MAX_ASSET_BYTES, "Asset size");
    if (!SHA256_PATTERN.test(String(asset.sha256 || ""))) fail("हर Model asset के लिए SHA-256 आवश्यक है।", "MODEL_ASSET_HASH_REQUIRED");
    totalBytes += sizeBytes;
    if (!Number.isSafeInteger(totalBytes) || totalBytes > MAX_TOTAL_ASSET_BYTES) {
      fail("Model का कुल asset आकार अनुमत सीमा से अधिक है।", "MODEL_ASSET_TOTAL_LIMIT");
    }
    if (asset.mediaType !== undefined &&
        (typeof asset.mediaType !== "string" || asset.mediaType.length > 120 || /[\r\n]/.test(asset.mediaType))) {
      fail("Model asset media type अमान्य है।", "INVALID_MODEL_ASSET_MEDIA_TYPE");
    }
    return Object.freeze({
      id: asset.id, path, kind: asset.kind, sizeBytes,
      sha256: asset.sha256.toLowerCase(), mediaType: asset.mediaType || "application/octet-stream"
    });
  });
  if (!Array.isArray(manifest.capabilities) || manifest.capabilities.length < 1 ||
      manifest.capabilities.some(item => !ALLOWED_MODEL_CAPABILITIES.has(item)) ||
      new Set(manifest.capabilities).size !== manifest.capabilities.length) {
    fail("Model capabilities अमान्य या दोहराई गई हैं।", "INVALID_MODEL_CAPABILITIES");
  }
  if (manifest.languageTags !== undefined &&
      (!Array.isArray(manifest.languageTags) || manifest.languageTags.length > 32 ||
       manifest.languageTags.some(item => typeof item !== "string" || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(item)))) {
    fail("Model language tags अमान्य हैं।", "INVALID_MODEL_LANGUAGES");
  }
  if (typeof manifest.manifestSha256 !== "string" || !SHA256_PATTERN.test(manifest.manifestSha256)) {
    fail("Canonical Model manifest के लिए SHA-256 अनिवार्य है।", "MODEL_MANIFEST_HASH_REQUIRED");
  }
  const contextTokens = boundedInteger(manifest.contextTokens, 2048, 128, MAX_CONTEXT_TOKENS, "Context tokens");
  const maxOutputTokens = boundedInteger(manifest.maxOutputTokens, 512, 1, MAX_OUTPUT_TOKENS, "Output tokens");
  if (maxOutputTokens > contextTokens) fail("Output token सीमा context सीमा से अधिक नहीं हो सकती।", "INVALID_TOKEN_BUDGET");
  const minimumMemoryBytes = boundedInteger(manifest.minimumMemoryBytes, null, 1, 2 ** 53 - 1, "Minimum memory");
  if (minimumMemoryBytes < totalBytes) {
    fail("Model का घोषित minimum memory budget उसके कुल assets से कम नहीं हो सकता।", "MODEL_MEMORY_BUDGET_INSUFFICIENT");
  }
  const minimumHardwareConcurrency = boundedInteger(manifest.minimumHardwareConcurrency, 1, 1, 256, "Minimum hardware concurrency");
  return Object.freeze({
    schema: MODEL_SCHEMA, schemaVersion: MODEL_SCHEMA_VERSION,
    id: manifest.id, version: manifest.version, title: manifest.title.trim(),
    format: manifest.format, license: manifest.license, source: source.href,
    provenance: Object.freeze({
      publisher: manifest.provenance.publisher.trim(),
      reviewedAt: manifest.provenance.reviewedAt,
      licenseReviewed: true
    }),
    manifestSha256: manifest.manifestSha256 ? manifest.manifestSha256.toLowerCase() : null,
    assets: Object.freeze(assets), totalAssetBytes: totalBytes,
    capabilities: Object.freeze(manifest.capabilities.slice()),
    contextTokens, maxOutputTokens, minimumMemoryBytes, minimumHardwareConcurrency,
    languageTags: Object.freeze((manifest.languageTags || []).slice()),
    quantization: typeof manifest.quantization === "string" ? manifest.quantization.slice(0, 80) : null,
    createdAt: typeof manifest.createdAt === "string" ? manifest.createdAt : null,
    notes: typeof manifest.notes === "string" ? manifest.notes.slice(0, 1000) : null
  });
}

function manifestIntegrityPayload(normalizedManifest) {
  const { manifestSha256, ...payload } = normalizedManifest;
  return JSON.stringify(payload);
}

async function verifyManifestIntegrity(normalizedManifest, cryptoRef) {
  const actual = await sha256HexPart2(manifestIntegrityPayload(normalizedManifest), cryptoRef);
  if (actual.toLowerCase() !== normalizedManifest.manifestSha256.toLowerCase()) {
    fail("Canonical Model manifest SHA-256 सत्यापन विफल हुआ।", "MODEL_MANIFEST_INTEGRITY_FAILED", {
      expected: normalizedManifest.manifestSha256,
      actual
    });
  }
  return actual;
}

function normalizeBackend(backend) {
  if (!backend || typeof backend !== "object" ||
      backend.kind !== "local-neural-model" || backend.executionMode !== "local" ||
      backend.inferenceRequiresNetwork !== false) {
    fail("केवल स्पष्ट network-free local-neural-model backend स्वीकार्य है।", "NON_LOCAL_MODEL_BACKEND");
  }
  const missing = BACKEND_METHODS.filter(name => typeof backend[name] !== "function");
  if (missing.length) fail("Local Model Backend contract अधूरा है।", "MODEL_BACKEND_INCOMPLETE", { missing });
  if (backend.remoteInference === true || backend.downloadsAssets === true) {
    fail("Backend remote inference या runtime download घोषित नहीं कर सकता।", "REMOTE_MODEL_BEHAVIOR_REJECTED");
  }
  return backend;
}

function normalizeAssetBytes(value, expectedSize) {
  let bytes = value;
  if (value && typeof value.arrayBuffer === "function") {
    return value.arrayBuffer().then(buffer => normalizeAssetBytes(buffer, expectedSize));
  }
  if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
  else if (ArrayBuffer.isView(value)) bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  else fail("Local asset provider को ArrayBuffer, TypedArray या Blob देना होगा।", "INVALID_LOCAL_ASSET_BYTES");
  if (bytes.byteLength !== expectedSize) {
    fail("Local asset size manifest से मेल नहीं खाता।", "MODEL_ASSET_SIZE_MISMATCH", {
      expected: expectedSize, actual: bytes.byteLength
    });
  }
  return bytes;
}

function safeError(error) {
  return Object.freeze({
    code: error && typeof error.code === "string" ? error.code : "MODEL_RUNTIME_FAILED",
    message: error && typeof error.message === "string" ? error.message.slice(0, 500) : String(error).slice(0, 500),
    retryable: Boolean(error && error.retryable)
  });
}

export function createBrainModelRuntimePart2(options = {}) {
  if (!isPlainObject(options)) fail("Runtime options साधारण Object होना चाहिए।", "INVALID_RUNTIME_OPTIONS");
  const core = options.core;
  if (!core || typeof core.registerModule !== "function" ||
      typeof core.unregisterModule !== "function" ||
      typeof core.requestCapabilities !== "function" ||
      typeof core.runTask !== "function" ||
      typeof core.listModules !== "function") {
    fail("Model Runtime को वास्तविक Central Brain Core contract आवश्यक है।", "CORE_CONTRACT_REQUIRED");
  }
  const host = options.host || globalThis;
  const cryptoRef = options.cryptoRef || host.crypto || globalThis.crypto;
  const deviceProvider = options.deviceProvider || (() => {
    const navigatorRef = host.navigator || {};
    const storageRef = navigatorRef.storage;
    return {
      deviceMemoryGiB: typeof navigatorRef.deviceMemory === "number" ? navigatorRef.deviceMemory : null,
      hardwareConcurrency: Number.isSafeInteger(navigatorRef.hardwareConcurrency) ? navigatorRef.hardwareConcurrency : null,
      storageEstimate: storageRef && typeof storageRef.estimate === "function"
        ? storageRef.estimate().then(value => ({ quota: value.quota || null, usage: value.usage || null }))
        : Promise.resolve(null),
      secureContext: host.isSecureContext === true,
      webAssembly: Boolean(host.WebAssembly),
      webGpu: Boolean(navigatorRef.gpu)
    };
  });
  let backend = options.backend ? normalizeBackend(options.backend) : null;
  let state = "unconfigured";
  let manifest = null;
  let loaded = null;
  let moduleRegistered = false;
  let diagnosticsModuleRegistered = false;
  let registrationInProgress = false;
  let initializationPromise = null;
  let activeInference = null;
  let activeLoadController = null;
  let loadPromise = null;
  let disposePromise = null;
  let lastError = null;
  let lastDevice = null;
  let sequence = 0;

  function ensureUsable() {
    if (state === "disposing" || state === "disposed") fail("Model Runtime बंद हो चुका है।", "MODEL_RUNTIME_DISPOSED");
    if (state === "dispose-failed") fail("पिछली Runtime cleanup अधूरी रही; पहले dispose() दोबारा चलाएँ।", "MODEL_RUNTIME_CLEANUP_REQUIRED");
  }
  function ensureReady() {
    ensureUsable();
    if (state !== "ready" || !loaded) fail("कोई सत्यापित Local Model loaded नहीं है।", "MODEL_NOT_READY");
  }
  function assertSignal(signal) {
    if (signal && signal.aborted) fail("Model Runtime operation रद्द हुआ।", "TASK_ABORTED", null, true);
  }
  async function getDeviceInfo() {
    const info = await deviceProvider();
    if (!isPlainObject(info)) fail("Device provider ने invalid diagnostics लौटाए।", "INVALID_DEVICE_DIAGNOSTICS");
    const rawStorageEstimate = await Promise.resolve(info.storageEstimate || null);
    const normalized = {
      deviceMemoryGiB: typeof info.deviceMemoryGiB === "number" && Number.isFinite(info.deviceMemoryGiB) && info.deviceMemoryGiB > 0 ? info.deviceMemoryGiB : null,
      hardwareConcurrency: Number.isSafeInteger(info.hardwareConcurrency) && info.hardwareConcurrency > 0 ? info.hardwareConcurrency : null,
      storageEstimate: isPlainObject(rawStorageEstimate) ? {
        quota: Number.isFinite(rawStorageEstimate.quota) ? rawStorageEstimate.quota : null,
        usage: Number.isFinite(rawStorageEstimate.usage) ? rawStorageEstimate.usage : null
      } : null,
      secureContext: info.secureContext === true,
      webAssembly: info.webAssembly === true,
      webGpu: info.webGpu === true
    };
    lastDevice = Object.freeze(normalized);
    return lastDevice;
  }
  async function checkDevice(manifestValue) {
    const info = await getDeviceInfo();
    if (manifestValue.minimumHardwareConcurrency > 1 && info.hardwareConcurrency === null) {
      fail("Device hardware concurrency उपलब्ध नहीं है; model compatibility सुरक्षित रूप से तय नहीं की जा सकती।", "DEVICE_CAPABILITY_UNKNOWN");
    }
    if (info.hardwareConcurrency !== null && info.hardwareConcurrency < manifestValue.minimumHardwareConcurrency) {
      fail("Device CPU concurrency Model की न्यूनतम आवश्यकता से कम है।", "DEVICE_RESOURCE_INSUFFICIENT");
    }
    if (manifestValue.minimumMemoryBytes > 0) {
      if (info.deviceMemoryGiB === null) fail("Device memory estimate उपलब्ध नहीं है; Model load रोक दिया गया।", "DEVICE_MEMORY_UNKNOWN");
      if (info.deviceMemoryGiB * 1024 ** 3 < manifestValue.minimumMemoryBytes) {
        fail("Device memory estimate Model की न्यूनतम आवश्यकता से कम है।", "DEVICE_MEMORY_INSUFFICIENT");
      }
    }
    if (info.storageEstimate && info.storageEstimate.quota !== null &&
        info.storageEstimate.usage !== null &&
        info.storageEstimate.quota - info.storageEstimate.usage < manifestValue.totalAssetBytes) {
      fail("Browser storage में Model assets के लिए पर्याप्त estimated space उपलब्ध नहीं है।", "DEVICE_STORAGE_INSUFFICIENT");
    }
    return info;
  }
  function createCoreDescriptor() {
    return Object.freeze({
      id: BRAIN_MODEL_RUNTIME_ID_PART2,
      title: "Verified Local Neural Model Runtime",
      version: BRAIN_MODEL_RUNTIME_VERSION_PART2,
      risk: "high",
      capabilities: Object.freeze(["model.inference"]),
      enabled: Boolean(loaded && state === "ready"),
      execute: async taskContext => {
        if (!taskContext || !taskContext.input || !isPlainObject(taskContext.input)) {
          fail("Model inference task input अमान्य है।", "INVALID_INFERENCE_TASK");
        }
        const input = taskContext.input;
        return infer(input.prompt, {
          maxOutputTokens: input.maxOutputTokens,
          temperature: input.temperature,
          signal: taskContext.signal,
          taskId: taskContext.taskId
        });
      }
    });
  }
  function createCoreDiagnosticsDescriptor() {
    return Object.freeze({
      id: BRAIN_MODEL_RUNTIME_ID_PART2 + ".diagnostics",
      title: "Local Model Runtime availability and diagnostics",
      version: BRAIN_MODEL_RUNTIME_VERSION_PART2,
      risk: "low",
      capabilities: Object.freeze([]),
      enabled: true,
      execute: async taskContext => {
        if (taskContext && taskContext.input !== undefined &&
            !isPlainObject(taskContext.input)) {
          fail("Runtime diagnostics input साधारण Object होना चाहिए।", "INVALID_RUNTIME_DIAGNOSTICS_INPUT");
        }
        return diagnostics();
      }
    });
  }
  function registerDiagnosticsModule() {
    if (diagnosticsModuleRegistered) return false;
    const moduleId = BRAIN_MODEL_RUNTIME_ID_PART2 + ".diagnostics";
    const existingModules = core.listModules();
    if (!Array.isArray(existingModules)) {
      fail("Central Core की Module Registry पढ़ी नहीं जा सकी।", "CORE_MODULE_REGISTRY_UNAVAILABLE");
    }
    if (existingModules.some(item => item && item.id === moduleId)) {
      fail("Model Runtime diagnostics Module ID पहले से किसी अन्य module के पास है.",
        "MODEL_RUNTIME_DIAGNOSTICS_MODULE_CONFLICT");
    }
    let registeredByThisRuntime = false;
    try {
      core.registerModule(createCoreDiagnosticsDescriptor());
      registeredByThisRuntime = true;
      if (state === "disposing" || state === "disposed") {
        try { core.unregisterModule(moduleId); } catch (_) {}
        fail("Diagnostics registration के दौरान Model Runtime बंद हुआ।", "MODEL_RUNTIME_DISPOSED");
      }
      diagnosticsModuleRegistered = true;
      return true;
    } catch (error) {
      if (registeredByThisRuntime) {
        try { core.unregisterModule(moduleId); } catch (_) {}
      }
      diagnosticsModuleRegistered = false;
      throw error;
    }
  }
  function unregisterDiagnosticsModule() {
    if (!diagnosticsModuleRegistered) return false;
    const moduleId = BRAIN_MODEL_RUNTIME_ID_PART2 + ".diagnostics";
    const removed = core.unregisterModule(moduleId);
    const remaining = core.listModules();
    if (!Array.isArray(remaining)) {
      fail("Core Registry diagnostics cleanup के बाद सत्यापित नहीं हो सकी।",
        "CORE_MODULE_REGISTRY_UNAVAILABLE");
    }
    diagnosticsModuleRegistered = remaining.some(item => item && item.id === moduleId);
    if (diagnosticsModuleRegistered) {
      fail("Runtime diagnostics Module Core Registry से हटाया नहीं जा सका।",
        "CORE_DIAGNOSTICS_UNREGISTER_FAILED");
    }
    return removed;
  }
  function initialize() {
    ensureUsable();
    if (diagnosticsModuleRegistered) return Promise.resolve(diagnostics());
    if (initializationPromise) return initializationPromise;
    initializationPromise = Promise.resolve().then(() => {
      ensureUsable();
      registerDiagnosticsModule();
      return diagnostics();
    }).catch(error => {
      lastError = safeError(error);
      initializationPromise = null;
      throw error;
    });
    return initializationPromise;
  }
  function registerCoreModule() {
    if (moduleRegistered) return false;
    if (registrationInProgress) fail("Model Runtime Core registration पहले से चल रहा है।", "CORE_REGISTRATION_IN_PROGRESS");
    const existingModules = core.listModules();
    if (!Array.isArray(existingModules)) {
      fail("Central Core की Module Registry पढ़ी नहीं जा सकी।", "CORE_MODULE_REGISTRY_UNAVAILABLE");
    }
    if (existingModules.some(item => item && item.id === BRAIN_MODEL_RUNTIME_ID_PART2)) {
      fail("Model Runtime का Module ID पहले से किसी अन्य module के पास है।", "MODEL_RUNTIME_MODULE_CONFLICT");
    }
    registrationInProgress = true;
    let registeredByThisRuntime = false;
    try {
      core.registerModule(createCoreDescriptor());
      registeredByThisRuntime = true;
      if (state === "disposing" || state === "disposed") {
        try { core.unregisterModule(BRAIN_MODEL_RUNTIME_ID_PART2); } catch (_) {}
        fail("Core registration के दौरान Model Runtime बंद हुआ।", "MODEL_RUNTIME_DISPOSED");
      }
      moduleRegistered = true;
      return true;
    } catch (error) {
      // Never remove a pre-existing module when Core rejects a duplicate ID.
      // Cleanup is allowed only after this Runtime's own registration returned.
      if (registeredByThisRuntime) {
        try { core.unregisterModule(BRAIN_MODEL_RUNTIME_ID_PART2); } catch (_) {}
      }
      moduleRegistered = false;
      throw error;
    } finally {
      registrationInProgress = false;
    }
  }
  function unregisterCoreModule() {
    if (!moduleRegistered && !registrationInProgress) return false;
    const removed = core.unregisterModule(BRAIN_MODEL_RUNTIME_ID_PART2);
    const remaining = core.listModules();
    if (!Array.isArray(remaining)) {
      fail("Core की Module Registry cleanup के बाद सत्यापित नहीं की जा सकी।",
        "CORE_MODULE_REGISTRY_UNAVAILABLE");
    }
    const stillRegistered = remaining.some(item => item && item.id === BRAIN_MODEL_RUNTIME_ID_PART2);
    moduleRegistered = stillRegistered;
    if (stillRegistered) {
      fail("Model Runtime Module Core Registry से हटाया नहीं जा सका।",
        "CORE_MODULE_UNREGISTER_FAILED");
    }
    return removed;
  }
  function configureModel(input) {
    ensureUsable();
    if (loaded || loadPromise || state === "loading" || state === "ready") {
      fail("Loaded या loading Model को reconfigure नहीं किया जा सकता।", "MODEL_CONFIGURATION_LOCKED");
    }
    manifest = normalizeModelManifest(input);
    state = backend ? "configured" : "backend-unavailable";
    lastError = null;
    return manifest;
  }
  function configureBackend(nextBackend) {
    ensureUsable();
    if (loaded || loadPromise || state === "loading" || state === "ready") {
      fail("Loaded या loading Model के दौरान Backend नहीं बदला जा सकता।", "MODEL_BACKEND_LOCKED");
    }
    backend = normalizeBackend(nextBackend);
    state = manifest ? "configured" : "unconfigured";
    lastError = null;
    return diagnostics();
  }
  async function verifyAssets(provider, signal) {
    if (typeof provider !== "function") fail("Local asset provider function आवश्यक है; Runtime स्वयं download नहीं करता।", "LOCAL_ASSET_PROVIDER_REQUIRED");
    const verified = [];
    for (const descriptor of manifest.assets) {
      assertSignal(signal);
      const raw = await provider(Object.freeze({ ...descriptor, modelId: manifest.id, modelVersion: manifest.version }), signal);
      assertSignal(signal);
      const bytes = await normalizeAssetBytes(raw, descriptor.sizeBytes);
      const digest = await sha256HexPart2(bytes, cryptoRef);
      if (digest.toLowerCase() !== descriptor.sha256) {
        fail("Local Model asset SHA-256 manifest से मेल नहीं खाता।", "MODEL_ASSET_INTEGRITY_FAILED", {
          assetId: descriptor.id, expected: descriptor.sha256, actual: digest
        });
      }
      verified.push(Object.freeze({
        id: descriptor.id, path: descriptor.path, kind: descriptor.kind,
        sizeBytes: descriptor.sizeBytes, sha256: digest, bytes
      }));
    }
    return Object.freeze(verified);
  }
  async function loadModel(assetProvider, event, optionsLoad = {}) {
    ensureUsable();
    if (!manifest) fail("पहले validated Model manifest configure करें।", "MODEL_MANIFEST_REQUIRED");
    if (!backend) fail("कोई वास्तविक local inference backend उपलब्ध नहीं है।", "MODEL_BACKEND_UNAVAILABLE");
    if (loaded) return diagnostics();
    if (loadPromise) return loadPromise;
    if (!isPlainObject(optionsLoad) || Object.keys(optionsLoad).some(key => key !== "signal")) {
      fail("Model load options में केवल AbortSignal स्वीकार्य है।", "INVALID_MODEL_LOAD_OPTIONS");
    }
    const callerSignal = optionsLoad.signal || null;
    if (callerSignal && (typeof callerSignal.aborted !== "boolean" ||
        typeof callerSignal.addEventListener !== "function" ||
        typeof callerSignal.removeEventListener !== "function")) {
      fail("Model load signal वैध AbortSignal होना चाहिए।", "INVALID_ABORT_SIGNAL");
    }
    assertSignal(callerSignal);
    // The native trusted-event check is synchronous and remains the permission boundary.
    const grantedCapabilities = core.requestCapabilities(["model.inference"], event);
    if (!Array.isArray(grantedCapabilities) || !grantedCapabilities.includes("model.inference")) {
      fail("स्थानीय Model चलाने के लिए model.inference अनुमति स्वीकृत होना आवश्यक है।",
        "MODEL_INFERENCE_PERMISSION_DENIED");
    }
    const AbortControllerConstructor = host && typeof host.AbortController === "function"
      ? host.AbortController
      : (typeof AbortController === "function" ? AbortController : null);
    if (!AbortControllerConstructor) fail("इस Browser में Model load cancellation के लिए AbortController उपलब्ध नहीं है।", "ABORT_CONTROLLER_UNAVAILABLE");
    const loadController = new AbortControllerConstructor();
    const signal = loadController.signal;
    const abortFromCaller = () => {
      try { loadController.abort(callerSignal.reason); } catch (_) { loadController.abort(); }
    };
    if (callerSignal) callerSignal.addEventListener("abort", abortFromCaller, { once: true });
    activeLoadController = loadController;
    state = "loading";
    lastError = null;
    loadPromise = (async () => {
      let backendLoadStarted = false;
      try {
        await verifyManifestIntegrity(manifest, cryptoRef);
        assertSignal(signal);
        await checkDevice(manifest);
        assertSignal(signal);
        const verifiedAssets = await verifyAssets(assetProvider, signal);
        assertSignal(signal);
        const probe = await backend.probe(Object.freeze({ manifest, device: lastDevice }));
        assertSignal(signal);
        if (!isPlainObject(probe) || probe.supported !== true || probe.localOnly !== true) {
          fail("Local backend ने Model/Device support प्रमाणित नहीं किया।", "MODEL_BACKEND_UNSUPPORTED", {
            backendId: backend.id || null
          });
        }
        backendLoadStarted = true;
        const result = await backend.load(Object.freeze({
          manifest,
          assets: verifiedAssets,
          device: lastDevice,
          signal
        }));
        assertSignal(signal);
        if (state === "disposing" || state === "disposed") {
          fail("Model load के दौरान Runtime बंद किया गया।", "MODEL_RUNTIME_DISPOSED");
        }
        if (!isPlainObject(result) || result.loaded !== true ||
            result.modelId !== manifest.id || result.modelVersion !== manifest.version) {
          fail("Backend load result model identity से मेल नहीं खाता।", "MODEL_BACKEND_LOAD_INVALID");
        }
        loaded = Object.freeze({
          modelId: manifest.id,
          modelVersion: manifest.version,
          backendId: typeof backend.id === "string" ? backend.id : "local-backend",
          loadedAt: Date.now(),
          assetCount: verifiedAssets.length,
          totalAssetBytes: manifest.totalAssetBytes
        });
        state = "ready";
        registerCoreModule();
        return diagnostics();
      } catch (error) {
        if (backendLoadStarted) {
          try { await backend.unload(); } catch (_) {}
        }
        loaded = null;
        try { unregisterCoreModule(); } catch (_) {}
        state = state === "disposing" || state === "disposed" ? state : (backend ? "failed" : "backend-unavailable");
        lastError = safeError(error);
        if (error instanceof BrainModelRuntimeErrorPart2) throw error;
        throw new BrainModelRuntimeErrorPart2("Local Model load विफल हुआ।", "MODEL_LOAD_FAILED", null, false, error);
      } finally {
        if (callerSignal) callerSignal.removeEventListener("abort", abortFromCaller);
        if (activeLoadController === loadController) activeLoadController = null;
        loadPromise = null;
      }
    })();
    return loadPromise;
  }
  async function infer(prompt, inferenceOptions = {}) {
    ensureReady();
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
      fail("Inference prompt खाली या सीमा से बड़ा है।", "INVALID_INFERENCE_PROMPT");
    }
    if (!isPlainObject(inferenceOptions)) fail("Inference options साधारण Object होना चाहिए।", "INVALID_INFERENCE_OPTIONS");
    const allowed = new Set(["maxOutputTokens", "temperature", "signal", "taskId"]);
    if (Object.keys(inferenceOptions).some(key => !allowed.has(key))) fail("Inference options में अज्ञात property मिली।", "UNKNOWN_INFERENCE_OPTION");
    if (activeInference) fail("इस Model Runtime में एक समय में केवल एक inference task चलेगा।", "INFERENCE_BUSY", null, true);
    const signal = inferenceOptions.signal || null;
    if (signal && (typeof signal.aborted !== "boolean" ||
        typeof signal.addEventListener !== "function" ||
        typeof signal.removeEventListener !== "function")) {
      fail("Inference signal वैध AbortSignal होना चाहिए।", "INVALID_ABORT_SIGNAL");
    }
    assertSignal(signal);
    const maxOutputTokens = boundedInteger(inferenceOptions.maxOutputTokens, manifest.maxOutputTokens, 1,
      Math.min(MAX_OUTPUT_TOKENS, manifest.maxOutputTokens), "Output tokens");
    const temperature = inferenceOptions.temperature === undefined ? 0.2 : inferenceOptions.temperature;
    if (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
      fail("Inference temperature 0 से 2 के बीच होना चाहिए।", "INVALID_INFERENCE_TEMPERATURE");
    }
    const taskId = inferenceOptions.taskId === undefined
      ? "model-inference-" + (++sequence)
      : inferenceOptions.taskId;
    if (typeof taskId !== "string" || !ID_PATTERN.test(taskId)) {
      fail("Inference task ID अमान्य है।", "INVALID_INFERENCE_TASK_ID");
    }
    const AbortControllerConstructor = host && typeof host.AbortController === "function"
      ? host.AbortController
      : (typeof AbortController === "function" ? AbortController : null);
    if (!AbortControllerConstructor) fail("इस Browser में Inference cancellation के लिए AbortController उपलब्ध नहीं है।", "ABORT_CONTROLLER_UNAVAILABLE");
    const controller = new AbortControllerConstructor();
    const abortFromCaller = () => { try { controller.abort(signal.reason); } catch (_) { controller.abort(); } };
    if (signal) signal.addEventListener("abort", abortFromCaller, { once: true });
    const task = { id: taskId, controller, promise: null };
    activeInference = task;
    const execution = (async () => {
      try {
        const raw = await backend.infer(Object.freeze({
          prompt: prompt.trim(),
          maxOutputTokens,
          temperature,
          signal: controller.signal,
          model: loaded,
          manifest
        }));
        assertSignal(controller.signal);
        let output;
        try { output = cloneSafeJsonPart2(raw); }
        catch (error) { fail("Inference backend ने non-JSON या unsafe output लौटाया।", "INVALID_MODEL_OUTPUT", null, false, error); }
        if (!isPlainObject(output) || typeof output.text !== "string" ||
            output.text.length > MAX_OUTPUT_CHARS) {
          fail("Inference output schema या आकार अमान्य है।", "INVALID_MODEL_OUTPUT");
        }
        const usage = isPlainObject(output.usage) ? {
          inputTokens: Number.isSafeInteger(output.usage.inputTokens) && output.usage.inputTokens >= 0
            ? output.usage.inputTokens : null,
          outputTokens: Number.isSafeInteger(output.usage.outputTokens) && output.usage.outputTokens >= 0 &&
            output.usage.outputTokens <= maxOutputTokens ? output.usage.outputTokens : null
        } : null;
        return Object.freeze({
          schema: "swar-sadhika.model-inference-result",
          modelId: manifest.id,
          modelVersion: manifest.version,
          backendId: loaded.backendId,
          text: output.text,
          finishReason: typeof output.finishReason === "string" ? output.finishReason.slice(0, 80) : "unknown",
          usage: usage ? Object.freeze(usage) : null,
          localOnly: true,
          completedAt: Date.now()
        });
      } catch (error) {
        lastError = safeError(error);
        if (error instanceof BrainModelRuntimeErrorPart2) throw error;
        if (controller.signal.aborted) fail("Inference task रद्द हुआ।", "TASK_ABORTED", null, true, error);
        throw new BrainModelRuntimeErrorPart2("Local Model inference विफल हुआ।", "MODEL_INFERENCE_FAILED", null, false, error);
      } finally {
        if (signal) signal.removeEventListener("abort", abortFromCaller);
        if (activeInference === task) activeInference = null;
      }
    })();
    task.promise = execution;
    return execution;
  }
  async function unloadModel() {
    ensureUsable();
    if (activeLoadController) {
      try { activeLoadController.abort("model-unload"); } catch (_) { activeLoadController.abort(); }
    }
    if (loadPromise) {
      try { await loadPromise; } catch (_) {}
    }
    const inference = activeInference;
    if (inference) {
      try { inference.controller.abort("model-unload"); } catch (_) { inference.controller.abort(); }
      if (inference.promise) { try { await inference.promise; } catch (_) {} }
    }
    let error = null;
    if (backend && loaded) {
      try { await backend.unload(); } catch (caught) { error = caught; }
    }
    loaded = null;
    try { unregisterCoreModule(); } catch (caught) { if (!error) error = caught; }
    if (state !== "disposing" && state !== "disposed") state = backend ? (manifest ? "configured" : "unconfigured") : "backend-unavailable";
    if (error) {
      lastError = safeError(error);
      throw new BrainModelRuntimeErrorPart2("Model unload में cleanup error आया।", "MODEL_UNLOAD_FAILED", null, false, error);
    }
    return true;
  }
  function diagnostics() {
    return Object.freeze({
      module: "brain-model-runtime-part2",
      version: BRAIN_MODEL_RUNTIME_VERSION_PART2,
      id: BRAIN_MODEL_RUNTIME_ID_PART2,
      mode: BRAIN_MODEL_RUNTIME_MODE_PART2,
      state,
      localOnly: true,
      networkAccess: false,
      remoteInference: false,
      assetDownloads: false,
      backendConfigured: Boolean(backend),
      backendId: backend && typeof backend.id === "string" ? backend.id : null,
      backendKind: backend ? backend.kind : null,
      modelConfigured: Boolean(manifest),
      modelId: manifest ? manifest.id : null,
      modelVersion: manifest ? manifest.version : null,
      modelFormat: manifest ? manifest.format : null,
      modelLoaded: Boolean(loaded),
      loadedModel: loaded,
      moduleRegistered,
      diagnosticsModuleRegistered,
      initialized: diagnosticsModuleRegistered,
      registrationInProgress,
      activeInference: activeInference ? activeInference.id : null,
      assetCount: manifest ? manifest.assets.length : 0,
      totalAssetBytes: manifest ? manifest.totalAssetBytes : 0,
      device: lastDevice,
      inferenceAvailable: Boolean(backend && loaded && state === "ready"),
      automaticWeightTraining: false,
      lastError
    });
  }
  async function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return false;
    state = "disposing";
    const pendingDispose = Promise.resolve().then(async () => {
      if (activeLoadController) {
        try { activeLoadController.abort("runtime-disposed"); } catch (_) { activeLoadController.abort(); }
      }
      if (loadPromise) {
        try { await loadPromise; } catch (_) {}
      }
      const inference = activeInference;
      if (inference) {
        try { inference.controller.abort("runtime-disposed"); } catch (_) { inference.controller.abort(); }
        if (inference.promise) { try { await inference.promise; } catch (_) {} }
      }
      let firstError = null;
      let backendReleased = !loaded || !backend;
      if (backend && loaded) {
        try {
          await backend.unload();
          backendReleased = true;
        } catch (error) {
          firstError = error;
        }
      }
      if (backendReleased) loaded = null;
      try { unregisterCoreModule(); } catch (error) { if (!firstError) firstError = error; }
      try { unregisterDiagnosticsModule(); } catch (error) { if (!firstError) firstError = error; }
      if (firstError) {
        state = "dispose-failed";
        lastError = safeError(firstError);
        throw new BrainModelRuntimeErrorPart2("Model Runtime disposal में cleanup विफल हुआ।", "MODEL_RUNTIME_DISPOSE_FAILED", null, false, firstError);
      }
      state = "disposed";
      return true;
    });
    disposePromise = pendingDispose;
    try {
      return await pendingDispose;
    } finally {
      if (disposePromise === pendingDispose) disposePromise = null;
    }
  }

  return Object.freeze({
    version: BRAIN_MODEL_RUNTIME_VERSION_PART2,
    id: BRAIN_MODEL_RUNTIME_ID_PART2,
    initialize,
    configureModel,
    configureBackend,
    loadModel,
    infer,
    unloadModel,
    getStatus: diagnostics,
    diagnostics,
    dispose
  });
}

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push({
    id, passed: Boolean(passed), ...(message ? { message } : {})
  });
  let runtime = null;
  let core = null;
  let backend = null;
  let unloadCount = 0;
  const grants = new Set();
  const modules = new Map();
  const trustedEvent = Object.freeze({ type: "click", isTrusted: true });
  let permissionMode = "allow";
  let onCoreRegister = null;
  let failUnregister = false;
  const deviceProvider = () => ({
    deviceMemoryGiB: 8,
    hardwareConcurrency: 8,
    storageEstimate: { quota: 8 * 1024 ** 3, usage: 1024 },
    secureContext: true,
    webAssembly: true,
    webGpu: false
  });
  try {
    let invalidCoreRejected = false;
    try { createBrainModelRuntimePart2({ core: {} }); }
    catch (error) { invalidCoreRejected = error.code === "CORE_CONTRACT_REQUIRED"; }
    check("runtime-requires-central-core-contract", invalidCoreRejected);

    let remoteBackendRejected = false;
    const validCoreContract = {
      registerModule() { return true; },
      unregisterModule() { return true; },
      requestCapabilities() { return ["model.inference"]; },
      runTask() { return Promise.resolve(null); },
      listModules() { return []; }
    };
    try {
      createBrainModelRuntimePart2({
        core: validCoreContract,
        backend: { kind: "cloud", executionMode: "remote", inferenceRequiresNetwork: true }
      });
    } catch (error) { remoteBackendRejected = error.code === "NON_LOCAL_MODEL_BACKEND"; }
    check("remote-backend-is-rejected-by-execution-policy", remoteBackendRejected);

    core = {
      registerModule(descriptor) {
        if (modules.has(descriptor.id)) fail("duplicate", "DUPLICATE_MODULE");
        modules.set(descriptor.id, descriptor);
        if (typeof onCoreRegister === "function") onCoreRegister(descriptor);
        return { id: descriptor.id };
      },
      unregisterModule(id) {
        if (failUnregister) fail("injected Core unregister failure", "TEST_UNREGISTER_FAILURE");
        return modules.delete(id);
      },
      listModules() { return [...modules.values()].map(item => ({ id: item.id })); },
      requestCapabilities(capabilities, event) {
        if (!event || event.isTrusted !== true || event.type !== "click") fail("gesture", "USER_GESTURE_REQUIRED");
        if (permissionMode === "deny") return [];
        capabilities.forEach(item => grants.add(item));
        return capabilities.slice();
      },
      async runTask(id, input) {
        const descriptor = modules.get(id);
        if (!descriptor) fail("missing", "MODULE_NOT_REGISTERED");
        if (descriptor.capabilities.some(item => !grants.has(item))) fail("denied", "CAPABILITY_REQUIRED");
        return descriptor.execute({ input, signal: new AbortController().signal, taskId: "selftest-task" });
      }
    };
    backend = {
      id: "selftest.local-backend",
      kind: "local-neural-model",
      executionMode: "local",
      inferenceRequiresNetwork: false,
      async probe() { return { supported: true, localOnly: true }; },
      async load({ manifest }) { return { loaded: true, modelId: manifest.id, modelVersion: manifest.version }; },
      async infer({ prompt }) { return { text: "स्थानीय परीक्षण: " + prompt, finishReason: "stop", usage: { inputTokens: 2, outputTokens: 3 } }; },
      async unload() { unloadCount += 1; },
      diagnostics() { return { localOnly: true }; }
    };
    runtime = createBrainModelRuntimePart2({ core, host: globalThis, deviceProvider });
    const initializedDiagnostics = await runtime.initialize();
    const statusModuleId = BRAIN_MODEL_RUNTIME_ID_PART2 + ".diagnostics";
    const statusModule = modules.get(statusModuleId);
    const coreStatus = await core.runTask(statusModuleId, {});
    check("runtime-initialization-registers-a-low-risk-core-diagnostics-skill",
      initializedDiagnostics.initialized === true &&
      initializedDiagnostics.diagnosticsModuleRegistered === true &&
      Boolean(statusModule) && statusModule.risk === "low" &&
      statusModule.capabilities.length === 0 &&
      coreStatus.state === "unconfigured" &&
      coreStatus.inferenceAvailable === false);
    const repeatedInitialization = await runtime.initialize();
    check("runtime-initialization-is-idempotent",
      repeatedInitialization.diagnosticsModuleRegistered === true &&
      modules.get(statusModuleId) === statusModule);
    const initial = runtime.diagnostics();
    check("runtime-starts-without-fabricated-model-or-inference",
      initial.state === "unconfigured" && !initial.backendConfigured &&
      !initial.modelConfigured && !initial.inferenceAvailable &&
      initial.networkAccess === false && initial.remoteInference === false);

    let invalidManifestRejected = false;
    try {
      runtime.configureModel({
        schema: MODEL_SCHEMA, schemaVersion: MODEL_SCHEMA_VERSION,
        id: "unsafe-model", version: "1.0.0", title: "Unsafe", format: "gguf",
        license: "apache-2.0", source: "https://example.org/model",
        provenance: { publisher: "Example", reviewedAt: "2026-01-01", licenseReviewed: true },
        manifestSha256: "a".repeat(64),
        assets: [{ id: "weights", path: "../weights.gguf", kind: "weights", sizeBytes: 1, sha256: "a".repeat(64) }],
        capabilities: ["text-generation"]
      });
    } catch (error) { invalidManifestRejected = error.code === "UNSAFE_MODEL_ASSET_PATH"; }
    check("manifest-rejects-path-traversal", invalidManifestRejected);

    const bytes = new Uint8Array([83, 87, 65, 82, 45, 66, 82, 65, 73, 78]);
    const hash = await sha256HexPart2(bytes, globalThis.crypto);
    const manifest = {
      schema: MODEL_SCHEMA,
      schemaVersion: MODEL_SCHEMA_VERSION,
      id: "selftest-local-model",
      version: "1.0.0",
      title: "Self-test Local Model",
      format: "gguf",
      license: "apache-2.0",
      source: "https://example.org/models/selftest-local-model",
      provenance: { publisher: "Swar-Sadhika Self-Test", reviewedAt: "2026-12-22", licenseReviewed: true },
      assets: [{ id: "weights-main", path: "model/weights.gguf", kind: "weights", sizeBytes: bytes.byteLength, sha256: hash }],
      capabilities: ["text-generation"],
      contextTokens: 2048,
      maxOutputTokens: 128,
      minimumMemoryBytes: 1024,
      minimumHardwareConcurrency: 2,
      languageTags: ["hi", "sa", "en"]
    };
    const hashInput = normalizeModelManifest({ ...manifest, manifestSha256: "0".repeat(64) });
    manifest.manifestSha256 = await sha256HexPart2(manifestIntegrityPayload(hashInput), globalThis.crypto);
    const normalized = runtime.configureModel(manifest);
    check("model-manifest-validates-local-provenance-integrity-and-resource-contract",
      normalized.id === manifest.id && normalized.assets.length === 1 &&
      normalized.totalAssetBytes === bytes.byteLength && normalized.minimumMemoryBytes === 1024);

    runtime.configureBackend(backend);
    let manifestIntegrityRejected = false;
    try {
      runtime.configureModel({ ...manifest, manifestSha256: "0".repeat(64) });
      await runtime.loadModel(async () => bytes, trustedEvent);
    } catch (error) {
      manifestIntegrityRejected = error.code === "MODEL_MANIFEST_INTEGRITY_FAILED";
    }
    check("manifest-checksum-is-required-and-verified-before-asset-load", manifestIntegrityRejected);
    runtime.configureModel(manifest);
    let permissionDenied = false;
    try { await runtime.loadModel(async () => bytes, null); }
    catch (error) { permissionDenied = error.code === "USER_GESTURE_REQUIRED"; }
    check("model-load-requires-explicit-user-gesture-and-core-permission", permissionDenied);
    permissionMode = "deny";
    let deniedAssetProviderCalled = false;
    let explicitDenialRejected = false;
    try {
      await runtime.loadModel(async () => {
        deniedAssetProviderCalled = true;
        return bytes;
      }, trustedEvent);
    } catch (error) {
      explicitDenialRejected = error.code === "MODEL_INFERENCE_PERMISSION_DENIED";
    }
    permissionMode = "allow";
    check("user-denied-model-inference-permission-blocks-all-model-loading",
      explicitDenialRejected && !deniedAssetProviderCalled &&
      runtime.diagnostics().modelLoaded === false);

    let integrityRejected = false;
    try {
      await runtime.loadModel(async () => new Uint8Array([0, 1, 2]), trustedEvent);
    } catch (error) { integrityRejected = error.code === "MODEL_ASSET_SIZE_MISMATCH"; }
    check("model-assets-are-size-checked-before-backend-load", integrityRejected);

    await runtime.loadModel(async () => bytes, trustedEvent);
    check("verified-local-assets-load-through-injected-local-backend",
      runtime.diagnostics().state === "ready" &&
      runtime.diagnostics().modelLoaded === true &&
      runtime.diagnostics().moduleRegistered === true &&
      modules.has(BRAIN_MODEL_RUNTIME_ID_PART2));

    const result = await runtime.infer("नमस्ते", { maxOutputTokens: 64, temperature: 0.1 });
    check("inference-result-is-schema-validated-and-model-bound",
      result.schema === "swar-sadhika.model-inference-result" &&
      result.text.includes("नमस्ते") && result.modelId === manifest.id &&
      result.localOnly === true && result.usage.outputTokens === 3);

    const coreResult = await core.runTask(BRAIN_MODEL_RUNTIME_ID_PART2, {
      prompt: "Core से स्थानीय inference",
      maxOutputTokens: 64
    });
    check("runtime-is-dispatched-through-central-core",
      coreResult.text.includes("Core से स्थानीय inference"));

    const originalInfer = backend.infer;
    let backendSawAbort = false;
    backend.infer = ({ signal }) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        backendSawAbort = true;
        reject(new Error("test inference aborted"));
      }, { once: true });
    });
    const pendingInference = runtime.infer("रद्द किया जाने वाला परीक्षण");
    const unloadDuringInference = runtime.unloadModel();
    let inferenceCancelled = false;
    try { await pendingInference; }
    catch (error) { inferenceCancelled = error.code === "TASK_ABORTED"; }
    await unloadDuringInference;
    backend.infer = originalInfer;
    check("unload-aborts-and-awaits-active-inference-before-backend-release",
      inferenceCancelled && backendSawAbort &&
      runtime.diagnostics().activeInference === null &&
      runtime.diagnostics().modelLoaded === false &&
      !modules.has(BRAIN_MODEL_RUNTIME_ID_PART2));

    const cleanupRuntime = createBrainModelRuntimePart2({
      core, host: globalThis, deviceProvider, backend
    });
    cleanupRuntime.configureModel(manifest);
    await cleanupRuntime.loadModel(async () => bytes, trustedEvent);
    failUnregister = true;
    let unregisterFailureReported = false;
    try { await cleanupRuntime.unloadModel(); }
    catch (error) { unregisterFailureReported = error.code === "MODEL_UNLOAD_FAILED"; }
    check("failed-core-unregister-remains-visible-in-runtime-diagnostics",
      unregisterFailureReported &&
      cleanupRuntime.diagnostics().moduleRegistered === true &&
      modules.has(BRAIN_MODEL_RUNTIME_ID_PART2));
    failUnregister = false;
    await cleanupRuntime.dispose();
    check("runtime-dispose-retries-and-completes-failed-core-unregister",
      cleanupRuntime.diagnostics().state === "disposed" &&
      cleanupRuntime.diagnostics().moduleRegistered === false &&
      !modules.has(BRAIN_MODEL_RUNTIME_ID_PART2));

    const existingRuntimeModule = { id: BRAIN_MODEL_RUNTIME_ID_PART2, owner: "pre-existing-test-module" };
    modules.set(BRAIN_MODEL_RUNTIME_ID_PART2, existingRuntimeModule);
    const collisionRuntime = createBrainModelRuntimePart2({
      core, host: globalThis, deviceProvider, backend
    });
    collisionRuntime.configureModel(manifest);
    let existingModulePreserved = false;
    try {
      await collisionRuntime.loadModel(async () => bytes, trustedEvent);
    } catch (error) {
      existingModulePreserved = error.code === "MODEL_RUNTIME_MODULE_CONFLICT" &&
        modules.get(BRAIN_MODEL_RUNTIME_ID_PART2) === existingRuntimeModule;
    }
    check("duplicate-core-module-conflict-never-removes-pre-existing-module",
      existingModulePreserved && !collisionRuntime.diagnostics().moduleRegistered);
    await collisionRuntime.dispose();
    modules.delete(BRAIN_MODEL_RUNTIME_ID_PART2);

    let reentrantRuntime = null;
    let reentrantRegistrationRejected = false;
    reentrantRuntime = createBrainModelRuntimePart2({
      core, host: globalThis, deviceProvider, backend
    });
    reentrantRuntime.configureModel(manifest);
    onCoreRegister = descriptor => {
      if (descriptor.id === BRAIN_MODEL_RUNTIME_ID_PART2) void reentrantRuntime.dispose();
    };
    try {
      await reentrantRuntime.loadModel(async () => bytes, trustedEvent);
    } catch (error) {
      reentrantRegistrationRejected = error.code === "MODEL_RUNTIME_DISPOSED";
    }
    onCoreRegister = null;
    await reentrantRuntime.dispose();
    check("reentrant-core-registration-cannot-resurrect-disposed-runtime",
      reentrantRegistrationRejected &&
      reentrantRuntime.diagnostics().state === "disposed" &&
      !modules.has(BRAIN_MODEL_RUNTIME_ID_PART2));

    const lowDeviceRuntime = createBrainModelRuntimePart2({
      core,
      host: globalThis,
      deviceProvider: () => ({
        deviceMemoryGiB: 0.25, hardwareConcurrency: 1,
        storageEstimate: { quota: 1024, usage: 0 },
        secureContext: true, webAssembly: true, webGpu: false
      }),
      backend
    });
    const lowDeviceManifest = {
      ...manifest,
      id: "low-device-model",
      minimumMemoryBytes: 1024 ** 3,
      minimumHardwareConcurrency: 4
    };
    const lowDeviceHashInput = normalizeModelManifest({
      ...lowDeviceManifest,
      manifestSha256: "0".repeat(64)
    });
    lowDeviceManifest.manifestSha256 = await sha256HexPart2(
      manifestIntegrityPayload(lowDeviceHashInput), globalThis.crypto
    );
    lowDeviceRuntime.configureModel(lowDeviceManifest);
    let resourceRejected = false;
    try { await lowDeviceRuntime.loadModel(async () => bytes, trustedEvent); }
    catch (error) { resourceRejected = error.code === "DEVICE_RESOURCE_INSUFFICIENT"; }
    check("device-resource-limits-block-incompatible-model",
      resourceRejected && !lowDeviceRuntime.diagnostics().modelLoaded);
    await lowDeviceRuntime.dispose();

    const firstDisposeResult = await runtime.dispose();
    const terminalDiagnostics = runtime.diagnostics();
    const secondDisposeResult = await runtime.dispose();
    const runtimeModuleRemains = modules.has(BRAIN_MODEL_RUNTIME_ID_PART2);
    check("runtime-dispose-is-terminal-and-idempotent",
      firstDisposeResult === true &&
      terminalDiagnostics.state === "disposed" &&
      secondDisposeResult === false &&
      !runtimeModuleRemains &&
      !modules.has(BRAIN_MODEL_RUNTIME_ID_PART2 + ".diagnostics"));
  } catch (error) {
    checks.push({
      id: "model-runtime-self-test-unexpected-error",
      passed: false,
      message: error && error.message ? error.message : String(error)
    });
  } finally {
    if (runtime) {
      try { await runtime.dispose(); } catch (_) {}
    }
  }
  const failed = checks.filter(item => !item.passed);
  return Object.freeze({
    module: "brain-model-runtime-part2",
    version: BRAIN_MODEL_RUNTIME_VERSION_PART2,
    status: failed.length ? "FAILED" : "PASSED",
    total: checks.length,
    passed: checks.length - failed.length,
    failed: failed.length,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks.map(item => Object.freeze({ ...item })))
  });
}
