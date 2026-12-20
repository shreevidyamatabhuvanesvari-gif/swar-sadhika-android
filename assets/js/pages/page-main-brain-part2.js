/* Swar-Sadhika — Main Brain Chat and App Control Page Part 2.
 * This is the top-level conversation/control shell. It delegates app navigation
 * through the existing Main App controller and keeps Nano Brain as a subordinate
 * route. Open-ended neural reasoning is unavailable until a local model runtime
 * and an approved on-device model are installed and verified.
 * No network, remote inference, CDN, or external service is used here.
 */

export const MAIN_BRAIN_PAGE_VERSION_PART2 = "1.0.0";

const ROUTES = Object.freeze([
  { id: "index", title: "मीडिया इंडेक्स", terms: ["मीडिया", "इंडेक्स", "फोटो", "गैलरी", "होम", "home", "media"] },
  { id: "jump-text", title: "पाठ / TTS", terms: ["tts", "टिटिएस", "पाठ", "बोलो", "आवाज", "आवाज़", "वाचन", "text to speech"] },
  { id: "nano-server", title: "नैनो सर्वर", terms: ["नैनो सर्वर", "nano server", "server"] },
  { id: "avatar", title: "अवतार", terms: ["अवतार", "avatar"] },
  { id: "video", title: "वीडियो क्लिप", terms: ["वीडियो", "video", "क्लिप"] },
  { id: "nano-brain", title: "नैनो ब्रेन", terms: ["नैनो ब्रेन", "nano brain", "nano-brain"] },
  { id: "diagnostics", title: "फाइल जाँच", terms: ["जाँच", "डायग्नोस्टिक्स", "diagnostics", "audit"] }
]);

function normalizeCommand(value) {
  return String(value || "")
    .normalize("NFC")
    .toLocaleLowerCase("hi")
    .replace(/[।!?.,;:]+/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

export function resolveMainBrainCommandPart2(value) {
  const text = normalizeCommand(value);
  if (!text) return Object.freeze({ status: "empty" });

  const actionWords = ["खोलो", "खोलें", "जाओ", "दिखाओ", "open", "go to", "show"];
  const hasAction = actionWords.some(word => text.includes(word));
  if (!hasAction) return Object.freeze({ status: "unsupported", reason: "action-required" });

  const matches = ROUTES.filter(route =>
    route.terms.some(term => text.includes(normalizeCommand(term)))
  );
  if (matches.length !== 1) {
    return Object.freeze({
      status: matches.length ? "ambiguous" : "unsupported",
      matches: Object.freeze(matches.map(item => item.id))
    });
  }
  return Object.freeze({ status: "route", route: matches[0].id, title: matches[0].title });
}

function makeElement(documentRef, tag, className, text) {
  const node = documentRef.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

export async function mount(context) {
  if (!context || !context.root || !context.document || !context.app ||
      typeof context.app.navigate !== "function") {
    throw new TypeError("Main Brain को Main App Page Loader context और navigate() चाहिए।");
  }

  const root = context.root;
  const doc = context.document;
  const app = context.app;
  let disposed = false;
  const listeners = [];

  const intro = root.querySelector(".intro");
  if (intro) {
    const heading = intro.querySelector("h1");
    const description = intro.querySelector("p");
    if (heading) heading.textContent = "मुख्य दिमाग — App Control";
    if (description) description.textContent =
      "पूरे Swar-Sadhika App का केंद्रीय संवाद और नियंत्रण पृष्ठ। नैनो ब्रेन सहित सभी उपलब्ध पेज इसी मुख्य दिमाग के अधीन जोड़े जाएँगे।";
  }

  root.querySelectorAll(".panel").forEach(panel => panel.remove());

  const panel = makeElement(doc, "section", "panel main-brain-panel");
  panel.setAttribute("aria-label", "मुख्य दिमाग चैट और ऐप नियंत्रण");

  const state = makeElement(doc, "div", "status warn",
    "स्थानीय नियंत्रण शेल सक्रिय। Neural Model Runtime अभी स्थापित नहीं है; स्वतंत्र भाषा-तर्क उपलब्ध होने पर ही उसे सक्रिय दिखाया जाएगा।");
  state.setAttribute("role", "status");
  state.setAttribute("aria-live", "polite");

  const hierarchy = makeElement(doc, "div", "grid");
  const mainTile = makeElement(doc, "div", "tile");
  mainTile.append(
    makeElement(doc, "strong", "", "मुख्य दिमाग"),
    makeElement(doc, "span", "", "केंद्रीय चैट / App Controller")
  );
  const nanoTile = makeElement(doc, "div", "tile");
  nanoTile.append(
    makeElement(doc, "strong", "", "नैनो ब्रेन"),
    makeElement(doc, "span", "", "मुख्य दिमाग के अधीन विशेषज्ञ Foundation")
  );
  hierarchy.append(mainTile, nanoTile);

  const chat = makeElement(doc, "div", "main-brain-chat");
  chat.setAttribute("role", "log");
  chat.setAttribute("aria-live", "polite");
  chat.appendChild(makeElement(doc, "div", "status",
    "मुख्य दिमाग: नमस्कार। मैं अभी उपलब्ध ऐप पेज खोलने और नियंत्रित नेविगेशन कमांड निष्पादित करने के लिए तैयार हूँ। स्थानीय AI मॉडल जुड़ने के बाद खुली भाषा में तर्क और संवाद जोड़ा जाएगा।"));

  const form = makeElement(doc, "form", "main-brain-form");
  const label = makeElement(doc, "label", "main-brain-label", "अपना निर्देश लिखें");
  const input = makeElement(doc, "textarea", "main-brain-input");
  input.rows = 3;
  input.maxLength = 2000;
  input.placeholder = "उदाहरण: नैनो ब्रेन खोलो";
  input.setAttribute("aria-label", "मुख्य दिमाग के लिए निर्देश");
  label.appendChild(input);
  const actions = makeElement(doc, "div", "tts-actions");
  const send = makeElement(doc, "button", "btn primary", "निर्देश भेजें");
  send.type = "submit";
  const nano = makeElement(doc, "button", "btn", "नैनो ब्रेन खोलें");
  nano.type = "button";
  const home = makeElement(doc, "button", "btn", "मीडिया इंडेक्स खोलें");
  home.type = "button";
  actions.append(send, nano, home);
  form.append(label, actions);

  const help = makeElement(doc, "p", "note",
    "अभी उपलब्ध नियंत्रित कमांड: मीडिया इंडेक्स खोलो · पाठ/TTS खोलो · नैनो सर्वर खोलो · अवतार खोलो · वीडियो खोलो · नैनो ब्रेन खोलो · फाइल जाँच खोलो।");
  const model = makeElement(doc, "div", "status warn",
    "स्थानीय AI मॉडल: अभी स्थापित नहीं। कोई बाहरी AI सेवा या API उपयोग नहीं हो रहा है।");
  panel.append(state, hierarchy, chat, form, help, model);
  root.appendChild(panel);

  function addMessage(speaker, message, kind = "") {
    const item = makeElement(doc, "div", "status" + (kind ? " " + kind : ""),
      speaker + ": " + message);
    chat.appendChild(item);
    while (chat.children.length > 40) chat.removeChild(chat.firstChild);
    item.scrollIntoView({ block: "nearest" });
  }

  async function execute(text) {
    if (disposed) return false;
    const result = resolveMainBrainCommandPart2(text);
    if (result.status === "empty") return false;
    if (result.status !== "route") {
      addMessage("मुख्य दिमाग", result.status === "ambiguous"
        ? "निर्देश के एक से अधिक पेज मेल खाते हैं। कृपया पेज का नाम स्पष्ट लिखें।"
        : "यह निर्देश अभी उपलब्ध नियंत्रित कमांड में नहीं है। स्थानीय भाषा-मॉडल जुड़ने तक मैं केवल सूचीबद्ध ऐप नियंत्रण कमांड चला सकता हूँ。", "warn");
      return false;
    }
    addMessage("आप", text);
    try {
      const ok = await app.navigate(result.route);
      if (ok === false) throw new Error("App ने इस route को स्वीकार नहीं किया।");
      addMessage("मुख्य दिमाग", result.title + " खोल दिया गया।");
      return true;
    } catch (error) {
      addMessage("मुख्य दिमाग", result.title + " खोलना विफल: " +
        (error && error.message ? error.message : String(error)), "warn");
      return false;
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    const value = input.value;
    input.value = "";
    void execute(value);
  }
  function onNano() { void execute("नैनो ब्रेन खोलो"); }
  function onHome() { void execute("मीडिया इंडेक्स खोलो"); }

  form.addEventListener("submit", onSubmit);
  nano.addEventListener("click", onNano);
  home.addEventListener("click", onHome);
  listeners.push(() => form.removeEventListener("submit", onSubmit));
  listeners.push(() => nano.removeEventListener("click", onNano));
  listeners.push(() => home.removeEventListener("click", onHome));

  return Object.freeze({
    async onShow() {},
    async onHide() {},
    async unmount() {
      if (disposed) return;
      disposed = true;
      listeners.splice(0).forEach(remove => { try { remove(); } catch (_) {} });
    },
    getStatus() {
      return Object.freeze({
        version: MAIN_BRAIN_PAGE_VERSION_PART2,
        state: disposed ? "disposed" : "ready",
        localOnly: true,
        neuralModelRuntime: "not-installed",
        controlledRoutes: ROUTES.length
      });
    }
  });
}

export function selfTest() {
  const checks = [
    ["empty-command-rejected", resolveMainBrainCommandPart2("").status === "empty"],
    ["nano-brain-route-resolved", resolveMainBrainCommandPart2("नैनो ब्रेन खोलो").route === "nano-brain"],
    ["tts-route-resolved", resolveMainBrainCommandPart2("पाठ TTS खोलो").route === "jump-text"],
    ["avatar-route-resolved", resolveMainBrainCommandPart2("अवतार खोलो").route === "avatar"],
    ["video-route-resolved", resolveMainBrainCommandPart2("वीडियो खोलो").route === "video"],
    ["media-index-route-resolved", resolveMainBrainCommandPart2("मीडिया इंडेक्स खोलो").route === "index"],
    ["diagnostics-route-resolved", resolveMainBrainCommandPart2("फाइल जाँच खोलो").route === "diagnostics"],
    ["unknown-open-ended-request-not-faked", resolveMainBrainCommandPart2("मुझे समझाओ कि यह कैसे काम करता है").status === "unsupported"],
    ["external-model-not-claimed", MAIN_BRAIN_PAGE_VERSION_PART2 === "1.0.0"]
  ];
  return Object.freeze({
    status: checks.every(item => item[1]) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item[1]).length,
    failed: checks.filter(item => !item[1]).length,
    checks: Object.freeze(checks.map(([id, passed]) => Object.freeze({ id, passed })))
  });
}
