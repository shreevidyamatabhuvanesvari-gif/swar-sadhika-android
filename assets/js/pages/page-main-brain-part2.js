/* Swar-Sadhika — Main Brain Page Part 2.
 * Model-free deterministic local reasoning, task planning and guarded App control.
 *
 * This file does NOT claim to be a trained neural language model. It provides
 * immediately available rule-based Hindi/English intent handling, arithmetic,
 * app status/navigation, and capability-gated local Memory/Knowledge search.
 * No external AI API, model download, CDN, eval, Function constructor or remote
 * code execution is used.
 */

import { createBrainIntegrationPart2 } from "../brain/brain-integration-foundation-part2.js";
import { createBrainCorePart2 } from "../brain/brain-core-part2.js";
import { createBrainMemoryEnginePart2 } from "../brain/brain-memory-engine-part2.js";
import { createBrainKnowledgeEnginePart2 } from "../brain/brain-knowledge-engine-part2.js";
import { createBrainLearningEnginePart2 } from "../brain/brain-learning-engine-part2.js";
import { BRAIN_REASONING_ENGINE_ID_PART2, createBrainReasoningEnginePart2 } from "../brain/brain-reasoning-engine-part2.js";
import { createBrainTaskPlannerPart2 } from "../brain/brain-task-planner-part2.js";
import { createBrainMediaLearningAdapterPart2 } from "../brain/brain-media-learning-adapter-part2.js";
import { createBrainModelRuntimePart2 } from "../brain/brain-model-runtime-part2.js";
import {
  BRAIN_SPEECH_SINGING_ADAPTER_ID_PART2,
  mount as mountBrainSpeechSingingAdapterPart2
} from "../brain/brain-speech-singing-adapter-part2.js";

export const MAIN_BRAIN_PAGE_VERSION_PART2 = "1.7.1";
const MAIN_BRAIN_TTS_SKILL_ID_PART2 = "tts.page-speak";
const MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2 = BRAIN_SPEECH_SINGING_ADAPTER_ID_PART2 + ".prepare";
export const MAIN_BRAIN_ENGINE_MODE_PART2 = "deterministic-symbolic-local";

const CONTROLLER_KEY = "brain.main-controller.part2";
const MAX_INPUT_CHARS = 8000;
const MAX_TURNS = 60;
const MAX_EXPRESSION_CHARS = 120;
const MAX_ABSOLUTE_RESULT = 1e15;

const ROUTES = Object.freeze([
  Object.freeze({ id: "index", label: "मीडिया इंडेक्स", terms: ["मीडिया इंडेक्स", "इंडेक्स पैनल", "फोटो", "वीडियो संग्रह"] }),
  Object.freeze({ id: "jump-text", label: "पाठ / TTS", terms: ["पाठ", "टीटीएस", "tts", "वाचन", "टेक्स्ट टू स्पीच"] }),
  Object.freeze({ id: "nano-brain", label: "नैनो ब्रेन", terms: ["नैनो ब्रेन", "nano brain"] }),
  Object.freeze({ id: "nano-server", label: "नैनो सर्वर", terms: ["नैनो सर्वर", "nano server"] }),
  Object.freeze({ id: "avatar", label: "अवतार", terms: ["अवतार", "avatar"] }),
  Object.freeze({ id: "video", label: "वीडियो क्लिप", terms: ["वीडियो क्लिप", "video clip"] }),
  Object.freeze({ id: "diagnostics", label: "फाइल जाँच", terms: ["फाइल जाँच", "डायग्नोस्टिक", "diagnostics"] }),
  Object.freeze({ id: "main-brain", label: "मुख्य दिमाग", terms: ["मुख्य दिमाग", "main brain"] })
]);

const NAVIGATION_VERB = /(?:खोल(?:ो|ें)?|जाओ|जाइ(?:ए|ये)|जाएँ|दिखा(?:ओ|इए|एँ)?|ले चलो|open|go\s+to|show|navigate)/iu;
const GREETING_PATTERN = /^(?:नमस्ते|नमस्कार|प्रणाम|हैलो|हेलो|hello|hi|hey|जय\s+श्री\s+राम|हर\s+हर\s+महादेव)[!,. \u0964।]*$/iu;
const HELP_PATTERN = /(?:क्या\s+कर\s+सकते|क्या\s+करोगे|मदद|सहायता|क्षमताएँ|capabilities|what\s+can\s+you\s+do|help)/iu;
const STATUS_PATTERN = /(?:ऐप|app|ब्रेन|दिमाग|सिस्टम|system).{0,28}(?:स्थिति|स्टेटस|जाँच|check|status)|(?:स्थिति|स्टेटस|जाँच).{0,28}(?:ऐप|app|ब्रेन|दिमाग|सिस्टम|system)/iu;
const MEMORY_PATTERN = /(?:मेरी\s+)?(?:स्मृति|याद|याददाश्त|पहले\s+की\s+बात|पिछली\s+बातचीत|memory|remembered)/iu;
const KNOWLEDGE_PATTERN = /(?:ज्ञानकोश|स्थानीय\s+ज्ञान|संग्रह\s+में\s+खोज|ज्ञान\s+में\s+खोज|verified\s+knowledge|knowledge\s+search)/iu;
const DATE_TIME_PATTERN = /(?:अभी\s+समय|वर्तमान\s+समय|कितने\s+बजे|आज\s+की\s+तारीख|आज\s+कौन\s+सी\s+तारीख|आज\s+का\s+दिन|current\s+time|what\s+time|today'?s\s+date|current\s+date)/iu;
const IDENTITY_PATTERN = /(?:तुम\s+कौन|आप\s+कौन|अपना\s+परिचय|who\s+are\s+you|your\s+identity)/iu;

function safeString(value, maximum = MAX_INPUT_CHARS) {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").trim().slice(0, maximum);
}

function formatModelRuntimeStatus(runtimeDiagnostics) {
  const runtime = runtimeDiagnostics && typeof runtimeDiagnostics === "object" ? runtimeDiagnostics : {};
  const state = typeof runtime.state === "string" ? runtime.state : "unknown";
  const backend = runtime.backendConfigured === true ? "configured" : "not-configured";
  const model = runtime.modelLoaded === true ? "loaded" : runtime.modelConfigured === true ? "configured-not-loaded" : "not-configured";
  const inference = runtime.inferenceAvailable === true ? "available" : "unavailable";
  const core = runtime.diagnosticsModuleRegistered === true ? "registered" : "not-registered";
  return "Runtime: " + state + " · Diagnostics Core: " + core + " · Backend: " + backend +
    " · Model: " + model + " · Inference: " + inference;
}

function formatReasoningCoreStatus(coreDiagnostics, engineDiagnostics) {
  const core = coreDiagnostics && typeof coreDiagnostics === "object"
    ? coreDiagnostics
    : {};
  const engine = engineDiagnostics && typeof engineDiagnostics === "object"
    ? engineDiagnostics
    : {};
  const coreState = typeof core.reasoningEngine === "string"
    ? core.reasoningEngine
    : "unknown";
  const registered = core.reasoningEngineRegistered === true
    ? "yes"
    : core.reasoningEngineRegistered === false
      ? "no"
      : "unknown";
  const enabled = core.reasoningEngineEnabled === true
    ? "yes"
    : core.reasoningEngineEnabled === false
      ? "no"
      : "unknown";
  const moduleId = typeof core.reasoningEngineModuleId === "string" &&
      core.reasoningEngineModuleId
    ? core.reasoningEngineModuleId
    : "—";
  const version = typeof core.reasoningEngineVersion === "string" &&
      core.reasoningEngineVersion
    ? core.reasoningEngineVersion
    : "—";
  const instanceState = typeof engine.state === "string" ? engine.state : "unknown";

  return "Reasoning Core: " + coreState +
    " · Registered: " + registered +
    " · Enabled: " + enabled +
    " · Module: " + moduleId +
    " · Version: " + version +
    " · Engine Instance: " + instanceState;
}

function normalizeQuery(value) {
  return safeString(value).replace(/\s+/gu, " ").toLocaleLowerCase("hi-IN");
}

function normalizeHindiDigits(value) {
  const digits = "०१२३४५६७८९";
  return String(value).replace(/[०-९]/gu, character => String(digits.indexOf(character)));
}

function containsTerm(text, terms) {
  return terms.some(term => text.includes(term.toLocaleLowerCase("hi-IN")));
}

function findNavigationRoute(text) {
  if (!NAVIGATION_VERB.test(text)) return null;
  const normalized = normalizeQuery(text);
  for (const route of ROUTES) {
    if (route.terms.some(term => normalized.includes(term.toLocaleLowerCase("hi-IN")))) {
      return route;
    }
  }
  return null;
}

const HINDI_NUMBER_WORDS = Object.freeze({
  "शून्य": "0", "सिफर": "0",
  "एक": "1", "दो": "2", "तीन": "3", "चार": "4", "पाँच": "5", "पांच": "5",
  "छह": "6", "छः": "6", "सात": "7", "आठ": "8", "नौ": "9", "दस": "10",
  "ग्यारह": "11", "बारह": "12", "तेरह": "13", "चौदह": "14", "पंद्रह": "15",
  "पन्द्रह": "15", "सोलह": "16", "सत्रह": "17", "अठारह": "18", "उन्नीस": "19",
  "बीस": "20", "पच्चीस": "25", "तीस": "30", "चालीस": "40", "पचास": "50",
  "साठ": "60", "सत्तर": "70", "अस्सी": "80", "नब्बे": "90", "सौ": "100"
});

function extractArithmeticExpression(text) {
  let source = normalizeHindiDigits(safeString(text, MAX_EXPRESSION_CHARS + 100));
  const hasWordOperation = /(?:जोड़|जोड़|प्लस|घटाओ|घटाएँ|घटाव|माइनस|गुणा|गुना|multiply|divided\s+by|भाग|भागा|÷|×)/iu.test(source);
  const hasSymbolOperation = /[+*/%^÷×]/u.test(source) || /(?<!^)[-]/u.test(source);
  if (!hasWordOperation && !hasSymbolOperation) return null;

  source = source
    .replace(/[?？!！,，;；।\u0964]/gu, " ")
    .replace(/(?:कितना\s+होगा|कितना\s+है|का\s+उत्तर|का\s+हल|गणना\s+करो|calculate|solve|please|what\s+is|equals|बराबर)/giu, " ")
    .replace(/(?:जोड़|जोड़|प्लस|plus|add|में\s+जोड़ें)/giu, "+")
    .replace(/(?:घटाओ|घटाएँ|घटाव|माइनस|minus|subtract)/giu, "-")
    .replace(/(?:गुणा|गुना|multiply|multiplied\s+by|times)/giu, "*")
    .replace(/(?:भाग\s+देने\s+पर|भाग|divided\s+by|divide)/giu, "/")
    .replace(/(?:प्रतिशत|percent|percentage)/giu, "%");

  for (const [word, digit] of Object.entries(HINDI_NUMBER_WORDS)) {
    source = source.replace(new RegExp("(^|[^\\p{L}])" + word + "(?=$|[^\\p{L}])", "giu"), "$1" + digit);
  }

  source = source.replace(/×/gu, "*").replace(/÷/gu, "/").replace(/,/gu, "");
  source = source.trim();
  if (!source || source.length > MAX_EXPRESSION_CHARS) return null;
  if (!/^[0-9\s().+\-*/%^]+$/u.test(source)) return null;
  if (!/[+\-*/%^]/u.test(source)) return null;
  return source;
}

function tokenizeArithmetic(source) {
  const tokens = [];
  let offset = 0;
  while (offset < source.length) {
    const remaining = source.slice(offset);
    if (/^\s+/u.test(remaining)) {
      offset += remaining.match(/^\s+/u)[0].length;
      continue;
    }
    const number = remaining.match(/^(?:\d+(?:\.\d*)?|\.\d+)/u);
    if (number) {
      const parsed = Number(number[0]);
      if (!Number.isFinite(parsed)) throw new Error("संख्या अमान्य है।");
      tokens.push({ type: "number", value: parsed });
      offset += number[0].length;
      continue;
    }
    const character = remaining[0];
    if ("()+-*/%^".includes(character)) {
      tokens.push({ type: character, value: character });
      offset += 1;
      continue;
    }
    throw new Error("गणना में असमर्थित चिह्न मिला: " + character);
  }
  if (!tokens.length || tokens.length > 100) throw new Error("गणना खाली है या बहुत जटिल है।");
  return tokens;
}

function evaluateArithmetic(source) {
  const tokens = tokenizeArithmetic(source);
  let position = 0;

  function peek(type) {
    return position < tokens.length && tokens[position].type === type;
  }

  function take(type) {
    if (!peek(type)) throw new Error("गणितीय अभिव्यक्ति का क्रम अमान्य है।");
    return tokens[position++];
  }

  function guard(value) {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_ABSOLUTE_RESULT) {
      throw new Error("परिणाम सुरक्षित संख्यात्मक सीमा से बाहर है।");
    }
    return value;
  }

  function parsePrimary() {
    if (peek("number")) return take("number").value;
    if (peek("(")) {
      take("(");
      const value = parseAdditive();
      take(")");
      return value;
    }
    throw new Error("संख्या या खुला कोष्ठक अपेक्षित है।");
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek("^")) {
      take("^");
      const exponent = parseUnary();
      if (Math.abs(exponent) > 100) throw new Error("घात की सीमा 100 है।");
      return guard(Math.pow(base, exponent));
    }
    return base;
  }

  function parseUnary() {
    if (peek("+")) {
      take("+");
      return parseUnary();
    }
    if (peek("-")) {
      take("-");
      return guard(-parseUnary());
    }
    return parsePower();
  }

  function parseMultiplicative() {
    let value = parseUnary();
    while (peek("*") || peek("/") || peek("%")) {
      const operator = tokens[position++].type;
      const right = parseUnary();
      if ((operator === "/" || operator === "%") && right === 0) {
        throw new Error("शून्य से भाग या modulo परिभाषित नहीं है।");
      }
      if (operator === "*") value = guard(value * right);
      else if (operator === "/") value = guard(value / right);
      else value = guard(value % right);
    }
    return value;
  }

  function parseAdditive() {
    let value = parseMultiplicative();
    while (peek("+") || peek("-")) {
      const operator = tokens[position++].type;
      const right = parseMultiplicative();
      value = guard(operator === "+" ? value + right : value - right);
    }
    return value;
  }

  const result = parseAdditive();
  if (position !== tokens.length) throw new Error("गणना में अतिरिक्त या असंगत चिह्न हैं।");
  return Object.is(result, -0) ? 0 : result;
}

function formatNumber(value, host = globalThis) {
  const NumberFormat = host.Intl && host.Intl.NumberFormat ? host.Intl.NumberFormat : Intl.NumberFormat;
  return new NumberFormat("hi-IN", { maximumFractionDigits: 10 }).format(value);
}


/**
 * Recognize only explicit, bounded local read-aloud commands.
 * Text is returned verbatim after trimming; no speech text is inferred.
 */
function parseTtsRequest(rawText) {
  const source = safeString(rawText, MAX_INPUT_CHARS);
  const patterns = [
    /^(?:कृपया\s*)?(?:(?:इसे|इस\s+(?:मंत्र|श्लोक|पाठ)\s+को)\s+)?(?:पढ़कर\s+)?(?:सुनाओ|सुनाइए|सुनाएँ|पढ़ो|पढ़िए)\s*[:：-]\s*([\s\S]*)$/iu,
    /^(?:कृपया\s*)?(?:read\s+aloud|read\s+this\s+aloud|recite|speak)\s*[:：-]\s*([\s\S]*)$/iu,
    /^([\s\S]+?)\s+(?:इसे\s+)?(?:पढ़कर\s+सुनाओ|पढ़कर\s+सुनाइए|पढ़कर\s+सुनाएँ|वाचकर\s+सुनाओ|read\s+aloud|recite\s+aloud)[.!?।]*$/iu
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match) {
      return Object.freeze({
        matched: true,
        text: safeString(match[1] || "", 20000)
      });
    }
  }
  return null;
}

function parseSingingPreparationRequest(rawText) {
  const source = safeString(rawText, MAX_INPUT_CHARS);
  const match = source.match(/^(?:गायन(?:\s+की)?\s+योजना(?:\s+(?:बनाइए|बनाएं|तैयार\s+करें))?|prepare\s+singing\s+plan)\s*[:：-]\s*([\s\S]*)$/iu);
  if (!match) return null;
  return Object.freeze({ matched: true, text: safeString(match[1] || "", 20000) });
}

function classifyRequest(rawText) {
  const text = safeString(rawText);
  const normalized = normalizeQuery(text);
  if (!text) return { intent: "empty", confidence: 1, route: null, expression: null };
  if (parseSingingPreparationRequest(text)) return { intent: "singing-prepare", confidence: 0.99, route: null, expression: null };
  if (GREETING_PATTERN.test(normalized)) return { intent: "greeting", confidence: 1, route: null, expression: null };
  if (HELP_PATTERN.test(normalized)) return { intent: "help", confidence: 0.98, route: null, expression: null };
  if (IDENTITY_PATTERN.test(normalized)) return { intent: "identity", confidence: 0.99, route: null, expression: null };
  if (DATE_TIME_PATTERN.test(normalized)) return { intent: "date-time", confidence: 0.98, route: null, expression: null };
  if (STATUS_PATTERN.test(normalized)) return { intent: "app-status", confidence: 0.95, route: null, expression: null };
  const route = findNavigationRoute(normalized);
  if (route) return { intent: "navigate", confidence: 0.98, route: route.id, routeLabel: route.label, expression: null };
  const expression = extractArithmeticExpression(text);
  if (expression) return { intent: "calculate", confidence: 0.96, route: null, expression };
  if (MEMORY_PATTERN.test(normalized)) return { intent: "memory-search", confidence: 0.86, route: null, expression: null };
  if (KNOWLEDGE_PATTERN.test(normalized) ||
      (/(?:संस्कृत|वेद|मंत्र|श्लोक|शिव|उच्चारण|व्याकरण|धर्म)/iu.test(normalized) &&
       /(?:क्या|कौन|कैसे|कब|क्यों|अर्थ|बताइ|समझाइ|खोज|जानना|what|why|how)/iu.test(normalized))) {
    return { intent: "knowledge-search", confidence: 0.74, route: null, expression: null };
  }
  return { intent: "unsupported", confidence: 0.25, route: null, expression: null };
}

const MAIN_BRAIN_PLANNER_DISPATCH_SKILLS = new Set([
  "main-brain.app-status",
  "main-brain.app-navigation",
  "main-brain.memory-search",
  "main-brain.knowledge-search",
  MAIN_BRAIN_TTS_SKILL_ID_PART2,
  MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2
]);

function validateSingingPreparationReasoningResult(reasoningResult, expectedText) {
  const decision = reasoningResult && reasoningResult.decision;
  const skillInput = decision && decision.skillInput;
  const validation = decision && decision.validation;
  if (!reasoningResult ||
      reasoningResult.schema !== "swar-sadhika.brain-reasoning-result" ||
      reasoningResult.schemaVersion !== 1 ||
      reasoningResult.status !== "dispatch-required" ||
      reasoningResult.intent !== "singing-prepare" ||
      !decision || decision.kind !== "dispatch" ||
      decision.requiredSkill !== MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2 ||
      !validation || validation.valid !== true ||
      !skillInput || typeof skillInput !== "object" || Array.isArray(skillInput) ||
      Object.keys(skillInput).length !== 1 ||
      typeof expectedText !== "string" || !expectedText.trim() ||
      Array.from(expectedText).length > MAX_INPUT_CHARS ||
      skillInput.text !== expectedText) {
    throw new Error("गायन-योजना आदेश को Main Brain के वास्तविक Reasoning Engine ने सत्यापित नहीं किया।");
  }
  return reasoningResult;
}

function buildPlannerRequest(rawText, reasoningResult, modules) {
  if (!reasoningResult || reasoningResult.schema !== "swar-sadhika.brain-reasoning-result" ||
      !reasoningResult.decision || typeof reasoningResult.intent !== "string") {
    throw new TypeError("Task Planner को सत्यापित Reasoning Result आवश्यक है।");
  }
  if (!Array.isArray(modules)) {
    throw new TypeError("Task Planner को Central Core की वास्तविक Module Registry आवश्यक है।");
  }

  const moduleMap = new Map(modules
    .filter(item => item && typeof item.id === "string")
    .map(item => [item.id, item]));
  const reasoningModule = moduleMap.get(BRAIN_REASONING_ENGINE_ID_PART2);
  if (!reasoningModule || reasoningModule.enabled === false) {
    throw new Error("Contextual Reasoning Module Core में सक्रिय रूप से पंजीकृत नहीं है।");
  }

  const tasks = [{
    id: "task.reasoning",
    title: "स्थानीय तर्क निर्णय सत्यापित करें",
    description: "Contextual Reasoning Result, निर्णय प्रकार और provenance की जाँच।",
    priority: 5,
    risk: "medium",
    timeoutMs: 10000,
    selectedModule: BRAIN_REASONING_ENGINE_ID_PART2,
    requiredCapabilities: [],
    verification: [
      "Reasoning Result schema और decision contract उपलब्ध हों।",
      "निर्णय केवल स्थानीय allowlisted Skill को संदर्भित करे।"
    ]
  }];

  let dispatchSkill = "";
  if (reasoningResult.decision.kind === "dispatch") {
    dispatchSkill = reasoningResult.decision.requiredSkill;
    if (!MAIN_BRAIN_PLANNER_DISPATCH_SKILLS.has(dispatchSkill)) {
      throw new Error("Reasoning Dispatch Task Planner की सुरक्षित allowlist में उपलब्ध नहीं है।");
    }
    const dispatchModule = moduleMap.get(dispatchSkill);
    if (!dispatchModule || dispatchModule.enabled === false) {
      throw new Error("चयनित स्थानीय Skill Core में पंजीकृत या सक्रिय नहीं है: " + dispatchSkill);
    }
    const requiredCapabilities = Array.isArray(dispatchModule.capabilities)
      ? dispatchModule.capabilities.slice()
      : [];
    tasks.push({
      id: "task.local-dispatch",
      title: "स्थानीय Skill: " + safeString(dispatchModule.title || dispatchSkill, 180),
      description: "केवल सत्यापित Reasoning निर्णय के अनुसार Core Skill को अलग से dispatch करें।",
      dependsOn: ["task.reasoning"],
      priority: 4,
      risk: requiredCapabilities.length ? "medium" : "low",
      timeoutMs: 15000,
      selectedModule: dispatchSkill,
      requiredCapabilities,
      verification: [
        "चयनित Module ID Core Registry से मेल खाती हो।",
        "आवश्यक Capabilities वास्तविक Module Manifest में घोषित हों।"
      ]
    });
  } else if (!["respond", "unsupported"].includes(reasoningResult.decision.kind)) {
    throw new Error("Reasoning Decision प्रकार Task Planner के लिए समर्थित नहीं है।");
  }

  return {
    originalRequest: safeString(rawText, MAX_INPUT_CHARS),
    normalizedIntent: safeString(reasoningResult.intent, 160),
    context: {
      reasoningStatus: safeString(reasoningResult.status || "unknown", 80),
      decisionKind: reasoningResult.decision.kind,
      dispatchSkill: dispatchSkill || null
    },
    constraints: {
      maxParallel: 1,
      maxPlanTimeoutMs: 30000,
      maxTasks: 3
    },
    tasks
  };
}

function toDisplayPlannerPlan(plan) {
  if (!plan || plan.schema !== "swar-sadhika.task-plan" ||
      plan.state !== "PLANNED" || plan.executionAllowed !== false ||
      !plan.validation || plan.validation.status !== "PASSED" ||
      !Array.isArray(plan.tasks) || !plan.tasks.length ||
      !Array.isArray(plan.waves) || !plan.waves.length) {
    throw new Error("Central Task Planner ने असुरक्षित या अमान्य Plan लौटाया।");
  }
  const steps = plan.tasks.map((task, index) => {
    if (!task || typeof task.title !== "string" || !Number.isInteger(task.order) ||
        !Number.isInteger(task.wave) || !Array.isArray(task.dependsOn)) {
      throw new Error("Task Planner के किसी Task का संरचित विवरण अमान्य है।");
    }
    const dependencyText = task.dependsOn.length
      ? " · निर्भरता: " + task.dependsOn.join(", ")
      : "";
    const moduleText = task.selectedModule ? " · Module: " + task.selectedModule : "";
    return Object.freeze({
      order: task.order || index + 1,
      description: "चरण " + task.wave + ": " + safeString(task.title, 240) +
        moduleText + dependencyText,
      state: "planned"
    });
  });
  return Object.freeze({
    intent: safeString(plan.normalizedIntent || "स्थानीय अनुरोध", 160),
    state: "planned",
    mode: safeString(plan.mode || "deterministic-dependency-dag", 80),
    executionAllowed: false,
    waveCount: plan.waveCount,
    steps: Object.freeze(steps)
  });
}

function localSymbolicAnswer(classification, host = globalThis) {
  switch (classification.intent) {
    case "greeting":
      return {
        answer: "नमस्कार। मैं इस ऐप का स्थानीय नियम-आधारित Main Brain हूँ। गणना, ऐप-स्थिति, पेज नेविगेशन और स्वीकृत स्थानीय स्मृति/ज्ञान खोज सकता हूँ।",
        evidence: ["स्थानीय Symbolic Reasoning Engine"],
        confidence: 1
      };
    case "help":
      return {
        answer: "अभी उपलब्ध जाँची जा सकने वाली क्षमताएँ: हिंदी/अंग्रेज़ी के कुछ स्पष्ट इरादों की पहचान, सुरक्षित अंकगणित, डिवाइस तिथि/समय, वास्तविक App Diagnostics, Page Navigation तथा अनुमति मिलने पर स्थानीय Memory और स्वीकृत Knowledge खोज। मुक्त-रूप LLM-स्तर का संवाद अभी उपलब्ध नहीं है।",
        evidence: ["Main Brain local capability catalogue"],
        confidence: 1
      };
    case "identity":
      return {
        answer: "मैं Swar-Sadhika का स्थानीय Symbolic Main Brain हूँ। मेरे तर्क नियम JavaScript में लिखे गए हैं। मैं स्वयं को प्रशिक्षित Neural Model या ChatGPT-जैसा LLM घोषित नहीं करता। मैं उपलब्ध App APIs और स्वीकृत स्थानीय ज्ञान से सीमित, सत्यापन योग्य कार्य करता हूँ।",
        evidence: ["Main Brain module implementation", "Neural inference is not installed"],
        confidence: 1
      };
    case "date-time": {
      const now = new host.Date();
      const date = new host.Intl.DateTimeFormat("hi-IN", {
        dateStyle: "full"
      }).format(now);
      const time = new host.Intl.DateTimeFormat("hi-IN", {
        timeStyle: "medium"
      }).format(now);
      const zone = (() => {
        try { return host.Intl.DateTimeFormat().resolvedOptions().timeZone || "डिवाइस का स्थानीय समय-क्षेत्र"; }
        catch (_) { return "डिवाइस का स्थानीय समय-क्षेत्र"; }
      })();
      return {
        answer: "डिवाइस की स्थानीय तिथि: " + date + "। स्थानीय समय: " + time + "। समय-क्षेत्र: " + zone + "।",
        evidence: ["डिवाइस की स्थानीय Date और Intl APIs"],
        confidence: 1
      };
    }
    case "calculate": {
      const result = evaluateArithmetic(classification.expression);
      return {
        answer: classification.expression + " = " + formatNumber(result, host),
        evidence: ["स्थानीय सुरक्षित Arithmetic Parser", "Operator precedence और finite-result validation"],
        confidence: 1
      };
    }
    case "unsupported":
    default:
      return {
        answer: "यह प्रश्न अभी मेरे सत्यापित स्थानीय नियमों या उपलब्ध स्वीकृत ज्ञान-संग्रह से हल नहीं हो रहा। बिना प्रमाण के उत्तर गढ़ने के बजाय मैं अपनी सीमा बता रहा हूँ। इस संस्करण में सामान्य मुक्त-रूप Neural Language Model उपलब्ध नहीं है।",
        evidence: ["स्थानीय कौशल सूची में मेल नहीं मिला"],
        confidence: 0.2
      };
  }
}

function makeResult(intent, answer, evidence = [], confidence = 1, extra = {}) {
  return Object.freeze({
    intent,
    answer: safeString(answer, 12000),
    evidence: Object.freeze(evidence.map(item => safeString(String(item), 500)).filter(Boolean)),
    confidence,
    mode: MAIN_BRAIN_ENGINE_MODE_PART2,
    ...extra
  });
}

function formatFoundationStatus(status) {
  const storage = status && status.storage ? status.storage : {};
  const security = status && status.security ? status.security : {};
  return [
    "Main App Foundation: " + String(status && status.state || "unknown"),
    "Storage Backend: " + String(storage.backend || "उपलब्ध नहीं"),
    "Storage Durability: " + String(storage.durability || "अप्रमाणित"),
    "Persistent Permission: " + String(storage.persistenceGranted === true ? "स्वीकृत" :
      storage.persistenceGranted === false ? "स्वीकृत नहीं" : "अज्ञात"),
    "Local-only Foundation: " + (status && status.localOnly === true ? "हाँ" : "जाँच आवश्यक"),
    "Granted Capabilities: " + (Array.isArray(security.grantedCapabilities) && security.grantedCapabilities.length
      ? security.grantedCapabilities.join(", ")
      : "कोई नहीं")
  ].join("\n");
}

function extractSearchRecords(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.results)) return value.results;
  if (value && Array.isArray(value.records)) return value.records;
  return [];
}

function formatSearchResults(value, label) {
  const records = extractSearchRecords(value);
  if (!records.length) return label + " में इस प्रश्न से मेल खाता कोई स्वीकृत स्थानीय अभिलेख नहीं मिला।";
  return records.slice(0, 5).map((item, index) => {
    const record = item && item.record && typeof item.record === "object" ? item.record : item;
    const title = safeString(record && (record.title || record.name) || "शीर्षक उपलब्ध नहीं", 180);
    const content = safeString(record && (record.content || record.text || record.summary) || "", 900);
    const source = safeString(record && (record.source || (record.sourceInfo && record.sourceInfo.title)) || "", 200);
    return (index + 1) + ". " + title + (content ? "\n" + content : "") + (source ? "\nस्रोत: " + source : "");
  }).join("\n\n");
}

function createMainBrainControllerPart2(options = {}) {
  if (!options.app || typeof options.app.navigate !== "function" ||
      !options.app.state || typeof options.app.state.get !== "function") {
    throw new TypeError("Main Brain को वास्तविक Main App Bridge और Shared State चाहिए।");
  }
  const host = options.host || globalThis;
  const navigateApp = options.navigate || (route => options.app.navigate(route));
  const integration = createBrainIntegrationPart2({
    app: options.app,
    host,
    allowVolatileFallback: false
  });
  const core = createBrainCorePart2({ integration, host });
  const memory = createBrainMemoryEnginePart2({ core, host });
  const knowledge = createBrainKnowledgeEnginePart2({ core, host });
  const learning = createBrainLearningEnginePart2({ core, host });
  const mediaLearning = createBrainMediaLearningAdapterPart2({ core, learningEngine: learning, host });
  const modelRuntime = createBrainModelRuntimePart2({ core, host });
  const reasoning = createBrainReasoningEnginePart2({ core, host });
  const planner = createBrainTaskPlannerPart2({ core, host });
  let speechSingingMount = null;
  let speechSingingIntegrationError = null;
  let learningCaptureEnabled = false;
  let learningExperienceSequence = 0;

  let state = "new";
  let initializationPromise = null;
  let disposePromise = null;
  let lastError = null;
  let modulesRegistered = false;

  function validateRoute(route) {
    if (typeof route !== "string" || !ROUTES.some(item => item.id === route) ||
        route === "main-brain") {
      throw new Error("यह Main Brain Route allowlist में उपलब्ध नहीं है।");
    }
    return route;
  }

  function getSpeechSingingStatus() {
    return Object.freeze({
      integrated: Boolean(speechSingingMount),
      skillId: speechSingingMount ? MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2 : null,
      adapter: speechSingingMount ? speechSingingMount.adapter.getStatus() : null,
      integrationError: speechSingingIntegrationError
    });
  }

  async function initializeSpeechSingingAdapter() {
    if (speechSingingMount) return getSpeechSingingStatus();
    let pendingMount = null;
    try {
      pendingMount = await mountBrainSpeechSingingAdapterPart2({ target: host, core, preload: false });
      speechSingingMount = pendingMount;
      await pendingMount.initialize;
      const registered = core.listModules().some(item =>
        item && item.id === MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2 && item.enabled !== false
      );
      if (!registered) throw new Error("Speech/Singing preparation Skill Core Registry में सक्रिय नहीं हुआ।");
      speechSingingIntegrationError = null;
    } catch (error) {
      if (pendingMount) {
        if (speechSingingMount === pendingMount) speechSingingMount = null;
        try { await pendingMount.unmount(); } catch (_) {}
      }
      speechSingingIntegrationError = safeString(error && error.message || String(error), 500);
    }
    return getSpeechSingingStatus();
  }

  function registerSkills() {
    if (modulesRegistered) return;
    // Local deterministic reasoning is registered by the dedicated Reasoning Engine.
    core.registerModule({
      id: "main-brain.app-status",
      title: "Read actual Main App diagnostics",
      version: MAIN_BRAIN_PAGE_VERSION_PART2,
      risk: "low",
      capabilities: [],
      execute: async ({ signal }) => {
        if (signal.aborted) throw new Error("Status Task रद्द किया गया।");
        const foundation = await integration.diagnostics();
        const coreInfo = await core.diagnostics();
        return {
          foundation,
          core: {
            state: coreInfo.state,
            moduleCount: coreInfo.moduleCount,
            activeTaskCount: coreInfo.activeTaskCount,
            modules: coreInfo.modules
          },
          memory: memory.diagnostics(),
          knowledge: knowledge.diagnostics(),
          learning: learning.diagnostics(),
          learningCaptureEnabled,
          reasoning: reasoning.diagnostics(),
          planner: planner.diagnostics(),
          speechSinging: getSpeechSingingStatus(),
          modelRuntime: modelRuntime.diagnostics(),
          neuralModelRuntime: modelRuntime.diagnostics().inferenceAvailable ? "ready" : "unavailable",
          externalAiApi: "not-used"
        };
      }
    });
    core.registerModule({
      id: "main-brain.app-navigation",
      title: "Navigate to a verified Main App route",
      version: MAIN_BRAIN_PAGE_VERSION_PART2,
      risk: "low",
      capabilities: [],
      execute: async ({ input, signal }) => {
        if (signal.aborted) throw new Error("Navigation Task रद्द किया गया।");
        const route = validateRoute(input && input.route);
        await navigateApp(route);
        return { route, label: ROUTES.find(item => item.id === route).label, status: "navigation-requested" };
      }
    });
    core.registerModule({
      id: "main-brain.memory-search",
      title: "Search user-approved local Memory",
      version: MAIN_BRAIN_PAGE_VERSION_PART2,
      risk: "medium",
      capabilities: ["memory.read"],
      execute: async ({ input, signal }) => {
        if (signal.aborted) throw new Error("Memory Search रद्द किया गया।");
        return memory.search(input.query, { limit: 5 });
      }
    });
    core.registerModule({
      id: "main-brain.knowledge-search",
      title: "Search accepted local Knowledge",
      version: MAIN_BRAIN_PAGE_VERSION_PART2,
      risk: "medium",
      capabilities: ["knowledge.read"],
      execute: async ({ input, signal }) => {
        if (signal.aborted) throw new Error("Knowledge Search रद्द किया गया।");
        return knowledge.search(input.query, { limit: 5 });
      }
    });
    modulesRegistered = true;
  }

  async function initialize() {
    if (state === "disposed" || state === "disposing") throw new Error("Main Brain Controller बंद है।");
    if (state === "ready") return getStatus();
    if (initializationPromise) return initializationPromise;
    state = "initializing";
    initializationPromise = (async () => {
      try {
        await core.initialize();
        await initializeSpeechSingingAdapter();
        await modelRuntime.initialize();
        await memory.initialize();
        await knowledge.initialize();
        await learning.initialize();
        await mediaLearning.initialize();
        reasoning.initialize();
        registerSkills();
        await planner.initialize();
        state = "ready";
        lastError = null;
        try { options.app.emit("brain:main-ready", getStatus()); } catch (_) {}
        return getStatus();
      } catch (error) {
        state = "degraded";
        lastError = String(error && error.message || error);
        initializationPromise = null;
        throw error;
      }
    })();
    return initializationPromise;
  }

  async function getStatus() {
    let foundation = null;
    let coreInfo = null;
    try { foundation = await integration.diagnostics(); } catch (_) {}
    try { coreInfo = await core.diagnostics(); } catch (_) {}
    return Object.freeze({
      version: MAIN_BRAIN_PAGE_VERSION_PART2,
      state,
      mode: MAIN_BRAIN_ENGINE_MODE_PART2,
      localOnly: true,
      externalAiApi: false,
      neuralModelRuntime: modelRuntime.diagnostics().inferenceAvailable ? "ready" : "unavailable",
      modelRuntime: modelRuntime.diagnostics(),
      foundation,
      core: coreInfo,
      memory: memory.diagnostics(),
      knowledge: knowledge.diagnostics(),
      learning: learning.diagnostics(),
      mediaLearning: mediaLearning.diagnostics(),
      learningCaptureEnabled,
      reasoning: reasoning.diagnostics(),
      planner: planner.diagnostics(),
      speechSinging: getSpeechSingingStatus(),
      lastError
    });
  }

  async function respond(rawText, contextMessages = [], trustedEvent = null) {
    const text = safeString(rawText);
    if (!text) return makeResult("empty", "कृपया अपना प्रश्न लिखें।", [], 1);
    const classification = classifyRequest(text);
    if (state !== "ready") {
      const fallback = localSymbolicAnswer(classification, host);
      return makeResult(classification.intent, fallback.answer +
        (lastError ? "\nFoundation स्थिति: " + lastError : "\nFoundation अभी प्रारंभ हो रहा है।"),
        fallback.evidence, fallback.confidence, { degraded: true });
    }

    const safeContext = Array.isArray(contextMessages)
      ? contextMessages.slice(-10).filter(item =>
          item && (item.role === "user" || item.role === "assistant") &&
          typeof item.content === "string"
        ).map(item => ({
          role: item.role,
          content: safeString(item.content, 2000)
        }))
      : [];
    const singingPreparationRequest = parseSingingPreparationRequest(text);
    const ttsRequest = parseTtsRequest(text);
    let openedTtsPageForRequest = false;
    let reasoningResult;
    if (singingPreparationRequest) {
      if (!singingPreparationRequest.text) {
        return makeResult("singing-prepare",
          "कृपया “गायन योजना बनाइए: ॐ नमः शिवाय” की तरह मंत्र या पूरा संस्कृत पाठ भी लिखें।",
          ["स्पष्ट गायन-योजना आदेश पहचाना गया; पाठ खाली है।"], 1);
      }
      if (!speechSingingMount) {
        return makeResult("singing-prepare",
          "स्थानीय G2P और गायन-योजना Adapter उपलब्ध नहीं हुआ: " +
            (speechSingingIntegrationError || "Core registration की पुष्टि नहीं हुई।"),
          ["Speech/Singing Adapter registration आवश्यक है; कोई अनुमानित योजना नहीं बनाई गई।"], 0.2,
          { speechSinging: getSpeechSingingStatus() });
      }
      reasoningResult = validateSingingPreparationReasoningResult(
        await reasoning.run({
          text,
          context: { messages: safeContext }
        }),
        singingPreparationRequest.text
      );
    } else if (ttsRequest) {
      if (!ttsRequest.text) {
        return makeResult("tts-speak",
          "कृपया “पढ़कर सुनाओ: ॐ नमः शिवाय” की तरह मंत्र, श्लोक या पूरा पाठ भी लिखें।",
          ["स्पष्ट वाचन आदेश पहचाना गया; वाचन सामग्री खाली है।"], 1);
      }
      const granted = core.getGrantedCapabilities();
      if (!granted.has("tts.speak")) {
        if (!trustedEvent || trustedEvent.isTrusted !== true) {
          return makeResult("tts-speak",
            "स्थानीय वाचन के लिए “tts.speak” अनुमति आवश्यक है। पाठ भेजने के लिए Send बटन दबाएँ; उसी प्रत्यक्ष अनुरोध पर अनुमति माँगी जाएगी।",
            ["TTS Permission default-deny है; कोई वाचन शुरू नहीं हुआ।"], 1);
        }
        try {
          const accepted = core.requestCapabilities(["tts.speak"], trustedEvent);
          if (!accepted.includes("tts.speak")) {
            return makeResult("tts-speak",
              "स्थानीय वाचन की अनुमति स्वीकृत नहीं हुई; कोई आवाज़ शुरू नहीं की गई।",
              ["उपयोगकर्ता ने tts.speak अनुमति स्वीकार नहीं की।"], 1);
          }
        } catch (permissionError) {
          return makeResult("tts-speak",
            "स्थानीय वाचन की अनुमति नहीं मिल सकी: " +
              (permissionError && permissionError.message || String(permissionError)),
            ["Core Capability Gate ने अनुरोध अस्वीकार किया।"], 1);
        }
      }

      let ttsModule = core.listModules().find(item => item.id === MAIN_BRAIN_TTS_SKILL_ID_PART2);
      if (!ttsModule) {
        try {
          const navigationResult = await navigateApp("jump-text");
          if (navigationResult === false) throw new Error("TTS Page Loader ने navigation स्वीकार नहीं किया।");
          openedTtsPageForRequest = true;
          ttsModule = core.listModules().find(item => item.id === MAIN_BRAIN_TTS_SKILL_ID_PART2);
        } catch (navigationError) {
          return makeResult("tts-speak",
            "पहले स्थानीय TTS Page तैयार करना आवश्यक है: " +
              (navigationError && navigationError.message || String(navigationError)),
            ["TTS Skill अभी Core Registry में उपलब्ध नहीं है।"], 0.5);
        }
      }
      if (!ttsModule || ttsModule.enabled === false ||
          !Array.isArray(ttsModule.capabilities) || !ttsModule.capabilities.includes("tts.speak")) {
        return makeResult("tts-speak",
          "स्थानीय TTS Skill अभी तैयार नहीं है। TTS Page पर उपलब्ध स्थानीय Hindi/Sanskrit Voice जाँचें; फिर Main Brain में यही अनुरोध दोहराएँ।",
          ["TTS Skill registration या local Voice readiness की पुष्टि नहीं हुई।"], 0.5);
      }
      reasoningResult = Object.freeze({
        schema: "swar-sadhika.brain-reasoning-result",
        status: "dispatch-required",
        intent: "tts-speak",
        answer: "स्पष्ट स्थानीय वाचन आदेश पहचाना गया।",
        confidence: 0.99,
        facts: Object.freeze([]),
        assumptions: Object.freeze([]),
        evidence: Object.freeze([Object.freeze({
          kind: "explicit-user-command",
          ruleId: "main-brain.explicit-local-tts-request",
          statement: "उपयोगकर्ता ने स्पष्ट वाचन आदेश और पाठ दिया।",
          confidence: 0.99
        })]),
        decision: Object.freeze({
          kind: "dispatch",
          requiredSkill: MAIN_BRAIN_TTS_SKILL_ID_PART2,
          skillInput: Object.freeze({ text: ttsRequest.text })
        })
      });
    } else {
      reasoningResult = await reasoning.run({
        text,
        context: { messages: safeContext }
      });
    }
    const decision = reasoningResult.decision || {};
    const reasoningEvidence = (reasoningResult.evidence || []).map(item =>
      (item.ruleId ? item.ruleId + ": " : "") + (item.statement || "")
    ).filter(Boolean);
    const rawTaskPlan = await planner.createPlan(
      buildPlannerRequest(text, reasoningResult, core.listModules())
    );
    const plannerValidation = planner.validatePlan(rawTaskPlan);
    if (!plannerValidation || plannerValidation.status !== "PASSED" || plannerValidation.failed !== 0) {
      throw new Error("Central Task Planner का स्वतंत्र Plan Validation विफल हुआ।");
    }
    const displayPlan = toDisplayPlannerPlan(rawTaskPlan);
    const reasoningDetails = {
      plan: displayPlan,
      taskPlan: rawTaskPlan,
      plannerValidation,
      reasoning: reasoningResult,
      facts: reasoningResult.facts || [],
      assumptions: reasoningResult.assumptions || [],
      validation: decision.validation || null
    };

    if (decision.kind === "dispatch") {
      const allowedSkills = new Set([
        "main-brain.app-status",
        "main-brain.app-navigation",
        "main-brain.memory-search",
        "main-brain.knowledge-search",
        MAIN_BRAIN_TTS_SKILL_ID_PART2,
        MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2
      ]);
      const skill = decision.requiredSkill;
      const skillInput = decision.skillInput || {};
      if (!allowedSkills.has(skill)) {
        throw new Error("Reasoning Engine ने अनधिकृत Core Skill प्रस्तावित की।");
      }
      try {
        const task = await core.runTask(skill, skillInput);
        if (skill === "main-brain.app-navigation") {
          return makeResult("navigate",
            "Main App ने " + task.output.label + " पेज खोलने का अनुरोध स्वीकार किया।",
            reasoningEvidence.concat(["App Page Loader route: " + task.output.route]),
            reasoningResult.confidence,
            { ...reasoningDetails, action: task.output });
        }
        if (skill === "main-brain.app-status") {
          const data = task.output;
          return makeResult("app-status", formatFoundationStatus(data.foundation) +
            "\nCore: " + data.core.state + " · Modules: " + data.core.moduleCount +
            " · Active Tasks: " + data.core.activeTaskCount +
            "\nMemory: " + data.memory.state + " · Knowledge: " + data.knowledge.state +
            "\nReasoning Engine: " + (data.reasoning && data.reasoning.state || "unknown") +
            " · Task Planner: " + (data.planner && data.planner.state || "unknown") +
            " · स्वायत्त निष्पादन: " + (data.core && data.core.autonomousExecution || "not-installed") +
            " · Neural Model Runtime: अनुपलब्ध · External AI API: उपयोग नहीं हुआ",
            reasoningEvidence.concat([
              "Main App Foundation Diagnostics",
              "Central Brain Core Diagnostics",
              "Local Memory/Knowledge Diagnostics"
            ]),
            reasoningResult.confidence,
            { ...reasoningDetails, diagnostics: data });
        }
        if (skill === "main-brain.memory-search") {
          return makeResult("memory-search",
            formatSearchResults(task.output, "स्थानीय स्मृति"),
            reasoningEvidence.concat(["Capability-gated IndexedDB Memory"]),
            reasoningResult.confidence,
            { ...reasoningDetails, records: extractSearchRecords(task.output).length });
        }
        if (skill === "main-brain.knowledge-search") {
          return makeResult("knowledge-search",
            formatSearchResults(task.output, "स्वीकृत स्थानीय Knowledge"),
            reasoningEvidence.concat(["Accepted-only local Knowledge search"]),
            reasoningResult.confidence,
            { ...reasoningDetails, records: extractSearchRecords(task.output).length });
        }
        if (skill === MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2) {
          const plan = task.output && typeof task.output === "object" ? task.output : {};
          const timeline = Array.isArray(plan.timeline) ? plan.timeline : [];
          const syllables = timeline.filter(item => item && item.type === "syllable");
          const preview = syllables.slice(0, 8).map(item =>
            safeString(item.grapheme || "", 12) + " · " + String(Math.round(Number(item.frequencyHz) || 0)) + " Hz"
          ).join(", ");
          const duration = Number(plan.totalPlannedDurationSeconds);
          const durationText = Number.isFinite(duration) ? duration.toFixed(1) + " सेकंड" : "अभी उपलब्ध नहीं";
          return makeResult("singing-prepare",
            "स्थानीय संस्कृत गायन-योजना तैयार है।\n" +
              "अक्षर-खंड: " + String(Number.isInteger(plan.syllableCount) ? plan.syllableCount : syllables.length) +
              " · अनुमानित अवधि: " + durationText +
              (preview ? "\nसुर-योजना पूर्वावलोकन: " + preview : "") +
              "\nसीमा: इस चरण ने G2P और melody योजना बनाई है; कोई audio/PCM उत्पन्न नहीं हुआ। स्थानीय Singing Backend अभी configured नहीं है।",
            reasoningEvidence.concat([
              "Central Brain Core Skill: " + MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2,
              "मौजूदा Sanskrit G2P और Vocal Singing Planner का उपयोग",
              "Audio generation: उपलब्ध नहीं; PCM उत्पन्न नहीं हुआ"
            ]), reasoningResult.confidence,
            { ...reasoningDetails, singingPlan: task.output, audioGenerated: false, speechSinging: getSpeechSingingStatus() });
        }
        if (skill === MAIN_BRAIN_TTS_SKILL_ID_PART2) {
          if (openedTtsPageForRequest) {
            const returned = await navigateApp("main-brain", { focusChat: true });
            if (returned === false) {
              return makeResult("tts-speak",
                "स्थानीय वाचन पूरा हुआ, लेकिन Main Brain Page पर वापस navigation पूरा नहीं हुआ।",
                reasoningEvidence.concat(["TTS Task पूरा हुआ; Main Brain वापसी जाँच आवश्यक है।"]),
                reasoningResult.confidence,
                { ...reasoningDetails, speech: task.output });
            }
          }
          return makeResult("tts-speak",
            "स्थानीय TTS Engine ने वाचन पूरा किया।\n" +
              safeString(task.output && task.output.message || "वाचन समाप्त।", 500),
            reasoningEvidence.concat([
              "Central Brain Core Skill: " + MAIN_BRAIN_TTS_SKILL_ID_PART2,
              "Capability Gate: tts.speak स्वीकृत",
              "Backend: मौजूदा स्थानीय Native TTS और Sanskrit Compiler"
            ]),
            reasoningResult.confidence,
            { ...reasoningDetails, speech: task.output });
        }
      } catch (error) {
        if (skill === "main-brain.memory-search" &&
            error && (error.code === "CAPABILITY_REQUIRED" || error.code === "MEMORY_ENGINE_NOT_READY")) {
          return makeResult("memory-search",
            "स्थानीय स्मृति पढ़ने की अनुमति अभी उपलब्ध नहीं है। नीचे “स्मृति पढ़ने की अनुमति” बटन दबाकर अनुमति दें, फिर प्रश्न दोहराएँ।",
            reasoningEvidence.concat(["Memory Permission default-deny है"]),
            1, reasoningDetails);
        }
        if (skill === "main-brain.knowledge-search" &&
            error && (error.code === "CAPABILITY_REQUIRED" ||
              (error.details && Array.isArray(error.details.missingCapabilities)))) {
          return makeResult("knowledge-search",
            "स्वीकृत स्थानीय ज्ञान खोजने के लिए नीचे “स्थानीय ज्ञान पढ़ने की अनुमति” बटन दबाएँ। अनुमति मिलने पर यही प्रश्न फिर भेजें।",
            reasoningEvidence.concat(["Knowledge Permission default-deny है"]),
            1, reasoningDetails);
        }
        throw error;
      }
      throw new Error("Reasoning Dispatch बिना समर्थित Skill परिणाम के समाप्त हुआ।");
    }

    return makeResult(
      reasoningResult.intent,
      reasoningResult.answer,
      reasoningEvidence,
      reasoningResult.confidence,
      reasoningDetails
    );
  }

  async function requestMemoryPermission(event, mode) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    if (mode === "read") return memory.requestPermissions(event, { read: true, write: false });
    if (mode === "write") return memory.requestPermissions(event, { read: false, write: true });
    throw new Error("अमान्य Memory Permission mode.");
  }

  async function requestKnowledgePermission(event, mode = "read") {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    if (mode === "read") return knowledge.requestPermissions(event, { read: true });
    if (mode === "propose") return knowledge.requestPermissions(event, { propose: true });
    if (mode === "review") return knowledge.requestPermissions(event, { read: true, review: true });
    throw new Error("अमान्य Knowledge Permission mode।");
  }

  async function listKnowledgeRecords(options = {}) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return knowledge.list(options);
  }

  async function searchKnowledgeRecords(query, options = {}) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return knowledge.search(query, options);
  }

  async function proposeKnowledgeRecord(record, event) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    const approval = knowledge.issueWriteApproval(event);
    return knowledge.propose(record, approval);
  }

  async function reviewKnowledgeRecord(recordId, decision, event, note = "") {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    const approval = knowledge.issueWriteApproval(event);
    return knowledge.review(recordId, decision, approval, note);
  }

  async function setLearningCapture(event, enabled) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    if (typeof enabled !== "boolean") throw new TypeError("Learning Capture स्थिति boolean होनी चाहिए।");
    if (enabled) {
      learning.requestPermissions(event, { read: true, write: true });
      learningCaptureEnabled = true;
    } else {
      learningCaptureEnabled = false;
    }
    try { options.app.emit("brain:learning-capture-changed", { enabled: learningCaptureEnabled }); } catch (_) {}
    return getLearningStatus();
  }

  async function getLearningStatus() {
    const diagnostics = learning.diagnostics();
    const grants = core.getGrantedCapabilities();
    let candidateCount = null, proposedCount = null, acceptedCount = null;
    if (grants.has("memory.read")) {
      const result = await learning.listCandidates({ limit: 100 });
      candidateCount = result.total;
      proposedCount = result.results.filter(item => item.status === "proposed").length;
      acceptedCount = result.results.filter(item => item.status === "accepted").length;
    }
    return Object.freeze({
      enabled: learningCaptureEnabled,
      state: diagnostics.state,
      candidateCount, proposedCount, acceptedCount,
      modelRuntime: diagnostics.modelRuntime,
      automaticModelWeightTraining: diagnostics.automaticModelWeightTraining
    });
  }

  function issueLearningApproval(event) {
    if (!learningCaptureEnabled || state !== "ready") return null;
    return learning.issueWriteApproval(event);
  }

  async function saveLearningExperience(text, result, approval) {
    if (!learningCaptureEnabled || !approval || state !== "ready") return null;
    const sequence = ++learningExperienceSequence;
    const intent = safeString(result && result.intent || "unknown", 80);
    const input = safeString(text, 400);
    const answer = safeString(result && result.answer || "", 600);
    const candidate = {
      kind: "experience",
      title: "Main Brain अनुभव " + sequence,
      reason: "उपयोगकर्ता की ON अनुमति के दौरान Main Brain संवाद से प्राप्त स्थानीय अनुभव। यह केवल प्रस्तावित समीक्षा डेटा है; सक्रिय Core, नियम या Neural Model अपने-आप नहीं बदलते।",
      evidence: [{
        type: "app-observation",
        description: "Intent: " + intent + "\nउपयोगकर्ता संदेश: " + input + "\nMain Brain उत्तर: " + answer,
        sourceRef: "main-brain-turn-" + sequence
      }],
      beforeVersion: "1.0.0",
      afterVersion: "1.0.1",
      rollbackTarget: "1.0.0",
      testPlan: ["स्वीकृति से पहले उपयोगिता, शुद्धता और गोपनीयता की मानवीय समीक्षा करें।"]
    };
    return learning.proposeCandidate(candidate, approval);
  }

  async function saveConversation(text, event) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    const approval = memory.issueWriteApproval(event);
    return memory.remember({
      category: "episode",
      title: "Main Brain बातचीत — " + new host.Date().toLocaleString("hi-IN"),
      content: safeString(text, 12000),
      tags: ["main-brain", "conversation"],
      source: "Main Brain स्थानीय चैट",
      confidence: 1,
      importance: 2,
      privacy: "private"
    }, approval);
  }

  async function dispose() {
    if (disposePromise) return disposePromise;
    if (state === "disposed") return false;
    state = "disposing";
    disposePromise = (async () => {
      if (speechSingingMount) {
        const mountedSpeechSinging = speechSingingMount;
        speechSingingMount = null;
        try { await mountedSpeechSinging.unmount(); } catch (_) {}
      }
      try { await planner.dispose(); } catch (_) {}
      try { await modelRuntime.dispose(); } catch (_) {}
      try { await mediaLearning.dispose(); } catch (_) {}
      try { await learning.dispose(); } catch (_) {}
      try { await reasoning.dispose(); } catch (_) {}
      try { await knowledge.dispose(); } catch (_) {}
      try { await memory.dispose(); } catch (_) {}
      try { await core.dispose(); } catch (_) {}
      try { await integration.dispose(); } catch (_) {}
      state = "disposed";
      try { options.app.state.delete(CONTROLLER_KEY); } catch (_) {}
      return true;
    })();
    return disposePromise;
  }

  return Object.freeze({
    initialize,
    getStatus,
    respond,
    requestMemoryPermission,
    requestKnowledgePermission,
    setLearningCapture,
    getLearningStatus,
    issueLearningApproval,
    saveLearningExperience,
    listKnowledgeRecords,
    searchKnowledgeRecords,
    proposeKnowledgeRecord,
    reviewKnowledgeRecord,
    saveConversation,
    dispose,
    core,
    memory,
    knowledge,
    reasoning,
    planner,
    learning,
    mediaLearning,
    modelRuntime,
    integration
  });
}

export function getOrCreateMainBrainControllerPart2(options = {}) {
  const app = options.app;
  if (!app || !app.state || typeof app.state.get !== "function" ||
      typeof app.state.set !== "function" || typeof app.state.delete !== "function") {
    throw new TypeError("Main App Shared State उपलब्ध नहीं है।");
  }
  let controller = app.state.get(CONTROLLER_KEY);
  if (!controller) {
    controller = createMainBrainControllerPart2(options);
    app.state.set(CONTROLLER_KEY, controller);
    const host = options.host || globalThis;
    if (host && typeof host.addEventListener === "function") {
      host.addEventListener("pagehide", () => { void controller.dispose(); }, { once: true });
    }
  }
  return controller;
}

function createElement(doc, tag, className = "", text = undefined) {
  const element = doc.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}

function setStatus(node, text, warning = false) {
  node.textContent = String(text);
  node.classList.toggle("warn", Boolean(warning));
}

function formatPlan(doc, plan) {
  const list = createElement(doc, "ol", "main-brain-plan");
  for (const step of plan.steps) {
    list.appendChild(createElement(doc, "li", "", step.description));
  }
  return list;
}

export async function mount(context) {
  if (!context || !context.root || !context.document || !context.app ||
      typeof context.navigate !== "function") {
    throw new TypeError("Main Brain को वास्तविक Main App Page Loader context चाहिए।");
  }
  const root = context.root;
  const doc = context.document;
  const win = doc.defaultView || globalThis;
  const controller = getOrCreateMainBrainControllerPart2({
    app: context.app,
    host: win,
    navigate: context.navigate
  });

  let disposed = false;
  let busy = false;
  let turnCount = 0;
  const conversation = [];
  const listeners = [];

  function listen(node, eventName, callback) {
    node.addEventListener(eventName, callback);
    listeners.push(() => node.removeEventListener(eventName, callback));
  }

  const intro = root.querySelector(".intro");
  if (intro) {
    const heading = intro.querySelector("h1");
    const description = intro.querySelector("p");
    if (heading) heading.textContent = "मुख्य दिमाग — स्थानीय Symbolic Intelligence";
    if (description) description.textContent =
      "बिना बाहरी AI सेवा और बिना मॉडल अपलोड के त्वरित नियम-आधारित उत्तर, सुरक्षित गणना, App नियंत्रण, स्थानीय स्मृति और स्वीकृत ज्ञान खोज।";
  }
  root.querySelectorAll(".panel").forEach(panel => panel.remove());

  const style = createElement(doc, "style");
  style.textContent = [
    ".main-brain-shell{display:grid;gap:14px}",
    ".main-brain-status-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}",
    ".main-brain-tile{min-width:0;padding:12px;border:1px solid rgba(207,190,255,.18);border-radius:13px;background:rgba(14,11,28,.38)}",
    ".main-brain-tile strong{display:block;margin-bottom:5px;color:#f5e9d2}",
    ".main-brain-tile span{font-size:.82rem;color:var(--muted);overflow-wrap:anywhere}",
    ".main-brain-chat{display:grid;gap:10px;max-height:54vh;overflow:auto;padding:10px;border:1px solid rgba(207,190,255,.16);border-radius:14px;background:rgba(9,7,20,.42)}",
    ".main-brain-message{max-width:96%;padding:11px 13px;border-radius:13px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65}",
    ".main-brain-message.user{justify-self:end;background:rgba(109,78,174,.34);border:1px solid rgba(188,160,255,.25)}",
    ".main-brain-message.brain{justify-self:start;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.12)}",
    ".main-brain-message.warn{border-color:rgba(235,181,107,.38)}",
    ".main-brain-message small{display:block;margin-top:7px;color:var(--muted);font-size:.72rem}",
    ".main-brain-form{display:grid;gap:9px}",
    ".main-brain-input{width:100%;min-height:94px;padding:13px;resize:vertical;line-height:1.7}",
    ".main-brain-quick-actions,.main-brain-permissions{display:flex;flex-wrap:wrap;gap:8px}",
    ".main-brain-quick-actions .btn,.main-brain-permissions .btn{flex:1 1 145px}",
    ".main-brain-plan{margin:8px 0 0;padding-left:22px;color:var(--muted);font-size:.82rem}",
    ".main-brain-evidence{margin-top:7px;color:var(--muted);font-size:.74rem}",
    ".main-brain-learning-panel{display:grid;gap:9px}",
    ".main-brain-learning-actions{display:flex;flex-wrap:wrap;gap:8px}",
    ".main-brain-learning-actions .btn{flex:1 1 160px}",
    ".main-brain-knowledge-list{display:grid;gap:9px;margin-top:10px}",
    ".main-brain-knowledge-item{padding:11px;border:1px solid rgba(207,190,255,.18);border-radius:12px;background:rgba(14,11,28,.32)}",
    ".main-brain-knowledge-item h3{margin:0 0 6px;font-size:1rem}",
    ".main-brain-knowledge-item p{margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}",
    ".main-brain-knowledge-meta{font-size:.78rem;color:var(--muted)}",
    ".main-brain-knowledge-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:8px}",
    ".main-brain-knowledge-form{display:grid;gap:8px;margin-top:12px}",
    ".main-brain-knowledge-form input,.main-brain-knowledge-form textarea,.main-brain-knowledge-form select{width:100%;min-width:0}",
    ".main-brain-knowledge-form textarea{min-height:90px}",
    ".main-brain-knowledge-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}",
    "@media(max-width:460px){.main-brain-knowledge-grid{grid-template-columns:1fr}}",
    "@media(max-width:460px){.main-brain-status-grid{grid-template-columns:1fr}}"
  ].join("\n");
  root.appendChild(style);

  const shell = createElement(doc, "div", "main-brain-shell");
  const overview = createElement(doc, "section", "panel");
  overview.appendChild(createElement(doc, "h2", "", "स्थानीय Brain की वास्तविक स्थिति"));
  const status = createElement(doc, "div", "status warn",
    "स्थानीय Core, Memory और Knowledge Foundation प्रारंभ हो रहे हैं…");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const statusGrid = createElement(doc, "div", "main-brain-status-grid");
  const tiles = [
    ["तर्क इंजन", "प्रारंभ की प्रतीक्षा"],
    ["Task Planner", "प्रारंभ की प्रतीक्षा"],
    ["Neural LLM", "Runtime प्रारंभ की प्रतीक्षा"],
    ["स्वायत्त निष्पादन", "not-installed"],
    ["बाहरी AI API", "उपयोग नहीं"],
    ["स्वचालित सीखना", "अभी सक्रिय नहीं"]
  ];
  const tileValues = new Map();
  for (const item of tiles) {
    const tile = createElement(doc, "div", "main-brain-tile");
    const valueNode = createElement(doc, "span", "", item[1]);
    tile.append(createElement(doc, "strong", "", item[0]), valueNode);
    tileValues.set(item[0], valueNode);
    statusGrid.appendChild(tile);
  }
  const statusActions = createElement(doc, "div", "main-brain-quick-actions");
  const refreshButton = createElement(doc, "button", "btn", "वास्तविक स्थिति पुनः जाँचें");
  refreshButton.type = "button";
  statusActions.appendChild(refreshButton);
  overview.append(status, statusGrid, statusActions);

  const appPanel = createElement(doc, "section", "panel");
  appPanel.appendChild(createElement(doc, "h2", "", "मुख्य App नियंत्रण"));
  const appActions = createElement(doc, "div", "main-brain-quick-actions");
  const routeButtons = [
    ["मीडिया इंडेक्स", "index"],
    ["पाठ / TTS", "jump-text"],
    ["नैनो ब्रेन", "nano-brain"],
    ["नैनो सर्वर", "nano-server"],
    ["अवतार", "avatar"],
    ["वीडियो क्लिप", "video"]
  ];
  for (const [label, route] of routeButtons) {
    const button = createElement(doc, "button", "btn", label + " खोलें");
    button.type = "button";
    button.dataset.route = route;
    appActions.appendChild(button);
  }
  appPanel.appendChild(appActions);

  const permissionPanel = createElement(doc, "section", "panel");
  permissionPanel.appendChild(createElement(doc, "h2", "", "स्मृति और ज्ञान की अनुमतियाँ"));
  const permissionStatus = createElement(doc, "div", "status",
    "Memory और Knowledge की निजी जानकारी पढ़ने/लिखने से पहले आपकी स्पष्ट अनुमति आवश्यक है।");
  permissionStatus.setAttribute("role", "status");
  permissionStatus.setAttribute("aria-live", "polite");
  const permissionActions = createElement(doc, "div", "main-brain-permissions");
  const memoryReadButton = createElement(doc, "button", "btn", "स्मृति पढ़ने की अनुमति");
  memoryReadButton.type = "button";
  const memoryWriteButton = createElement(doc, "button", "btn", "स्मृति लिखने की अनुमति");
  memoryWriteButton.type = "button";
  const knowledgeReadButton = createElement(doc, "button", "btn", "स्थानीय ज्ञान पढ़ने की अनुमति");
  knowledgeReadButton.type = "button";
  const knowledgeProposePermissionButton = createElement(doc, "button", "btn", "ज्ञान प्रस्ताव की अनुमति");
  knowledgeProposePermissionButton.type = "button";
  const knowledgeReviewPermissionButton = createElement(doc, "button", "btn", "ज्ञान समीक्षा की अनुमति");
  knowledgeReviewPermissionButton.type = "button";
  const saveConversationButton = createElement(doc, "button", "btn primary", "यह बातचीत स्मृति में सुरक्षित करें");
  saveConversationButton.type = "button";
  permissionActions.append(memoryReadButton, memoryWriteButton, knowledgeReadButton,
    knowledgeProposePermissionButton, knowledgeReviewPermissionButton, saveConversationButton);
  permissionPanel.append(permissionStatus, permissionActions,
    createElement(doc, "p", "note",
      "स्मृति और ज्ञान इसी डिवाइस के स्थानीय Storage में रहेंगे। पढ़ना, प्रस्ताव देना और समीक्षा करना अलग-अलग अनुमतियाँ हैं। बातचीत सुरक्षित करने के लिए अलग क्लिक आवश्यक है।"));

  const learningPanel = createElement(doc, "section", "panel main-brain-learning-panel");
  learningPanel.appendChild(createElement(doc, "h2", "", "नियंत्रित स्वचालित अनुभव-संग्रह"));
  const learningStatus = createElement(doc, "div", "status warn",
    "स्वचालित अनुभव-संग्रह OFF है। चालू करने के लिए स्पष्ट अनुमति आवश्यक है।");
  learningStatus.setAttribute("role", "status");
  learningStatus.setAttribute("aria-live", "polite");
  const learningCount = createElement(doc, "p", "subtle",
    "संचित Learning अनुभव: पढ़ने की अनुमति मिलने पर गिने जाएँगे।");
  const learningToggleButton = createElement(doc, "button", "btn primary", "स्वचालित अनुभव-संग्रह चालू करें");
  learningToggleButton.type = "button";
  const learningRefreshButton = createElement(doc, "button", "btn", "अनुभवों की संख्या पुनः जाँचें");
  learningRefreshButton.type = "button";
  const learningActions = createElement(doc, "div", "main-brain-learning-actions");
  learningActions.append(learningToggleButton, learningRefreshButton);
  learningPanel.append(
    learningStatus, learningCount, learningActions,
    createElement(doc, "p", "note",
      "ON करने पर इस सत्र के प्रश्न और उत्तर इसी डिवाइस में Learning Candidate के रूप में प्रस्तावित स्थिति में सुरक्षित होंगे। हर संवाद के लिए स्पष्ट User Gesture आवश्यक है। Candidate अपने-आप स्वीकार, लागू या Neural Model में प्रशिक्षित नहीं होगा।")
  );

  const knowledgePanel = createElement(doc, "section", "panel main-brain-knowledge-panel");
  knowledgePanel.appendChild(createElement(doc, "h2", "", "स्थानीय ज्ञान-संग्रह"));
  const knowledgeStatus = createElement(doc, "div", "status",
    "स्वीकृत ज्ञान देखने के लिए स्थानीय Knowledge Read अनुमति दें।");
  knowledgeStatus.setAttribute("role", "status");
  knowledgeStatus.setAttribute("aria-live", "polite");
  const knowledgeSummary = createElement(doc, "p", "subtle", "ज्ञान अभिलेख: अनुमति आवश्यक");
  const knowledgeToolbar = createElement(doc, "div", "main-brain-knowledge-actions");
  const knowledgeRefreshButton = createElement(doc, "button", "btn", "ज्ञान-संग्रह पुनः पढ़ें");
  knowledgeRefreshButton.type = "button";
  knowledgeToolbar.appendChild(knowledgeRefreshButton);

  const knowledgeSearchLabel = createElement(doc, "label", "", "स्वीकृत ज्ञान खोजें");
  const knowledgeSearchInput = createElement(doc, "input", "main-brain-input");
  knowledgeSearchInput.type = "search";
  knowledgeSearchInput.maxLength = 200;
  knowledgeSearchInput.placeholder = "उदाहरण: शिव ध्यान, संस्कृत व्याकरण";
  knowledgeSearchInput.setAttribute("aria-label", "स्थानीय ज्ञान खोज");
  knowledgeSearchLabel.appendChild(knowledgeSearchInput);
  const knowledgeSearchButton = createElement(doc, "button", "btn", "स्थानीय ज्ञान खोजें");
  knowledgeSearchButton.type = "button";
  const knowledgeResults = createElement(doc, "div", "main-brain-knowledge-list");
  knowledgeResults.setAttribute("aria-live", "polite");

  const proposalHeading = createElement(doc, "h3", "", "नया ज्ञान प्रस्ताव");
  const proposalForm = createElement(doc, "div", "main-brain-knowledge-form");
  const proposalTitle = createElement(doc, "input");
  proposalTitle.type = "text";
  proposalTitle.maxLength = 180;
  proposalTitle.placeholder = "ज्ञान का शीर्षक";
  proposalTitle.setAttribute("aria-label", "ज्ञान प्रस्ताव शीर्षक");
  const proposalType = createElement(doc, "select");
  proposalType.setAttribute("aria-label", "ज्ञान का प्रकार");
  for (const [value, label] of [
    ["concept", "सामान्य अवधारणा"], ["shloka", "श्लोक"], ["mantra", "मंत्र"],
    ["stotra", "स्तोत्र"], ["richa", "ऋचा"], ["sutra", "सूत्र"],
    ["grammar", "व्याकरण"], ["pronunciation", "उच्चारण"],
    ["historical-claim", "ऐतिहासिक दावा"], ["other", "अन्य"]
  ]) {
    const option = createElement(doc, "option", "", label);
    option.value = value;
    proposalType.appendChild(option);
  }
  const proposalContent = createElement(doc, "textarea");
  proposalContent.maxLength = 32768;
  proposalContent.placeholder = "ज्ञान का मूल पाठ / विवरण";
  proposalContent.setAttribute("aria-label", "ज्ञान प्रस्ताव सामग्री");
  const proposalLanguage = createElement(doc, "input");
  proposalLanguage.type = "text";
  proposalLanguage.maxLength = 12;
  proposalLanguage.value = "hi";
  proposalLanguage.placeholder = "भाषा कोड, जैसे hi या sa";
  proposalLanguage.setAttribute("aria-label", "ज्ञान की भाषा");
  const proposalSourceTitle = createElement(doc, "input");
  proposalSourceTitle.type = "text";
  proposalSourceTitle.maxLength = 512;
  proposalSourceTitle.placeholder = "स्रोत का नाम / पुस्तक / ग्रंथ";
  proposalSourceTitle.setAttribute("aria-label", "ज्ञान का स्रोत शीर्षक");
  const proposalSourceKind = createElement(doc, "select");
  proposalSourceKind.setAttribute("aria-label", "स्रोत का प्रकार");
  for (const [value, label] of [
    ["primary", "मूल / प्राथमिक स्रोत"], ["secondary", "द्वितीयक स्रोत"],
    ["oral-tradition", "मौखिक परंपरा"], ["user-supplied", "उपयोगकर्ता द्वारा दिया गया"],
    ["unknown", "अज्ञात स्रोत"]
  ]) {
    const option = createElement(doc, "option", "", label);
    option.value = value;
    proposalSourceKind.appendChild(option);
  }
  const proposalSourceLocator = createElement(doc, "input");
  proposalSourceLocator.type = "text";
  proposalSourceLocator.maxLength = 512;
  proposalSourceLocator.placeholder = "अध्याय / श्लोक / पृष्ठ / स्थान";
  proposalSourceLocator.setAttribute("aria-label", "स्रोत स्थान");
  const proposalTags = createElement(doc, "input");
  proposalTags.type = "text";
  proposalTags.maxLength = 960;
  proposalTags.placeholder = "टैग, अल्पविराम से अलग करें";
  proposalTags.setAttribute("aria-label", "ज्ञान टैग");
  const proposalSubmitButton = createElement(doc, "button", "btn primary", "ज्ञान प्रस्ताव सुरक्षित करें");
  proposalSubmitButton.type = "button";
  const proposalActions = createElement(doc, "div", "main-brain-knowledge-actions");
  proposalActions.appendChild(proposalSubmitButton);
  const proposalGrid = createElement(doc, "div", "main-brain-knowledge-grid");
  proposalGrid.append(proposalTitle, proposalType, proposalLanguage, proposalSourceKind,
    proposalSourceTitle, proposalSourceLocator, proposalTags);
  proposalForm.append(proposalGrid, proposalContent, proposalActions);

  knowledgePanel.append(
    knowledgeStatus, knowledgeSummary, knowledgeToolbar,
    knowledgeSearchLabel, knowledgeSearchButton, knowledgeResults,
    proposalHeading,
    createElement(doc, "p", "note",
      "प्रस्ताव पहले ‘प्रस्तावित’ स्थिति में सुरक्षित होगा। वह स्वतः स्वीकृत ज्ञान नहीं बनेगा। स्वीकार/अस्वीकार करने के लिए अलग Review अनुमति और प्रत्येक निर्णय की पुष्टि आवश्यक है।"),
    proposalForm
  );

  const chatPanel = createElement(doc, "section", "panel");
  chatPanel.appendChild(createElement(doc, "h2", "", "मुख्य दिमाग से संवाद"));
  const chatStatus = createElement(doc, "div", "status",
    "स्थानीय Symbolic Engine तैयार होने पर समर्थित प्रश्नों का उत्तर तुरन्त देगा।");
  chatStatus.setAttribute("role", "status");
  chatStatus.setAttribute("aria-live", "polite");
  const chat = createElement(doc, "div", "main-brain-chat");
  chat.setAttribute("role", "log");
  chat.setAttribute("aria-live", "polite");
  const welcome = createElement(doc, "div", "main-brain-message brain",
    "नमस्कार। मैं स्थानीय Symbolic Main Brain हूँ। मुझसे गणना, ऐप की वास्तविक स्थिति, पेज खोलने, स्थानीय स्मृति और स्वीकृत ज्ञान-संग्रह के बारे में पूछें। सामान्य मुक्त-रूप LLM-स्तर की भाषा-समझ अभी उपलब्ध नहीं है।");
  chat.appendChild(welcome);

  const form = createElement(doc, "form", "main-brain-form");
  const inputLabel = createElement(doc, "label", "main-brain-label", "अपना प्रश्न या निर्देश लिखें");
  const input = createElement(doc, "textarea", "main-brain-input");
  input.rows = 3;
  input.maxLength = MAX_INPUT_CHARS;
  input.placeholder = "उदाहरण: 125 × 24 कितना होगा? या ऐप की स्थिति जाँचिए।";
  input.setAttribute("aria-label", "मुख्य दिमाग को संदेश");
  inputLabel.appendChild(input);
  const sendActions = createElement(doc, "div", "tts-actions");
  const sendButton = createElement(doc, "button", "btn primary", "संदेश भेजें");
  sendButton.type = "submit";
  const clearButton = createElement(doc, "button", "btn", "नई बातचीत");
  clearButton.type = "button";
  sendActions.append(sendButton, clearButton);
  form.append(inputLabel, sendActions);
  chatPanel.append(chatStatus, chat, form);

  const capabilityPanel = createElement(doc, "section", "panel");
  capabilityPanel.appendChild(createElement(doc, "h2", "", "यह संस्करण क्या कर सकता है"));
  const capabilityText = createElement(doc, "p", "subtle",
    "• स्थानीय Contextual Symbolic Reasoning और सत्यापित गणना\n• Central Task Planner द्वारा bounded dependency DAG तथा Module/Capability validation\n• वास्तविक App/Storage/Brain diagnostics और allowlisted App नेविगेशन\n• अनुमति मिलने पर निजी Memory और accepted Knowledge की खोज\n\nTask Planner केवल योजना बनाता है; वह subtasks execute या permissions grant नहीं करता। Neural Model Runtime और स्वायत्त निष्पादन अभी उपलब्ध नहीं हैं।");
  capabilityPanel.appendChild(capabilityText);

  shell.append(overview, appPanel, permissionPanel, learningPanel, knowledgePanel, chatPanel, capabilityPanel);
  root.appendChild(shell);

  function addMessage(role, text, options = {}) {
    const item = createElement(doc, "article",
      "main-brain-message " + (role === "user" ? "user" : "brain") + (options.warning ? " warn" : ""));
    item.appendChild(createElement(doc, "div", "", safeString(text, 12000)));
    if (Array.isArray(options.evidence) && options.evidence.length) {
      item.appendChild(createElement(doc, "small", "main-brain-evidence",
        "आधार: " + options.evidence.join(" · ")));
    }
    if (options.plan) item.appendChild(formatPlan(doc, options.plan));
    chat.appendChild(item);
    while (chat.children.length > 80) chat.removeChild(chat.firstChild);
    item.scrollIntoView({ block: "nearest" });
    conversation.push({ role, content: safeString(text, 12000) });
    while (conversation.length > MAX_TURNS) conversation.shift();
    turnCount += 1;
    return item;
  }

  function setBusy(value) {
    busy = Boolean(value);
    sendButton.disabled = busy || disposed;
    input.disabled = busy || disposed;
    clearButton.disabled = busy || disposed;
    chatStatus.textContent = busy ? "स्थानीय Task चल रहा है…" : "स्थानीय Symbolic Engine तैयार है।";
  }

  async function refreshStatus() {
    try {
      const current = await controller.getStatus();
      const storage = current.foundation && current.foundation.storage || {};
      const plannerDiagnostics = current.planner || {};
      const plannerState = current.core && current.core.taskPlanner || "unknown";
      const runtimeDiagnostics = current.modelRuntime || {};
      const neuralState = runtimeDiagnostics.inferenceAvailable === true ? "ready" : "unavailable";
      const autonomousState = current.core && current.core.autonomousExecution || "not-installed";
      if (tileValues.has("तर्क इंजन")) {
        tileValues.get("तर्क इंजन").textContent =
          (current.core && current.core.reasoningEngine || "unknown") +
          " · " + (current.reasoning && current.reasoning.version || "");
      }
      if (tileValues.has("Task Planner")) {
        tileValues.get("Task Planner").textContent = plannerState +
          " · " + (plannerDiagnostics.mode || "DAG") +
          " · " + (plannerDiagnostics.version || "");
      }
      if (tileValues.has("Neural LLM")) tileValues.get("Neural LLM").textContent =
        neuralState + " · " + (runtimeDiagnostics.state || "unknown");
      if (tileValues.has("स्वायत्त निष्पादन")) {
        tileValues.get("स्वायत्त निष्पादन").textContent = autonomousState;
      }
      if (tileValues.has("स्वचालित सीखना")) {
        tileValues.get("स्वचालित सीखना").textContent =
          current.learning && current.learning.automaticExperienceLearning === "active" ? "ON" : "OFF";
      }
      setStatus(status,
        "Controller: " + current.state +
        " · Core: " + (current.core && current.core.state || "unknown") +
        " · " + formatReasoningCoreStatus(current.core, current.reasoning) +
        " · Task Planner: " + plannerState + " · " + (plannerDiagnostics.planning || "unavailable") +
        " · Storage: " + (storage.backend || "unavailable") +
        " · Memory: " + (current.memory && current.memory.state || "unknown") +
        " · Knowledge: " + (current.knowledge && current.knowledge.state || "unknown") +
        " · " + formatModelRuntimeStatus(runtimeDiagnostics) + " · Autonomous Execution: " + autonomousState,
        current.state !== "ready" || plannerState !== "ready");
    } catch (error) {
      setStatus(status, "Diagnostics उपलब्ध नहीं: " + (error && error.message || String(error)), true);
    }
  }

  let pendingLearningApproval = null;
  let pendingTtsPermissionGesture = null;

  async function refreshLearningStatus() {
    try {
      const current = await controller.getLearningStatus();
      learningToggleButton.textContent = current.enabled
        ? "स्वचालित अनुभव-संग्रह बंद करें"
        : "स्वचालित अनुभव-संग्रह चालू करें";
      learningCount.textContent = current.candidateCount === null
        ? "संचित Learning अनुभव: पढ़ने की अनुमति आवश्यक"
        : "कुल अनुभव " + current.candidateCount +
          " · प्रस्तावित " + current.proposedCount +
          " · स्वीकृत " + current.acceptedCount;
      setStatus(learningStatus,
        (current.enabled ? "स्वचालित अनुभव-संग्रह ON" : "स्वचालित अनुभव-संग्रह OFF") +
        " · Engine: " + current.state + " · Neural Model Training: उपलब्ध नहीं",
        !current.enabled);
    } catch (error) {
      setStatus(learningStatus, "Learning स्थिति उपलब्ध नहीं: " +
        (error && error.message || String(error)), true);
    }
  }

  async function onLearningToggle(event) {
    if (disposed || busy) {
      setStatus(learningStatus, "पहले वर्तमान संवाद पूरा होने दें।", true);
      return;
    }
    try {
      const current = await controller.getLearningStatus();
      if (current.enabled) {
        await controller.setLearningCapture(event, false);
        pendingLearningApproval = null;
        await refreshLearningStatus();
        return;
      }
      if (typeof win.confirm !== "function" ||
          !win.confirm("स्वचालित अनुभव-संग्रह चालू करें? इस सत्र के प्रश्न और उत्तर इसी डिवाइस में Learning Candidate के रूप में सुरक्षित होंगे। Candidate प्रस्तावित रहेंगे; कोई Neural Model अपने-आप प्रशिक्षित या बदला नहीं जाएगा।")) {
        setStatus(learningStatus, "अनुभव-संग्रह आपकी पुष्टि के बिना चालू नहीं किया गया।", true);
        return;
      }
      await controller.setLearningCapture(event, true);
      await refreshLearningStatus();
    } catch (error) {
      setStatus(learningStatus, "Learning अनुमति नहीं मिली: " +
        (error && error.message || String(error)), true);
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (busy || disposed) return;
    const text = safeString(input.value);
    if (!text) {
      setStatus(chatStatus, "पहले अपना प्रश्न लिखें।", true);
      input.focus();
      return;
    }
    input.value = "";
    addMessage("user", text);
    const learningApproval = pendingLearningApproval;
    pendingLearningApproval = null;
    const ttsPermissionGesture = pendingTtsPermissionGesture;
    pendingTtsPermissionGesture = null;
    setBusy(true);
    try {
      const reasoningContext = conversation.slice(0, -1).slice(-10).map(item => ({
        role: item.role === "user" ? "user" : "assistant",
        content: safeString(item.content, 2000)
      }));
      const result = await controller.respond(text, reasoningContext, ttsPermissionGesture);
      addMessage("brain", result.answer, {
        warning: result.degraded === true || result.confidence < 0.5,
        evidence: result.evidence,
        plan: result.plan
      });
      if (result.intent === "navigate") {
        setStatus(chatStatus, "नेविगेशन अनुरोध Main App Page Loader को भेजा गया।");
      } else if (result.degraded) {
        setStatus(chatStatus, "Degraded mode: Foundation उपलब्ध नहीं; सीमित स्थानीय नियम सक्रिय हैं।", true);
      } else {
        setStatus(chatStatus, "उत्तर स्थानीय Symbolic Engine से तैयार हुआ।");
      }
      if (learningApproval) {
        try {
          const saved = await controller.saveLearningExperience(text, result, learningApproval);
          if (saved) {
            setStatus(learningStatus, "Learning अनुभव प्रस्तावित स्थिति में सुरक्षित हुआ: " + saved.id);
            await refreshLearningStatus();
          }
        } catch (learningError) {
          setStatus(learningStatus, "उत्तर तैयार हुआ, पर Learning अनुभव सुरक्षित नहीं हुआ: " +
            (learningError && learningError.message || String(learningError)), true);
        }
      }
    } catch (error) {
      addMessage("brain",
        "कार्य पूरा नहीं हो सका: " + (error && error.message || String(error)),
        { warning: true, evidence: [error && error.code ? "Error: " + error.code : "स्थानीय त्रुटि"] });
      setStatus(chatStatus, "Task विफल हुआ; मौजूदा App डेटा में कोई बदलाव स्वतः नहीं किया गया।", true);
    } finally {
      setBusy(false);
      input.focus();
    }
  }

  async function onMemoryPermission(event, mode) {
    try {
      const granted = await controller.requestMemoryPermission(event, mode);
      setStatus(permissionStatus,
        (mode === "read" ? "Memory Read" : "Memory Write") +
        " के लिए स्वीकृत अधिकार: " + (granted.join(", ") || "कोई नहीं"));
    } catch (error) {
      setStatus(permissionStatus, "Memory अनुमति नहीं मिली: " + (error && error.message || String(error)), true);
    }
  }

  function getKnowledgeGrants() {
    return controller.core.getGrantedCapabilities();
  }

  function renderKnowledgeRecords(records, includeReviews = true) {
    knowledgeResults.replaceChildren();
    if (!records.length) {
      knowledgeResults.appendChild(createElement(doc, "p", "subtle", "इस दृश्य में कोई ज्ञान अभिलेख उपलब्ध नहीं है।"));
      return;
    }
    for (const record of records) {
      const card = createElement(doc, "article", "main-brain-knowledge-item");
      card.dataset.knowledgeId = record.id;
      card.appendChild(createElement(doc, "h3", "", record.title));
      card.appendChild(createElement(doc, "p", "main-brain-knowledge-meta",
        "प्रकार: " + record.type + " · स्थिति: " +
        (record.status === "accepted" ? "स्वीकृत" : record.status === "rejected" ? "अस्वीकृत" : "प्रस्तावित") +
        " · भाषा: " + record.language));
      card.appendChild(createElement(doc, "p", "", record.content));
      const source = record.source || {};
      card.appendChild(createElement(doc, "p", "main-brain-knowledge-meta",
        "स्रोत: " + (source.title || "अज्ञात") +
        (source.locator ? " · " + source.locator : "") +
        " · स्रोत प्रकार: " + (source.kind || "unknown") +
        " · विश्वास स्तर: " + Math.round((record.confidence || 0) * 100) + "%"));
      if (record.review && includeReviews) {
        card.appendChild(createElement(doc, "p", "main-brain-knowledge-meta",
          "समीक्षा: " + record.review.decision +
          (record.review.note ? " · " + record.review.note : "")));
      }
      if (record.status === "proposed" &&
          getKnowledgeGrants().has("knowledge.propose") &&
          getKnowledgeGrants().has("memory.read") &&
          getKnowledgeGrants().has("memory.write")) {
        const actions = createElement(doc, "div", "main-brain-knowledge-actions");
        for (const [decision, label] of [["accepted", "स्वीकृत करें"], ["rejected", "अस्वीकृत करें"]]) {
          const button = createElement(doc, "button", "btn", label);
          button.type = "button";
          button.dataset.knowledgeReview = decision;
          button.dataset.knowledgeId = record.id;
          actions.appendChild(button);
        }
        card.appendChild(actions);
      }
      knowledgeResults.appendChild(card);
    }
  }

  async function refreshKnowledgeRecords() {
    try {
      const grants = getKnowledgeGrants();
      if (!grants.has("knowledge.read") || !grants.has("memory.read")) {
        knowledgeSummary.textContent = "ज्ञान अभिलेख: पढ़ने की अनुमति आवश्यक";
        setStatus(knowledgeStatus,
          "Knowledge Read बंद है। अलग अनुमति देकर ही स्थानीय ज्ञान सूची पढ़ी जाएगी।", true);
        knowledgeResults.replaceChildren(
          createElement(doc, "p", "subtle", "स्थानीय Knowledge Storage अभी पढ़ा नहीं गया है।")
        );
        return;
      }
      const result = await controller.listKnowledgeRecords({ limit: 100 });
      const records = Array.isArray(result.records) ? result.records : [];
      const proposed = records.filter(item => item.status === "proposed").length;
      const accepted = records.filter(item => item.status === "accepted").length;
      const rejected = records.filter(item => item.status === "rejected").length;
      knowledgeSummary.textContent = "कुल " + records.length + " · स्वीकृत " + accepted +
        " · प्रस्तावित " + proposed + " · अस्वीकृत " + rejected +
        (result.truncated ? " · सूची सीमित" : "");
      setStatus(knowledgeStatus,
        "स्थानीय Knowledge Storage पढ़ा गया। खोज केवल स्वीकृत अभिलेख दिखाती है; प्रस्ताव अलग समीक्षा तक निष्क्रिय रहेंगे।");
      renderKnowledgeRecords(records);
    } catch (error) {
      setStatus(knowledgeStatus,
        "Knowledge सूची पढ़ने में त्रुटि: " + (error && error.message || String(error)), true);
    }
  }

  async function onKnowledgePermission(event, mode = "read") {
    const label = mode === "read" ? "Read" : mode === "propose" ? "Propose" : "Review";
    try {
      const granted = await controller.requestKnowledgePermission(event, mode);
      setStatus(permissionStatus,
        "Knowledge " + label + " के लिए स्वीकृत अधिकार: " + (granted.join(", ") || "कोई नहीं"));
      if (mode === "read" || mode === "review") await refreshKnowledgeRecords();
    } catch (error) {
      setStatus(permissionStatus,
        "Knowledge " + label + " अनुमति नहीं मिली: " + (error && error.message || String(error)), true);
    }
  }

  async function onKnowledgeSearch() {
    const query = safeString(knowledgeSearchInput.value, 200);
    if (!query) {
      setStatus(knowledgeStatus, "ज्ञान खोजने के लिए प्रश्न / शब्द लिखें।", true);
      knowledgeSearchInput.focus();
      return;
    }
    try {
      const result = await controller.searchKnowledgeRecords(query, { limit: 20 });
      const records = (result.results || []).map(item => item.record).filter(Boolean);
      setStatus(knowledgeStatus,
        "स्वीकृत स्थानीय ज्ञान में " + records.length + " परिणाम मिले। Proposed अभिलेख डिफ़ॉल्ट खोज में शामिल नहीं हैं।");
      renderKnowledgeRecords(records, false);
    } catch (error) {
      setStatus(knowledgeStatus,
        "ज्ञान खोज उपलब्ध नहीं: " + (error && error.message || String(error)), true);
    }
  }

  async function onKnowledgeProposal(event) {
    if (disposed) return;
    const grants = getKnowledgeGrants();
    if (!grants.has("knowledge.propose") || !grants.has("memory.write")) {
      setStatus(knowledgeStatus, "पहले अलग ‘ज्ञान प्रस्ताव की अनुमति’ दें।", true);
      return;
    }
    const title = safeString(proposalTitle.value, 180);
    const content = safeString(proposalContent.value, 32768);
    const sourceTitle = safeString(proposalSourceTitle.value, 512);
    if (!title || !content || !sourceTitle) {
      setStatus(knowledgeStatus, "शीर्षक, ज्ञान सामग्री और स्रोत का नाम आवश्यक हैं।", true);
      return;
    }
    if (typeof win.confirm !== "function" ||
        !win.confirm("यह सामग्री केवल ‘प्रस्तावित’ Knowledge Record के रूप में स्थानीय Memory में सुरक्षित होगी। इसे स्वतः स्वीकृत नहीं माना जाएगा। आगे बढ़ें?")) {
      setStatus(knowledgeStatus, "Knowledge प्रस्ताव उपयोगकर्ता की पुष्टि के बिना सुरक्षित नहीं किया गया।", true);
      return;
    }
    proposalSubmitButton.disabled = true;
    try {
      const record = {
        type: proposalType.value,
        title,
        content,
        language: safeString(proposalLanguage.value, 12) || "hi",
        tags: safeString(proposalTags.value, 960).split(",").map(item => item.trim()).filter(Boolean),
        source: {
          kind: proposalSourceKind.value,
          title: sourceTitle,
          locator: safeString(proposalSourceLocator.value, 512)
        },
        confidence: 0.5,
        importance: 3
      };
      const saved = await controller.proposeKnowledgeRecord(record, event);
      proposalTitle.value = "";
      proposalContent.value = "";
      proposalSourceTitle.value = "";
      proposalSourceLocator.value = "";
      proposalTags.value = "";
      setStatus(knowledgeStatus,
        "ज्ञान प्रस्ताव सुरक्षित हुआ। ID: " + saved.id + " · स्थिति: प्रस्तावित। समीक्षा से पहले यह खोज में सक्रिय नहीं होगा।");
      if (getKnowledgeGrants().has("knowledge.read")) await refreshKnowledgeRecords();
    } catch (error) {
      setStatus(knowledgeStatus,
        "ज्ञान प्रस्ताव सुरक्षित नहीं हुआ: " + (error && error.message || String(error)), true);
    } finally {
      proposalSubmitButton.disabled = disposed;
    }
  }

  async function onKnowledgeReview(event) {
    const button = event.target.closest("button[data-knowledge-review]");
    if (!button || !knowledgeResults.contains(button)) return;
    const decision = button.dataset.knowledgeReview;
    const recordId = button.dataset.knowledgeId;
    if (!["accepted", "rejected"].includes(decision) || !recordId) return;
    const label = decision === "accepted" ? "स्वीकृत" : "अस्वीकृत";
    if (typeof win.confirm !== "function" ||
        !win.confirm("क्या इस Knowledge Proposal को " + label + " करना है? यह निर्णय Append-only Review Record के रूप में सुरक्षित होगा और बदला नहीं जा सकेगा।")) {
      setStatus(knowledgeStatus, "Knowledge Review उपयोगकर्ता की पुष्टि के बिना दर्ज नहीं हुआ।", true);
      return;
    }
    button.disabled = true;
    try {
      const review = await controller.reviewKnowledgeRecord(
        recordId, decision, event, "Main Brain UI से उपयोगकर्ता द्वारा स्पष्ट समीक्षा"
      );
      setStatus(knowledgeStatus,
        "Knowledge Review सुरक्षित हुआ: " + review.decision + " · " + review.targetId);
      await refreshKnowledgeRecords();
    } catch (error) {
      setStatus(knowledgeStatus,
        "Knowledge Review सुरक्षित नहीं हुआ: " + (error && error.message || String(error)), true);
      button.disabled = false;
    }
  }

  async function onSaveConversation(event) {
    if (!conversation.length) {
      setStatus(permissionStatus, "सुरक्षित करने के लिए बातचीत उपलब्ध नहीं है।", true);
      return;
    }
    const transcript = conversation.map(item =>
      (item.role === "user" ? "उपयोगकर्ता: " : "मुख्य दिमाग: ") + item.content
    ).join("\n\n");
    try {
      await controller.saveConversation(transcript, event);
      setStatus(permissionStatus, "वर्तमान बातचीत निजी स्थानीय Memory में सुरक्षित की गई।");
    } catch (error) {
      setStatus(permissionStatus, "बातचीत सुरक्षित नहीं हुई: " + (error && error.message || String(error)), true);
    }
  }

  function onClearConversation() {
    if (busy) return;
    chat.replaceChildren();
    conversation.length = 0;
    turnCount = 0;
    chat.appendChild(createElement(doc, "div", "main-brain-message brain",
      "नई बातचीत शुरू हुई। अपना प्रश्न लिखें।"));
    setStatus(chatStatus, "स्थानीय बातचीत साफ़ की गई। स्थायी Memory अलग से सुरक्षित रहती है।");
  }

  const onRouteClick = event => {
    const button = event.target.closest("button[data-route]");
    if (!button || !appActions.contains(button)) return;
    const route = button.dataset.route;
    if (!ROUTES.some(item => item.id === route)) return;
    void context.navigate(route);
  };

  listen(form, "submit", onSubmit);
  listen(sendButton, "click", event => {
    if (event.isTrusted) {
      pendingLearningApproval = controller.issueLearningApproval(event);
      pendingTtsPermissionGesture = event;
    }
  });
  listen(learningToggleButton, "click", onLearningToggle);
  listen(learningRefreshButton, "click", refreshLearningStatus);
  listen(clearButton, "click", onClearConversation);
  listen(appActions, "click", onRouteClick);
  listen(refreshButton, "click", refreshStatus);
  listen(memoryReadButton, "click", event => { void onMemoryPermission(event, "read"); });
  listen(memoryWriteButton, "click", event => { void onMemoryPermission(event, "write"); });
  listen(knowledgeReadButton, "click", event => { void onKnowledgePermission(event, "read"); });
  listen(knowledgeProposePermissionButton, "click", event => { void onKnowledgePermission(event, "propose"); });
  listen(knowledgeReviewPermissionButton, "click", event => { void onKnowledgePermission(event, "review"); });
  listen(knowledgeRefreshButton, "click", () => { void refreshKnowledgeRecords(); });
  listen(knowledgeSearchButton, "click", () => { void onKnowledgeSearch(); });
  listen(knowledgeSearchInput, "keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      void onKnowledgeSearch();
    }
  });
  listen(proposalSubmitButton, "click", onKnowledgeProposal);
  listen(knowledgeResults, "click", event => { void onKnowledgeReview(event); });
  listen(saveConversationButton, "click", onSaveConversation);
  listen(input, "keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      pendingLearningApproval = controller.issueLearningApproval(event);
      pendingTtsPermissionGesture = event;
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else sendButton.click();
    }
  });

  try {
    const result = await controller.initialize();
    setStatus(status,
      "Main Brain तैयार: " + result.state +
      " · Model-free Symbolic Reasoning सक्रिय · Neural Model अनुपलब्ध, पर समर्थित स्थानीय कार्य इसके बिना चलते हैं।");
    setStatus(chatStatus, "स्थानीय Contextual Reasoning Engine तैयार है। प्रश्न या स्पष्ट Follow-up भेजें।");
  } catch (error) {
    setStatus(status,
      "Foundation Degraded: " + (error && error.message || String(error)) +
      "। सीमित सुरक्षित नियम-आधारित उत्तर उपलब्ध रहेंगे।",
      true);
    setStatus(chatStatus, "कुछ App/Memory/Knowledge कार्य Foundation के बिना उपलब्ध नहीं होंगे।", true);
  }
  await refreshStatus();
  await refreshLearningStatus();

  return Object.freeze({
    async onShow() {
      if (!disposed) {
        await refreshStatus();
        await refreshKnowledgeRecords();
        await refreshLearningStatus();
      }
    },
    async onHide() {
      if (!disposed) setStatus(chatStatus, "दूसरे पेज पर जाने के कारण Main Brain निष्क्रिय दृश्य में है।");
    },
    async unmount() {
      if (disposed) return;
      disposed = true;
      listeners.splice(0).forEach(remove => { try { remove(); } catch (_) {} });
      sendButton.disabled = true;
      input.disabled = true;
      proposalSubmitButton.disabled = true;
      learningToggleButton.disabled = true;
      learningRefreshButton.disabled = true;
      knowledgeSearchButton.disabled = true;
      knowledgeRefreshButton.disabled = true;
    },
    getStatus() {
      return Object.freeze({
        version: MAIN_BRAIN_PAGE_VERSION_PART2,
        state: disposed ? "disposed" : controller.state || "mounted",
        mode: MAIN_BRAIN_ENGINE_MODE_PART2,
        localOnly: true,
        turnCount
      });
    }
  });
}

export function selfTest() {
  const checks = [];
  const check = (id, passed, detail = "") => checks.push({ id, passed: Boolean(passed), ...(detail ? { detail } : {}) });
  try {
    check("version-declared", MAIN_BRAIN_PAGE_VERSION_PART2 === "1.7.1");
    check("learning-engine-imported", typeof createBrainLearningEnginePart2 === "function");
    check("model-runtime-imported", typeof createBrainModelRuntimePart2 === "function");
    check("contextual-reasoning-engine-imported", typeof createBrainReasoningEnginePart2 === "function");
    const readyReasoningStatus = formatReasoningCoreStatus({
      reasoningEngine: "ready",
      reasoningEngineRegistered: true,
      reasoningEngineEnabled: true,
      reasoningEngineModuleId: "brain.reasoning.analyze",
      reasoningEngineVersion: "1.0.1"
    }, { state: "ready" });
    check("status-panel-uses-live-core-registration-and-version",
      readyReasoningStatus.includes("Reasoning Core: ready") &&
      readyReasoningStatus.includes("Registered: yes") &&
      readyReasoningStatus.includes("Enabled: yes") &&
      readyReasoningStatus.includes("Module: brain.reasoning.analyze") &&
      readyReasoningStatus.includes("Version: 1.0.1") &&
      readyReasoningStatus.includes("Engine Instance: ready"));
    const disabledReasoningStatus = formatReasoningCoreStatus({
      reasoningEngine: "disabled",
      reasoningEngineRegistered: true,
      reasoningEngineEnabled: false,
      reasoningEngineModuleId: "brain.reasoning.analyze",
      reasoningEngineVersion: "1.0.1"
    }, { state: "ready" });
    check("status-panel-distinguishes-registered-but-disabled-reasoning",
      disabledReasoningStatus.includes("Reasoning Core: disabled") &&
      disabledReasoningStatus.includes("Registered: yes") &&
      disabledReasoningStatus.includes("Enabled: no"));
    const absentReasoningStatus = formatReasoningCoreStatus({
      reasoningEngine: "not-installed",
      reasoningEngineRegistered: false,
      reasoningEngineEnabled: false,
      reasoningEngineModuleId: null,
      reasoningEngineVersion: null
    }, { state: "disposed" });
    check("status-panel-distinguishes-unregistered-reasoning",
      absentReasoningStatus.includes("Reasoning Core: not-installed") &&
      absentReasoningStatus.includes("Registered: no") &&
      absentReasoningStatus.includes("Module: —") &&
      absentReasoningStatus.includes("Engine Instance: disposed"));
    const runtimeNotConfigured = formatModelRuntimeStatus({
      state: "unconfigured", backendConfigured: false, modelConfigured: false,
      modelLoaded: false, inferenceAvailable: false, diagnosticsModuleRegistered: true
    });
    check("runtime-status-distinguishes-diagnostics-from-inference-availability",
      runtimeNotConfigured.includes("Runtime: unconfigured") &&
      runtimeNotConfigured.includes("Diagnostics Core: registered") &&
      runtimeNotConfigured.includes("Backend: not-configured") &&
      runtimeNotConfigured.includes("Inference: unavailable"));
    const runtimeReady = formatModelRuntimeStatus({
      state: "ready", backendConfigured: true, modelConfigured: true,
      modelLoaded: true, inferenceAvailable: true, diagnosticsModuleRegistered: true
    });
    check("runtime-status-reports-inference-only-when-backend-and-model-are-ready",
      runtimeReady.includes("Runtime: ready") &&
      runtimeReady.includes("Model: loaded") &&
      runtimeReady.includes("Inference: available"));
    check("deterministic-mode-declared", MAIN_BRAIN_ENGINE_MODE_PART2 === "deterministic-symbolic-local");
    check("greeting-intent", classifyRequest("नमस्कार").intent === "greeting");
    check("help-intent", classifyRequest("आप क्या कर सकते हैं?").intent === "help");
    check("knowledge-search-intent", classifyRequest("ज्ञानकोश में खोज शिव ध्यान").intent === "knowledge-search");
    check("app-status-intent", classifyRequest("ऐप की स्थिति जाँचिए").intent === "app-status");
    check("tts-navigation-intent", classifyRequest("TTS खोलें").route === "jump-text");
    check("hindi-singing-plan-command-is-explicit-and-bounded",
      parseSingingPreparationRequest("गायन योजना बनाइए: ॐ नमः शिवाय")?.text === "ॐ नमः शिवाय");
    check("english-singing-plan-command-is-explicit",
      parseSingingPreparationRequest("Prepare singing plan: Om Namah Shivaya")?.text === "Om Namah Shivaya");
    check("singing-plan-command-does-not-infer-missing-text",
      parseSingingPreparationRequest("गायन योजना बनाइए:")?.text === "");
    const validatedSingingReasoningResult = Object.freeze({
      schema: "swar-sadhika.brain-reasoning-result", schemaVersion: 1,
      status: "dispatch-required", intent: "singing-prepare",
      decision: Object.freeze({
        kind: "dispatch",
        requiredSkill: MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2,
        skillInput: Object.freeze({ text: "ॐ नमः शिवाय" }),
        validation: Object.freeze({ valid: true })
      })
    });
    let singingReasoningResultAccepted = false;
    try {
      singingReasoningResultAccepted = validateSingingPreparationReasoningResult(
        validatedSingingReasoningResult, "ॐ नमः शिवाय"
      ) === validatedSingingReasoningResult;
    } catch (_) {}
    check("singing-dispatch-requires-a-successfully-validated-reasoning-result",
      singingReasoningResultAccepted);
    let forgedSingingReasoningResultRejected = false;
    try {
      validateSingingPreparationReasoningResult({
        ...validatedSingingReasoningResult,
        decision: {
          ...validatedSingingReasoningResult.decision,
          skillInput: { text: "दूसरा पाठ" }
        }
      }, "ॐ नमः शिवाय");
    } catch (_) { forgedSingingReasoningResultRejected = true; }
    check("singing-dispatch-rejects-a-result-that-changes-the-requested-text",
      forgedSingingReasoningResultRejected);
    check("ordinary-singing-request-is-not-misclassified-as-plan",
      parseSingingPreparationRequest("मुझे गाना सुनाइए") === null);
    check("hindi-tts-prefix-command", parseTtsRequest("पढ़कर सुनाओ: ॐ नमः शिवाय")?.text === "ॐ नमः शिवाय");
    check("hindi-tts-subject-command", parseTtsRequest("इस मंत्र को पढ़कर सुनाओ: ॐ नमः शिवाय")?.text === "ॐ नमः शिवाय");
    check("hindi-tts-suffix-command", parseTtsRequest("ॐ नमः शिवाय पढ़कर सुनाओ")?.text === "ॐ नमः शिवाय");
    check("english-tts-command", parseTtsRequest("Read aloud: Om Namah Shivaya")?.text === "Om Namah Shivaya");
    check("empty-tts-command-is-not-filled-by-guess", parseTtsRequest("पढ़कर सुनाओ:")?.text === "");
    check("ordinary-text-is-not-misclassified-as-tts", parseTtsRequest("मुझे पढ़ाई के लिए योजना बताइए") === null);
    check("nano-brain-navigation-intent", classifyRequest("नैनो ब्रेन खोलें").route === "nano-brain");
    check("arithmetic-expression-digits", extractArithmeticExpression("125 × 24 कितना होगा") === "125 * 24");
    check("arithmetic-expression-hindi-words", extractArithmeticExpression("दो जोड़ दो") === "2 + 2");
    check("arithmetic-addition", evaluateArithmetic("2 + 2") === 4);
    check("arithmetic-precedence", evaluateArithmetic("2 + 3 * 4") === 14);
    check("arithmetic-parentheses", evaluateArithmetic("(2 + 3) * 4") === 20);
    check("arithmetic-unary", evaluateArithmetic("-3 * 2") === -6);
    check("arithmetic-power", evaluateArithmetic("2 ^ 3") === 8);
    let divisionByZeroRejected = false;
    try { evaluateArithmetic("8 / 0"); } catch (_) { divisionByZeroRejected = true; }
    check("arithmetic-zero-division-rejected", divisionByZeroRejected);
    let executableInputRejected = false;
    try { evaluateArithmetic("2 + alert(1)"); } catch (_) { executableInputRejected = true; }
    check("arithmetic-executable-input-rejected", executableInputRejected);
    let unknownRouteRejected = false;
    try {
      const route = "external";
      if (!ROUTES.some(item => item.id === route)) throw new Error("Route not allowed");
    } catch (_) { unknownRouteRejected = true; }
    check("unknown-route-rejected", unknownRouteRejected);
    const unsupported = classifyRequest("मुझे क्वांटम फील्ड थ्योरी समझाइए");
    check("unsupported-question-not-misclassified", unsupported.intent === "unsupported");
    const plannerModules = [
      { id: BRAIN_REASONING_ENGINE_ID_PART2, title: "Reasoning", capabilities: [], enabled: true },
      { id: "main-brain.memory-search", title: "Memory Search", capabilities: ["memory.read"], enabled: true },
      { id: MAIN_BRAIN_TTS_SKILL_ID_PART2, title: "Local TTS", capabilities: ["tts.speak"], enabled: true },
      { id: MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2, title: "Local Sanskrit Singing Preparation", capabilities: [], enabled: true }
    ];
    const plannerRequest = buildPlannerRequest("मेरी स्मृति खोजें", {
      schema: "swar-sadhika.brain-reasoning-result",
      status: "dispatch-required",
      intent: "memory-search",
      decision: {
        kind: "dispatch",
        requiredSkill: "main-brain.memory-search",
        skillInput: { query: "स्मृति" }
      }
    }, plannerModules);
    check("central-planner-request-uses-registered-reasoner-and-dispatch-module",
      plannerRequest.tasks.length === 2 &&
      plannerRequest.tasks[0].selectedModule === BRAIN_REASONING_ENGINE_ID_PART2 &&
      plannerRequest.tasks[1].selectedModule === "main-brain.memory-search" &&
      plannerRequest.tasks[1].dependsOn.includes("task.reasoning") &&
      plannerRequest.tasks[1].requiredCapabilities.includes("memory.read"));
    const ttsPlannerRequest = buildPlannerRequest("पढ़कर सुनाओ: ॐ नमः शिवाय", {
      schema: "swar-sadhika.brain-reasoning-result",
      status: "dispatch-required",
      intent: "tts-speak",
      decision: {
        kind: "dispatch",
        requiredSkill: MAIN_BRAIN_TTS_SKILL_ID_PART2,
        skillInput: { text: "ॐ नमः शिवाय" }
      }
    }, plannerModules);
    check("central-planner-accepts-tts-only-through-registered-skill-and-capability",
      ttsPlannerRequest.tasks.length === 2 &&
      ttsPlannerRequest.tasks[1].selectedModule === MAIN_BRAIN_TTS_SKILL_ID_PART2 &&
      ttsPlannerRequest.tasks[1].requiredCapabilities.includes("tts.speak"));
    const singingPlannerRequest = buildPlannerRequest("गायन योजना बनाइए: ॐ नमः शिवाय", {
      schema: "swar-sadhika.brain-reasoning-result", status: "dispatch-required", intent: "singing-prepare",
      decision: {
        kind: "dispatch", requiredSkill: MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2,
        skillInput: { text: "ॐ नमः शिवाय" }
      }
    }, plannerModules);
    check("central-planner-dispatches-singing-preparation-only-to-registered-core-skill",
      singingPlannerRequest.tasks.length === 2 &&
      singingPlannerRequest.tasks[1].selectedModule === MAIN_BRAIN_SINGING_PREPARE_SKILL_ID_PART2 &&
      singingPlannerRequest.tasks[1].requiredCapabilities.length === 0);
    const plannerDisplay = toDisplayPlannerPlan({
      schema: "swar-sadhika.task-plan",
      mode: "deterministic-dependency-dag",
      state: "PLANNED",
      executionAllowed: false,
      normalizedIntent: "memory-search",
      validation: { status: "PASSED" },
      waveCount: 2,
      waves: [{ number: 1 }, { number: 2 }],
      tasks: [
        { id: "task.reasoning", order: 1, wave: 1, title: "Reasoning", selectedModule: BRAIN_REASONING_ENGINE_ID_PART2, dependsOn: [] },
        { id: "task.local-dispatch", order: 2, wave: 2, title: "Memory Search", selectedModule: "main-brain.memory-search", dependsOn: ["task.reasoning"] }
      ]
    });
    check("planner-display-preserves-dependency-order-and-disables-execution",
      plannerDisplay.steps.length === 2 &&
      plannerDisplay.steps[0].order === 1 &&
      plannerDisplay.steps[1].description.includes("निर्भरता: task.reasoning") &&
      plannerDisplay.executionAllowed === false);
    const unsupportedPlannerRequest = buildPlannerRequest("असमर्थित प्रश्न", {
      schema: "swar-sadhika.brain-reasoning-result",
      status: "unsupported",
      intent: "unsupported",
      decision: { kind: "unsupported" }
    }, plannerModules);
    check("unsupported-request-does-not-invent-a-dispatch-skill",
      unsupportedPlannerRequest.tasks.length === 1 &&
      unsupportedPlannerRequest.tasks[0].selectedModule === BRAIN_REASONING_ENGINE_ID_PART2);
    let unregisteredPlannerDispatchRejected = false;
    try {
      buildPlannerRequest("अनधिकृत अनुरोध", {
        schema: "swar-sadhika.brain-reasoning-result",
        status: "dispatch-required",
        intent: "unknown",
        decision: { kind: "dispatch", requiredSkill: "root.shell" }
      }, plannerModules);
    } catch (_) { unregisteredPlannerDispatchRejected = true; }
    check("planner-rejects-unallowlisted-dispatch-target",
      unregisteredPlannerDispatchRejected);
  } catch (error) {
    checks.push({ id: "self-test-unexpected-error", passed: false, detail: error && error.message || String(error) });
  }
  const passed = checks.filter(item => item.passed).length;
  return Object.freeze({
    module: "page-main-brain-part2",
    version: MAIN_BRAIN_PAGE_VERSION_PART2,
    status: passed === checks.length ? "PASSED" : "FAILED",
    total: checks.length,
    passed,
    failed: checks.length - passed,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks.map(item => Object.freeze(item)))
  });
}
