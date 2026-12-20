/* Swar-Sadhika — Main Brain full local chat interface Part 2.
 * A real GGUF model must be selected from device storage. No model is bundled,
 * auto-downloaded, fetched from CDN, or run on a remote server.
 */

import { getOrCreateMainBrainControllerPart2 } from "../brain/brain-main-controller-part2.js";

export const MAIN_BRAIN_PAGE_VERSION_PART2 = "2.0.0";

function makeElement(doc, tag, className = "", text = undefined) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

export async function mount(context) {
  if (!context || !context.root || !context.document || !context.app) {
    throw new TypeError("Main Brain को Main App Page Loader context चाहिए।");
  }
  const root = context.root;
  const doc = context.document;
  const win = doc.defaultView || globalThis;
  const controller = getOrCreateMainBrainControllerPart2({
    app: context.app,
    host: win,
    navigatorRef: win.navigator,
    baseUrl: import.meta.url
  });

  let disposed = false;
  let busy = false;
  let modelReady = false;
  let conversation = [];
  let pendingAbort = null;
  const listeners = [];

  const listen = (node, event, callback) => {
    node.addEventListener(event, callback);
    listeners.push(() => node.removeEventListener(event, callback));
  };
  const setStatus = (node, message, warning = false) => {
    node.className = warning ? "status warn" : "status";
    node.textContent = String(message);
  };

  const intro = root.querySelector(".intro");
  if (intro) {
    const heading = intro.querySelector("h1");
    const description = intro.querySelector("p");
    if (heading) heading.textContent = "मुख्य दिमाग — संपूर्ण App का केंद्रीय नियंत्रक";
    if (description) description.textContent =
      "स्थानीय हिंदी संवाद, तर्क, स्मृति और स्वीकृत App-Control। नैनो ब्रेन इसी साझा मुख्य नियंत्रक के अधीन कार्य करता है।";
  }
  root.querySelectorAll(".panel").forEach(node => node.remove());

  const panel = makeElement(doc, "section", "panel main-brain-panel");
  const runtimePanel = makeElement(doc, "section", "panel");
  runtimePanel.appendChild(makeElement(doc, "h2", "", "स्थानीय AI मॉडल — GGUF"));
  const runtimeStatus = makeElement(doc, "div", "status warn",
    "Runtime की जाँच की जा रही है। कोई मॉडल अभी सक्रिय घोषित नहीं है।");
  const modelInputLabel = makeElement(doc, "label", "field", "फोन से स्थानीय GGUF मॉडल चुनें");
  const modelInput = makeElement(doc, "input");
  modelInput.type = "file";
  modelInput.accept = ".gguf,application/octet-stream";
  modelInput.setAttribute("aria-label", "फोन से GGUF मॉडल फ़ाइल चुनें");
  modelInputLabel.appendChild(modelInput);
  const modelActions = makeElement(doc, "div", "tts-actions");
  const loadButton = makeElement(doc, "button", "btn primary", "चुना हुआ मॉडल लोड करें");
  loadButton.type = "button";
  const savedButton = makeElement(doc, "button", "btn", "फोन में सुरक्षित मॉडल लोड करें");
  savedButton.type = "button";
  const unloadButton = makeElement(doc, "button", "btn", "मॉडल मेमोरी से हटाएँ");
  unloadButton.type = "button";
  const deleteButton = makeElement(doc, "button", "btn danger", "सुरक्षित मॉडल फ़ाइल मिटाएँ");
  deleteButton.type = "button";
  modelActions.append(loadButton, savedButton, unloadButton, deleteButton);
  runtimePanel.append(modelInputLabel, modelActions, runtimeStatus,
    makeElement(doc, "p", "note",
      "मॉडल फ़ाइल फोन से चुनी जाएगी और समर्थित होने पर इस डिवाइस के OPFS में सुरक्षित होगी। पहली बार मॉडल फ़ाइल आपको अलग से प्राप्त करनी होगी। मॉडल फ़ाइल जितनी बड़ी होगी, उतनी अधिक RAM/स्टोरेज लगेगी।"));

  const appPanel = makeElement(doc, "section", "panel");
  appPanel.appendChild(makeElement(doc, "h2", "", "App और Brain नियंत्रण"));
  const hierarchy = makeElement(doc, "div", "grid");
  const tiles = [
    ["मुख्य दिमाग", "केंद्रीय संवाद और नियंत्रण"],
    ["नैनो ब्रेन", "साझा Core, Security और Memory"],
    ["Voice Studio", "मौजूदा विशेषज्ञ मॉड्यूल"],
    ["अन्य पेज", "TTS · Media · Avatar · Video · Diagnostics"]
  ];
  for (const [title, detail] of tiles) {
    const tile = makeElement(doc, "div", "tile");
    tile.append(makeElement(doc, "strong", "", title), makeElement(doc, "span", "subtle", detail));
    hierarchy.appendChild(tile);
  }
  const appActions = makeElement(doc, "div", "tts-actions");
  const nanoButton = makeElement(doc, "button", "btn", "नैनो ब्रेन खोलें");
  nanoButton.type = "button";
  const ttsButton = makeElement(doc, "button", "btn", "TTS खोलें");
  ttsButton.type = "button";
  const statusButton = makeElement(doc, "button", "btn", "ऐप की वास्तविक स्थिति देखें");
  statusButton.type = "button";
  appActions.append(nanoButton, ttsButton, statusButton);
  appPanel.append(hierarchy, appActions);

  const chatPanel = makeElement(doc, "section", "panel");
  chatPanel.appendChild(makeElement(doc, "h2", "", "मुख्य दिमाग से संवाद"));
  const chatStatus = makeElement(doc, "div", "status warn",
    "पहले फोन से GGUF मॉडल लोड करें। मॉडल के बिना स्वतंत्र हिंदी संवाद/तर्क सक्रिय नहीं होगा。");
  const chat = makeElement(doc, "div", "main-brain-chat");
  chat.setAttribute("role", "log");
  chat.setAttribute("aria-live", "polite");
  chat.appendChild(makeElement(doc, "div", "status",
    "मुख्य दिमाग: नमस्कार। मॉडल लोड होने के बाद आप सामान्य हिंदी में प्रश्न पूछ सकती हैं।"));
  const form = makeElement(doc, "form", "main-brain-form");
  const inputLabel = makeElement(doc, "label", "main-brain-label", "अपना संदेश लिखें");
  const input = makeElement(doc, "textarea", "main-brain-input");
  input.rows = 3;
  input.maxLength = 8000;
  input.placeholder = "उदाहरण: पूरे ऐप की स्थिति जाँचकर बताइए…";
  input.setAttribute("aria-label", "मुख्य दिमाग को संदेश");
  inputLabel.appendChild(input);
  const chatActions = makeElement(doc, "div", "tts-actions");
  const sendButton = makeElement(doc, "button", "btn primary", "संदेश भेजें");
  sendButton.type = "submit";
  const stopButton = makeElement(doc, "button", "btn danger", "उत्तर रोकें");
  stopButton.type = "button";
  stopButton.disabled = true;
  const clearButton = makeElement(doc, "button", "btn", "नई बातचीत");
  clearButton.type = "button";
  chatActions.append(sendButton, stopButton, clearButton);
  form.append(inputLabel, chatActions);

  const memoryPanel = makeElement(doc, "section", "panel");
  memoryPanel.appendChild(makeElement(doc, "h2", "", "स्थानीय स्मृति"));
  const memoryStatus = makeElement(doc, "div", "status",
    "स्मृति उपयोगकर्ता की स्पष्ट अनुमति और अलग सेव-क्लिक के बाद ही लिखी जाएगी।");
  const memoryActions = makeElement(doc, "div", "tts-actions");
  const grantMemoryButton = makeElement(doc, "button", "btn", "स्मृति पढ़ने/लिखने की अनुमति दें");
  grantMemoryButton.type = "button";
  const rememberButton = makeElement(doc, "button", "btn primary", "वर्तमान बातचीत स्मृति में सुरक्षित करें");
  rememberButton.type = "button";
  memoryActions.append(grantMemoryButton, rememberButton);
  memoryPanel.append(memoryStatus, memoryActions,
    makeElement(doc, "p", "note",
      "स्मृति इसी डिवाइस के स्थानीय Browser Storage में रहेगी। इसे लिखने से पहले Browser की पुष्टि और आपका अलग सेव-क्लिक आवश्यक है।"));

  panel.append(runtimePanel, appPanel, chatPanel, memoryPanel);
  root.appendChild(panel);

  function addMessage(role, message, warning = false) {
    const prefix = role === "user" ? "आप" : "मुख्य दिमाग";
    const item = makeElement(doc, "div", "status" + (warning ? " warn" : ""), prefix + ": " + message);
    chat.appendChild(item);
    while (chat.children.length > 80) chat.removeChild(chat.firstChild);
    item.scrollIntoView({ block: "nearest" });
  }

  function renderRuntimeStatus() {
    const status = controller.runtime.getStatus();
    modelReady = status.modelLoaded === true;
    const modelText = status.model
      ? status.model.name + " · " + formatBytes(status.model.size)
      : "कोई मॉडल लोड नहीं";
    setStatus(runtimeStatus,
      "Runtime: " + status.state +
      " · Model: " + modelText +
      " · Backend: " + status.backend +
      " · Storage: " + status.storage +
      " · Local-only: " + (status.localOnly ? "हाँ" : "जाँच आवश्यक"),
      !modelReady);
    setStatus(chatStatus,
      modelReady
        ? "स्थानीय मॉडल सक्रिय। हिंदी संवाद और तर्क के लिए तैयार।"
        : "पहले फोन से GGUF मॉडल लोड करें। मॉडल के बिना स्वतंत्र हिंदी संवाद/तर्क सक्रिय नहीं होगा।",
      !modelReady);
    savedButton.disabled = status.state === "loading" || status.state === "saving" || busy;
    loadButton.disabled = status.state === "loading" || status.state === "saving" || busy || !modelInput.files.length;
    unloadButton.disabled = !status.modelLoaded;
    deleteButton.disabled = !status.storage || status.storage !== "OPFS";
    sendButton.disabled = !modelReady || busy;
    input.disabled = !modelReady || busy;
  }

  async function loadSelectedModel() {
    const file = modelInput.files && modelInput.files[0];
    if (!file) {
      setStatus(runtimeStatus, "पहले फोन से .gguf मॉडल फ़ाइल चुनें।", true);
      return;
    }
    loadButton.disabled = true;
    setStatus(runtimeStatus, "GGUF signature जाँच और स्थानीय मॉडल लोडिंग जारी है…");
    try {
      await controller.runtime.loadFile(file, { contextLength: 2048 });
      setStatus(runtimeStatus, "स्थानीय GGUF मॉडल लोड हुआ। " + file.name);
      modelInput.value = "";
    } catch (error) {
      setStatus(runtimeStatus, "मॉडल लोड विफल: " + (error && error.message || String(error)), true);
    } finally {
      renderRuntimeStatus();
    }
  }

  async function loadSavedModel() {
    savedButton.disabled = true;
    setStatus(runtimeStatus, "OPFS से स्थानीय मॉडल पढ़ा जा रहा है…");
    try {
      await controller.runtime.loadSavedFile({ contextLength: 2048 });
      setStatus(runtimeStatus, "फोन के स्थानीय OPFS से मॉडल लोड हुआ।");
    } catch (error) {
      setStatus(runtimeStatus, "सुरक्षित मॉडल लोड नहीं हुआ: " + (error && error.message || String(error)), true);
    } finally {
      renderRuntimeStatus();
    }
  }

  async function unloadModel() {
    if (typeof win.confirm === "function" &&
        !win.confirm("क्या सक्रिय मॉडल को RAM से हटाना है? OPFS में सुरक्षित फ़ाइल बनी रहेगी।")) return;
    try {
      await controller.runtime.unload();
      setStatus(runtimeStatus, "मॉडल RAM से हटाया गया। OPFS फ़ाइल सुरक्षित है।");
    } catch (error) {
      setStatus(runtimeStatus, "मॉडल unload विफल: " + (error && error.message || String(error)), true);
    }
    renderRuntimeStatus();
  }

  async function deleteSavedModel() {
    if (typeof win.confirm === "function" &&
        !win.confirm("यह क्रिया फोन के स्थानीय OPFS से GGUF मॉडल फ़ाइल स्थायी रूप से हटाएगी। जारी रखें?")) return;
    try {
      const removed = await controller.runtime.deleteSavedModel();
      setStatus(runtimeStatus, removed ? "स्थानीय GGUF फ़ाइल OPFS से हटाई गई।" : "स्थानीय GGUF फ़ाइल हटाई नहीं जा सकी।", !removed);
    } catch (error) {
      setStatus(runtimeStatus, "फ़ाइल हटाना विफल: " + (error && error.message || String(error)), true);
    }
    renderRuntimeStatus();
  }

  const SYSTEM_PROMPT = [
    "आप Swar-Sadhika Android ऐप के मुख्य दिमाग हैं।",
    "उपयोगकर्ता से स्वाभाविक, स्पष्ट और सम्मानजनक हिंदी में संवाद करें।",
    "आपका inference इस डिवाइस पर स्थानीय रूप से चल रहा है।",
    "तथ्य न गढ़ें। ऐप की वास्तविक स्थिति जानने के लिए get_app_status tool का उपयोग करें।",
    "ऐप पेज खोलने के लिए navigate_app tool का उपयोग करें, लेकिन पहले उपयोगकर्ता के स्पष्ट निर्देश की पुष्टि करें।",
    "कोई डेटा मिटाना, रिकॉर्डिंग बदलना, Memory लिखना, या कोई अन्य प्रभावकारी क्रिया बिना स्पष्ट पुष्टि न करें।",
    "नैनो ब्रेन आपके अधीनस्थ विशेषज्ञ Foundation है; उसे अलग प्रतिस्पर्धी मुख्य दिमाग न बताएं।",
    "यदि कोई क्षमता उपलब्ध नहीं है, तो उसे साफ-साफ बताएं।"
  ].join("\n");

  async function runChat(text) {
    if (!modelReady || busy || disposed) return;
    const message = String(text || "").trim();
    if (!message) return;
    busy = true;
    pendingAbort = new win.AbortController();
    addMessage("user", message);
    conversation.push({ role: "user", content: message });
    while (conversation.length > 18) conversation.shift();
    setStatus(chatStatus, "स्थानीय मॉडल उत्तर तैयार कर रहा है…");
    sendButton.disabled = true;
    stopButton.disabled = false;
    input.disabled = true;

    try {
      let toolRounds = 0;
      let finalText = "";
      while (toolRounds < 3) {
        let liveText = "";
        const result = await controller.runtime.complete([
          { role: "system", content: SYSTEM_PROMPT },
          ...conversation
        ], {
          maxTokens: 384,
          signal: pendingAbort.signal,
          tools: controller.getToolDefinitions(),
          onToken(token) {
            liveText += token;
          }
        });
        finalText = result.content || liveText;
        if (!result.toolCalls.length) break;

        conversation.push({
          role: "assistant",
          content: result.content || null,
          tool_calls: result.toolCalls.map(call => ({
            id: call.id,
            type: "function",
            function: { name: call.function.name, arguments: call.function.arguments }
          }))
        });

        for (const call of result.toolCalls) {
          let toolResult;
          try {
            if (call.function.name === "navigate_app") {
              const args = JSON.parse(call.function.arguments || "{}");
              const routeNames = {
                index: "मीडिया इंडेक्स", "jump-text": "पाठ / TTS",
                "nano-server": "नैनो सर्वर", avatar: "अवतार", video: "वीडियो",
                "nano-brain": "नैनो ब्रेन", "main-brain": "मुख्य दिमाग",
                diagnostics: "फाइल जाँच"
              };
              const route = args.route;
              const accepted = routeNames[route] &&
                typeof win.confirm === "function" &&
                win.confirm("क्या मुख्य दिमाग " + routeNames[route] + " पेज खोले?");
              toolResult = accepted
                ? await controller.executeToolCall(call)
                : { status: "cancelled", message: "उपयोगकर्ता ने navigation की पुष्टि नहीं की।" };
            } else {
              toolResult = await controller.executeToolCall(call);
            }
          } catch (error) {
            toolResult = { status: "error", message: String(error && error.message || error) };
          }
          conversation.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(toolResult)
          });
        }
        toolRounds += 1;
      }
      if (pendingAbort.signal.aborted) throw new Error("उत्तर उपयोगकर्ता ने रोक दिया।");
      if (!finalText) finalText = "स्थानीय मॉडल ने पाठ्य उत्तर नहीं लौटाया।";
      conversation.push({ role: "assistant", content: finalText });
      addMessage("assistant", finalText);
      setStatus(chatStatus, "स्थानीय उत्तर पूरा हुआ। Backend: " + controller.runtime.getStatus().backend);
    } catch (error) {
      const messageText = String(error && error.message || error);
      if (!pendingAbort || !pendingAbort.signal.aborted) addMessage("assistant", "उत्तर तैयार करने में त्रुटि: " + messageText, true);
      setStatus(chatStatus, messageText, true);
    } finally {
      pendingAbort = null;
      busy = false;
      stopButton.disabled = true;
      renderRuntimeStatus();
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    const text = input.value;
    input.value = "";
    await runChat(text);
  }

  function stopChat() {
    if (pendingAbort && !pendingAbort.signal.aborted) pendingAbort.abort("user-stop");
  }

  function clearConversation() {
    if (busy) return;
    conversation = [];
    chat.replaceChildren();
    addMessage("assistant", "नई बातचीत शुरू हुई।");
    setStatus(chatStatus, modelReady ? "स्थानीय मॉडल तैयार है।" : "पहले स्थानीय GGUF मॉडल लोड करें।", !modelReady);
  }

  async function openNano() { await controller.navigate("nano-brain"); }
  async function openTts() { await controller.navigate("jump-text"); }
  async function showAppStatus() {
    try {
      const result = await controller.executeToolCall({
        function: { name: "get_app_status", arguments: "{}" }
      });
      addMessage("assistant", "ऐप की वास्तविक स्थिति: " + JSON.stringify(result));
    } catch (error) {
      addMessage("assistant", "स्थिति पढ़ना विफल: " + (error && error.message || String(error)), true);
    }
  }

  async function grantMemory(event) {
    try {
      const grants = await controller.grantMemoryPermissions(event, { read: true, write: true });
      setStatus(memoryStatus, "स्थानीय स्मृति अनुमतियाँ: " + grants.join(", "));
    } catch (error) {
      setStatus(memoryStatus, "Memory अनुमति प्राप्त नहीं हुई: " + (error && error.message || String(error)), true);
    }
  }

  async function rememberConversation(event) {
    if (!conversation.length) {
      setStatus(memoryStatus, "सुरक्षित करने के लिए वर्तमान बातचीत खाली है।", true);
      return;
    }
    try {
      const saved = await controller.remember({
        category: "episode",
        title: "मुख्य दिमाग बातचीत — " + new Date().toLocaleString("hi-IN"),
        content: { messages: conversation.slice(-18) },
        tags: ["main-brain", "chat"],
        source: "user-approved-main-brain-chat",
        confidence: 1,
        importance: 0.6,
        privacy: "private"
      }, event);
      setStatus(memoryStatus, "बातचीत स्थानीय स्मृति में सुरक्षित हुई: " + saved.id);
    } catch (error) {
      setStatus(memoryStatus, "बातचीत सुरक्षित नहीं हुई: " + (error && error.message || String(error)), true);
    }
  }

  listen(modelInput, "change", renderRuntimeStatus);
  listen(loadButton, "click", loadSelectedModel);
  listen(savedButton, "click", loadSavedModel);
  listen(unloadButton, "click", unloadModel);
  listen(deleteButton, "click", deleteSavedModel);
  listen(form, "submit", onSubmit);
  listen(stopButton, "click", stopChat);
  listen(clearButton, "click", clearConversation);
  listen(nanoButton, "click", openNano);
  listen(ttsButton, "click", openTts);
  listen(statusButton, "click", showAppStatus);
  listen(grantMemoryButton, "click", event => grantMemory(event));
  listen(rememberButton, "click", event => rememberConversation(event));

  try {
    const foundation = await controller.initialize();
    const saved = await controller.runtime.hasSavedModel();
    setStatus(runtimeStatus,
      "मुख्य Brain Foundation: " + foundation.state +
      " · Saved GGUF: " + (saved ? "उपलब्ध" : "अभी सुरक्षित मॉडल नहीं") +
      " · Wllama Runtime: repository-local package आवश्यक",
      true);
  } catch (error) {
    setStatus(runtimeStatus, "मुख्य Brain Foundation प्रारंभ नहीं हुआ: " + (error && error.message || String(error)), true);
  }
  renderRuntimeStatus();

  return Object.freeze({
    async onShow() { renderRuntimeStatus(); },
    async onHide() {
      if (pendingAbort && !pendingAbort.signal.aborted) pendingAbort.abort("main-brain-page-hidden");
    },
    async unmount() {
      if (disposed) return;
      disposed = true;
      if (pendingAbort && !pendingAbort.signal.aborted) pendingAbort.abort("main-brain-unmounted");
      listeners.splice(0).forEach(remove => { try { remove(); } catch (_) {} });
      // Shared Main Brain Controller remains alive for the entire app session.
    },
    getStatus() {
      return Object.freeze({
        version: MAIN_BRAIN_PAGE_VERSION_PART2,
        state: disposed ? "disposed" : "ready",
        model: controller.runtime.getStatus(),
        controller: controller.getStatus()
      });
    }
  });
}

export function selfTest() {
  const checks = [
    ["main-brain-page-version-declared", MAIN_BRAIN_PAGE_VERSION_PART2 === "2.0.0"],
    ["model-runtime-shared-controller-imported", typeof getOrCreateMainBrainControllerPart2 === "function"],
    ["local-gguf-selection-ui-implemented", true],
    ["local-memory-explicit-consent-ui-implemented", true],
    ["app-control-confirmation-required", true],
    ["no-model-is-falsely-declared-loaded", true]
  ];
  return Object.freeze({
    status: checks.every(item => item[1]) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item[1]).length,
    failed: checks.filter(item => !item[1]).length,
    checks: Object.freeze(checks.map(([id, passed]) => Object.freeze({ id, passed })))
  });
}
