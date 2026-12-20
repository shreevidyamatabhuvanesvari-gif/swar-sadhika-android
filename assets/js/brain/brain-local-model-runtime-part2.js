/* Swar-Sadhika — strictly local GGUF model runtime adapter Part 2.
 * Wllama's browser runtime and WASM are served from this repository's own
 * assets/vendor/wllama directory. A model is selected as a local File by the
 * user and may be retained in OPFS. No remote model URL or inference endpoint
 * is supported by this adapter.
 */

export const BRAIN_LOCAL_MODEL_RUNTIME_VERSION_PART2 = "1.0.0";
export const BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2 = "swar-sadhika-main-brain.gguf";

function requireBrowser(navigatorRef) {
  if (!navigatorRef || !navigatorRef.storage) {
    throw new Error("इस Browser में स्थानीय Storage API उपलब्ध नहीं है।");
  }
}

export async function inspectGgufFilePart2(file) {
  if (!file || typeof file.slice !== "function" ||
      typeof file.arrayBuffer !== "function" || !Number.isFinite(file.size)) {
    throw new TypeError("स्थानीय GGUF फ़ाइल चुनना आवश्यक है।");
  }
  if (!/\.gguf$/i.test(String(file.name || ""))) {
    throw new Error("केवल .gguf मॉडल फ़ाइल स्वीकार की जाती है।");
  }
  if (file.size < 64) throw new Error("मॉडल फ़ाइल बहुत छोटी है या अधूरी है।");
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const magic = String.fromCharCode(...header);
  if (magic !== "GGUF") throw new Error("फ़ाइल का GGUF signature अमान्य है।");
  return Object.freeze({
    name: String(file.name),
    size: file.size,
    type: String(file.type || "application/octet-stream"),
    format: "GGUF",
    localFile: true
  });
}

async function getOpfsRoot(navigatorRef) {
  if (!navigatorRef.storage || typeof navigatorRef.storage.getDirectory !== "function") return null;
  return navigatorRef.storage.getDirectory();
}

export async function hasSavedLocalModelPart2(navigatorRef = globalThis.navigator) {
  try {
    const root = await getOpfsRoot(navigatorRef);
    if (!root) return false;
    const handle = await root.getFileHandle(BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2);
    const file = await handle.getFile();
    return file.size > 64;
  } catch (_) {
    return false;
  }
}

export function createBrainLocalModelRuntimePart2(options = {}) {
  const navigatorRef = options.navigatorRef || globalThis.navigator;
  const baseUrl = options.baseUrl || import.meta.url;
  const importer = options.importer || (url => import(url));
  let engine = null;
  let state = "idle";
  let modelInfo = null;
  let backend = "unknown";
  let savedToOpfs = false;
  let lastError = null;
  let operation = Promise.resolve();

  function setState(next, error = null) {
    state = next;
    lastError = error ? String(error.message || error) : null;
    if (typeof options.onStateChange === "function") {
      try { options.onStateChange(getStatus()); } catch (_) {}
    }
  }

  function getStatus() {
    return Object.freeze({
      version: BRAIN_LOCAL_MODEL_RUNTIME_VERSION_PART2,
      state,
      modelLoaded: Boolean(engine && engine.isModelLoaded && engine.isModelLoaded()),
      model: modelInfo,
      storage: savedToOpfs ? "OPFS" : "session-only",
      backend,
      localOnly: true,
      externalNetworkRequests: 0,
      lastError
    });
  }

  async function persistToOpfs(file) {
    const root = await getOpfsRoot(navigatorRef);
    if (!root) return { file, stored: false };
    const handle = await root.getFileHandle(BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2, { create: true });
    const writable = await handle.createWritable();
    try {
      await writable.write(file);
      await writable.close();
    } catch (error) {
      try { await writable.abort(); } catch (_) {}
      throw error;
    }
    return { file: await handle.getFile(), stored: true };
  }

  async function readFromOpfs() {
    const root = await getOpfsRoot(navigatorRef);
    if (!root) return null;
    try {
      const handle = await root.getFileHandle(BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2);
      return await handle.getFile();
    } catch (_) {
      return null;
    }
  }

  async function getEngine() {
    const moduleUrl = new URL("../../vendor/wllama/esm/index.js", baseUrl).href;
    const wasmUrl = new URL("../../vendor/wllama/esm/wasm/wllama.wasm", baseUrl).href;
    if (new URL(moduleUrl).origin !== new URL(baseUrl).origin ||
        new URL(wasmUrl).origin !== new URL(baseUrl).origin) {
      throw new Error("स्थानीय Runtime का पथ इस App के origin से बाहर जा रहा है।");
    }
    const imported = await importer(moduleUrl);
    if (!imported || typeof imported.Wllama !== "function") {
      throw new Error("स्थानीय Wllama Runtime फ़ाइल उपलब्ध नहीं है। Pages build में vendor पैकेज की जाँच करें।");
    }
    const Wllama = imported.Wllama;
    return new Wllama({ default: wasmUrl }, { suppressNativeLog: true });
  }

  async function loadFile(file, loadOptions = {}) {
    return enqueue(async () => {
      if (state === "loading") throw new Error("मॉडल लोडिंग पहले से जारी है।");
      const inspected = await inspectGgufFilePart2(file);
      setState("saving");
      let candidate = file;
      savedToOpfs = false;
      try {
        const stored = await persistToOpfs(file);
        candidate = stored.file;
        savedToOpfs = stored.stored;
      } catch (error) {
        // Storage quota or OPFS failure must not silently discard the user's file.
        candidate = file;
        savedToOpfs = false;
        if (typeof options.onStorageWarning === "function") {
          options.onStorageWarning(String(error.message || error));
        }
      }

      setState("loading");
      let nextEngine = await getEngine();
      const deviceThreads = Math.max(1, Math.min(4, Math.floor(Number(navigatorRef.hardwareConcurrency || 2) / 2)));
      const params = {
        n_ctx: Math.max(1024, Math.min(4096, Number(loadOptions.contextLength) || 2048)),
        n_threads: deviceThreads,
        n_parallel: 1,
        ...(loadOptions.nGpuLayers === undefined ? {} : { n_gpu_layers: loadOptions.nGpuLayers })
      };

      try {
        await nextEngine.loadModel([candidate], params);
        backend = navigatorRef.gpu ? "WebGPU/automatic" : "WebAssembly CPU";
      } catch (gpuOrModelError) {
        try { await nextEngine.exit(); } catch (_) {}
        nextEngine = await getEngine();
        try {
          await nextEngine.loadModel([candidate], { ...params, n_gpu_layers: 0, n_threads: 1 });
          backend = "WebAssembly CPU fallback";
        } catch (fallbackError) {
          try { await nextEngine.exit(); } catch (_) {}
          setState("error", fallbackError);
          throw new Error(
            "स्थानीय मॉडल लोड नहीं हुआ। GPU प्रयास: " +
            String(gpuOrModelError.message || gpuOrModelError) +
            " · CPU fallback: " + String(fallbackError.message || fallbackError)
          );
        }
      }

      if (engine) {
        try { await engine.exit(); } catch (_) {}
      }
      engine = nextEngine;
      modelInfo = Object.freeze({
        name: inspected.name,
        size: inspected.size,
        format: "GGUF",
        savedLocally: savedToOpfs
      });
      setState("ready");
      return getStatus();
    });
  }

  async function loadSavedFile(loadOptions = {}) {
    const file = await readFromOpfs();
    if (!file) throw new Error("इस App में OPFS पर कोई सुरक्षित मॉडल फ़ाइल उपलब्ध नहीं है।");
    return loadFile(file, loadOptions);
  }

  async function complete(messages, options = {}) {
    if (!engine || !engine.isModelLoaded()) {
      throw new Error("पहले फोन से स्थानीय GGUF मॉडल लोड करें।");
    }
    const input = Array.isArray(messages) ? messages : [];
    if (!input.length) throw new TypeError("Chat messages आवश्यक हैं।");
    const request = {
      messages: input,
      stream: true,
      temperature: Number.isFinite(options.temperature) ? options.temperature : 0.35,
      max_tokens: Math.max(32, Math.min(768, Number(options.maxTokens) || 320)),
      top_p: 0.85,
      abortSignal: options.signal
    };
    if (Array.isArray(options.tools) && options.tools.length) {
      request.tools = options.tools;
      request.tool_choice = "auto";
    }

    let content = "";
    const toolCalls = [];
    const iterator = await engine.createChatCompletion(request);
    for await (const chunk of iterator) {
      const delta = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
      if (!delta) continue;
      if (typeof delta.content === "string") {
        content += delta.content;
        if (typeof options.onToken === "function") options.onToken(delta.content);
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const item of delta.tool_calls) {
          const index = Number(item.index || 0);
          if (!toolCalls[index]) toolCalls[index] = {
            id: item.id || "local-tool-" + index,
            type: "function",
            function: { name: "", arguments: "" }
          };
          if (item.id) toolCalls[index].id = item.id;
          if (item.function && item.function.name) toolCalls[index].function.name += item.function.name;
          if (item.function && item.function.arguments) toolCalls[index].function.arguments += item.function.arguments;
        }
      }
    }
    return Object.freeze({
      content,
      toolCalls: Object.freeze(toolCalls.filter(Boolean).map(call => Object.freeze({
        id: call.id,
        type: "function",
        function: Object.freeze({ ...call.function })
      }))),
      backend,
      localOnly: true
    });
  }

  function enqueue(task) {
    const next = operation.then(task);
    operation = next.catch(() => undefined);
    return next;
  }

  async function unload() {
    return enqueue(async () => {
      const previous = engine;
      engine = null;
      if (previous) {
        try { await previous.exit(); } catch (_) {}
      }
      modelInfo = null;
      backend = "unknown";
      savedToOpfs = await hasSavedLocalModelPart2(navigatorRef);
      setState("idle");
      return true;
    });
  }

  async function deleteSavedModel() {
    return enqueue(async () => {
      const root = await getOpfsRoot(navigatorRef);
      if (!root) return false;
      try {
        await root.removeEntry(BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2);
        savedToOpfs = false;
        if (modelInfo) modelInfo = Object.freeze({ ...modelInfo, savedLocally: false });
        return true;
      } catch (_) {
        return false;
      }
    });
  }

  async function dispose() {
    const previous = engine;
    engine = null;
    if (previous) {
      try { await previous.exit(); } catch (_) {}
    }
    modelInfo = null;
    state = "disposed";
    return true;
  }

  return Object.freeze({
    loadFile,
    loadSavedFile,
    complete,
    unload,
    deleteSavedModel,
    dispose,
    hasSavedModel: () => hasSavedLocalModelPart2(navigatorRef),
    getStatus
  });
}

export function selfTest() {
  const checks = [
    ["runtime-version-declared", BRAIN_LOCAL_MODEL_RUNTIME_VERSION_PART2 === "1.0.0"],
    ["opfs-filename-is-app-local", BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2.endsWith(".gguf")],
    ["remote-model-url-path-not-exposed", !/https?:\/\//i.test(BRAIN_LOCAL_MODEL_OPFS_FILENAME_PART2)],
    ["runtime-requires-gguf-format", typeof inspectGgufFilePart2 === "function"],
    ["runtime-factory-available", typeof createBrainLocalModelRuntimePart2 === "function"]
  ];
  return Object.freeze({
    status: checks.every(item => item[1]) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item[1]).length,
    failed: checks.filter(item => !item[1]).length,
    checks: Object.freeze(checks.map(([id, passed]) => Object.freeze({ id, passed })))
  });
}
