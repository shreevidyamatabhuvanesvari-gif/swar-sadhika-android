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
import { BRAIN_REASONING_ENGINE_ID_PART2, createBrainReasoningEnginePart2 } from "../brain/brain-reasoning-engine-part2.js";
import { createBrainTaskPlannerPart2 } from "../brain/brain-task-planner-part2.js";
import { createBrainLearningEnginePart2 } from "../brain/brain-learning-engine-part2.js";

export const MAIN_BRAIN_PAGE_VERSION_PART2 = "1.3.0";
export const MAIN_BRAIN_ENGINE_MODE_PART2 = "deterministic-symbolic-local";

const CONTROLLER_KEY = "brain.main-controller.part2";
const MAIN_BRAIN_RUNTIME_TEST_HOOK_PART2 = Symbol("main-brain-runtime-test-hooks");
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

function classifyRequest(rawText) {
  const text = safeString(rawText);
  const normalized = normalizeQuery(text);
  if (!text) return { intent: "empty", confidence: 1, route: null, expression: null };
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

function buildPlan(classification) {
  const plans = {
    "greeting": ["इनपुट जाँचें", "अभिवादन पहचानें", "स्थानीय उत्तर दें"],
    "help": ["उपलब्ध स्थानीय कौशल सूचीबद्ध करें", "सीमाएँ स्पष्ट करें"],
    "identity": ["स्थानीय इंजन की वास्तविक प्रकृति बताएँ", "Neural Model की स्थिति स्पष्ट करें"],
    "date-time": ["डिवाइस का वर्तमान समय लें", "स्थानीय तिथि और समय स्वरूपित करें"],
    "app-status": ["Foundation Diagnostics पढ़ें", "Core और Storage स्थिति सत्यापित करें", "केवल प्राप्त स्थिति बताएँ"],
    "navigate": ["Route allowlist सत्यापित करें", "Main App Page Loader को नेविगेशन दें", "परिणाम बताएँ"],
    "calculate": ["गणितीय अभिव्यक्ति tokenize करें", "Operator precedence से गणना करें", "परिणाम की सीमा सत्यापित करें"],
    "memory-search": ["Memory Permission जाँचें", "केवल स्वीकृत स्थानीय स्मृति खोजें", "प्राप्त अभिलेखों का सार दें"],
    "knowledge-search": ["Knowledge Permission जाँचें", "स्वीकृत स्थानीय Knowledge खोजें", "स्रोत-सूचना सहित परिणाम दें"],
    "unsupported": ["स्थानीय नियम और स्वीकृत ज्ञान जाँचें", "असमर्थित प्रश्न पर अनुमान लगाने से बचें"]
  };
  const steps = plans[classification.intent] || plans.unsupported;
  return Object.freeze({
    intent: classification.intent,
    state: "planned",
    steps: Object.freeze(steps.map((description, index) =>
      Object.freeze({ order: index + 1, description, state: "ready" })
    ))
  });
}

function validatePlan(plan) {
  if (!plan || typeof plan !== "object" || !Array.isArray(plan.steps) || !plan.steps.length) {
    throw new Error("Reasoning Plan अमान्य है।");
  }
  if (plan.steps.length > 8 || plan.steps.some((step, index) =>
      !step || step.order !== index + 1 || typeof step.description !== "string" ||
      step.state !== "ready")) {
    throw new Error("Reasoning Plan validation विफल हुई।");
  }
  return true;
}

const PLANNER_DISPATCH_CAPABILITIES = Object.freeze({
  "main-brain.app-status": Object.freeze([]),
  "main-brain.app-navigation": Object.freeze([]),
  "main-brain.memory-search": Object.freeze(["memory.read"]),
  "main-brain.knowledge-search": Object.freeze(["knowledge.read"])
});

const PLANNER_DISPATCH_TITLES = Object.freeze({
  "main-brain.app-status": "वास्तविक App स्थिति पढ़ें",
  "main-brain.app-navigation": "स्वीकृत App पेज खोलें",
  "main-brain.memory-search": "स्वीकृत स्थानीय स्मृति खोजें",
  "main-brain.knowledge-search": "स्वीकृत स्थानीय ज्ञान खोजें"
});

function buildPlannerRequest(rawText, reasoningResult) {
  if (!reasoningResult || reasoningResult.schema !== "swar-sadhika.brain-reasoning-result" ||
      !reasoningResult.decision || typeof reasoningResult.intent !== "string") {
    throw new TypeError("Task Planner को सत्यापित Reasoning Result आवश्यक है।");
  }

  const tasks = [{
    id: "task.reasoning",
    title: "स्थानीय तर्क परिणाम सत्यापित करें",
    description: "Central Reasoning Engine के संरचित निर्णय और सत्यापन परिणाम की जाँच।",
    priority: 5,
    risk: "medium",
    timeoutMs: 10000,
    selectedModule: BRAIN_REASONING_ENGINE_ID_PART2,
    verification: ["Reasoning Result schema और निर्णय प्रकार उपलब्ध हों।"]
  }];

  let dispatchSkill = "";
  if (reasoningResult.decision.kind === "dispatch") {
    dispatchSkill = reasoningResult.decision.requiredSkill;
  } else if (reasoningResult.decision.kind === "unsupported") {
    // Unsupported requests may only fall back to the permission-gated,
    // accepted local Knowledge reader. The planner itself performs no search.
    dispatchSkill = "main-brain.knowledge-search";
  }

  if (dispatchSkill) {
    const requiredCapabilities = PLANNER_DISPATCH_CAPABILITIES[dispatchSkill];
    const title = PLANNER_DISPATCH_TITLES[dispatchSkill];
    if (!requiredCapabilities || !title) {
      throw new Error("Reasoning Dispatch Planner की सुरक्षित allowlist में उपलब्ध नहीं है।");
    }
    tasks.push({
      id: "task.local-dispatch",
      title,
      description: "केवल सत्यापित Reasoning निर्णय के अनुरूप पंजीकृत स्थानीय Skill प्रस्तावित करें।",
      dependsOn: ["task.reasoning"],
      priority: 4,
      risk: requiredCapabilities.length ? "medium" : "low",
      timeoutMs: 15000,
      selectedModule: dispatchSkill,
      requiredCapabilities: requiredCapabilities.slice(),
      verification: ["Core Module ID और Capability अनुबंध मेल खाते हों।"]
    });
  }

  return {
    originalRequest: safeString(rawText, MAX_INPUT_CHARS),
    normalizedIntent: reasoningResult.intent.slice(0, 160),
    context: {
      reasoningStatus: reasoningResult.status,
      decisionKind: reasoningResult.decision.kind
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
      !Array.isArray(plan.tasks) || !plan.tasks.length) {
    throw new Error("Central Task Planner ने असुरक्षित या अमान्य Plan लौटाया।");
  }
  return Object.freeze({
    intent: safeString(plan.normalizedIntent || "स्थानीय अनुरोध", 160),
    state: "planned",
    steps: Object.freeze(plan.tasks.map((task, index) => Object.freeze({
      order: Number.isInteger(task.order) ? task.order : index + 1,
      description: safeString(task.title || "स्थानीय कार्य", 300),
      state: "ready"
    })))
  });
}

function normalizeReasoningContext(messages) {
  const safeMessages = Array.isArray(messages) ? messages.slice(-10) : [];
  return {
    messages: safeMessages.map(item => ({
      role: item && item.role === "assistant" ? "assistant" : "user",
      content: safeString(item && item.content, 2000)
    })).filter(item => item.content)
  };
}

function reasoningEvidence(result) {
  const evidence = [];
  if (result && Array.isArray(result.evidence)) {
    for (const item of result.evidence) {
      if (item && typeof item.statement === "string") evidence.push(item.statement);
    }
  }
  if (result && result.calculation && result.calculation.verified === true) {
    evidence.push("अंकगणित की स्वतंत्र पुनर्गणना सफल हुई");
  }
  return evidence.slice(0, 8);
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
  const integrationOptions = {
    app: options.app,
    host,
    allowVolatileFallback: false
  };
  // The private mount-test hook supplies an isolated in-memory store only to
  // the integration self-test. Normal Page Loader mounts keep native storage.
  if (typeof options.storageFactory === "function") {
    integrationOptions.storageFactory = options.storageFactory;
  }
  if (typeof options.dbName === "string") integrationOptions.dbName = options.dbName;
  const integration = createBrainIntegrationPart2(integrationOptions);
  const core = createBrainCorePart2({ integration, host });
  const memory = createBrainMemoryEnginePart2({ core, host });
  const knowledge = createBrainKnowledgeEnginePart2({ core, host });
  const reasoning = createBrainReasoningEnginePart2({ core, host });
  const planner = createBrainTaskPlannerPart2({ core, host });
  const learning = createBrainLearningEnginePart2({ core, host });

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

  function registerSkills() {
    if (modulesRegistered) return;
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
          reasoning: reasoning.diagnostics(),
          planner: planner.diagnostics(),
          learning: learning.diagnostics(),
          neuralModelRuntime: "not-installed",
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
        await memory.initialize();
        await knowledge.initialize();
        reasoning.initialize();
        await planner.initialize();
        await learning.initialize();
        registerSkills();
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
      neuralModelRuntime: "not-installed",
      foundation,
      core: coreInfo,
      memory: memory.diagnostics(),
      knowledge: knowledge.diagnostics(),
      reasoning: reasoning.diagnostics(),
      planner: planner.diagnostics(),
      learning: learning.diagnostics(),
      lastError
    });
  }

  async function respond(rawText, contextMessages = []) {
    const text = safeString(rawText);
    if (!text) return makeResult("empty", "कृपया अपना प्रश्न लिखें।", [], 1);
    const classification = classifyRequest(text);
    if (state !== "ready") {
      const fallback = localSymbolicAnswer(classification, host);
      return makeResult(classification.intent, fallback.answer +
        (lastError ? "\nFoundation स्थिति: " + lastError : "\nFoundation अभी प्रारंभ हो रहा है।"),
        fallback.evidence, fallback.confidence, { degraded: true, plan: buildPlan(classification) });
    }

    const reasoningResult = await reasoning.run({
      text,
      context: normalizeReasoningContext(contextMessages)
    });
    if (!reasoningResult || reasoningResult.status === "failed" ||
        !reasoningResult.decision || !reasoningResult.decision.kind) {
      throw new Error("Reasoning Engine से सत्यापित निर्णय उपलब्ध नहीं हुआ।");
    }

    const rawPlan = await planner.createPlan(buildPlannerRequest(text, reasoningResult));
    const plan = toDisplayPlannerPlan(rawPlan);
    const evidence = reasoningEvidence(reasoningResult);

    if (reasoningResult.decision.kind === "clarify") {
      return makeResult("clarification-required", reasoningResult.answer, evidence,
        reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan });
    }

    if (reasoningResult.decision.kind === "unsupported") {
      try {
        const search = await core.runTask("main-brain.knowledge-search", { query: text, limit: 5 });
        const records = extractSearchRecords(search.output);
        if (records.length) {
          return makeResult("knowledge-search",
            "स्थानीय नियमों से सीधा उत्तर सत्यापित नहीं हुआ। स्वीकृत स्थानीय Knowledge में ये संबंधित अभिलेख मिले:\n\n" +
              formatSearchResults(search.output, "स्वीकृत स्थानीय Knowledge"),
            evidence.concat(["Unsupported प्रश्न के बाद अनुमति-प्राप्त Knowledge Search वास्तव में चला"]),
            Math.min(0.75, reasoningResult.confidence + 0.35),
            { plan, reasoning: reasoningResult, taskPlan: rawPlan, records: records.length });
        }
        return makeResult("unsupported",
          "स्थानीय Reasoning Engine इस प्रश्न का प्रमाणित उत्तर नहीं दे पाया। स्वीकृत स्थानीय Knowledge संग्रह भी खोजा गया, पर कोई मेल खाता अभिलेख नहीं मिला।",
          evidence.concat(["स्वीकृत स्थानीय Knowledge Search पूरा हुआ; कोई मिलान नहीं मिला"]),
          reasoningResult.confidence,
          { plan, reasoning: reasoningResult, taskPlan: rawPlan, records: 0 });
      } catch (error) {
        if (error && error.code === "CAPABILITY_REQUIRED") {
          return makeResult("unsupported",
            "स्थानीय नियमों से इस प्रश्न का उत्तर सत्यापित नहीं हुआ। स्वीकृत स्थानीय Knowledge की जाँच के लिए पढ़ने की अनुमति आवश्यक है; अनुमति के बिना खोज किए जाने का दावा नहीं किया जा रहा। नीचे “स्थानीय ज्ञान पढ़ने की अनुमति” दबाकर अनुमति दें और प्रश्न दोहराएँ।",
            evidence.concat(["स्थानीय Knowledge Search अनुमति के कारण निष्पादित नहीं हुआ"]),
            reasoningResult.confidence,
            { plan, reasoning: reasoningResult, taskPlan: rawPlan, knowledgeSearch: "permission-required" });
        }
        throw error;
      }
    }

    if (reasoningResult.decision.kind === "dispatch") {
      const decision = reasoningResult.decision;
      switch (decision.requiredSkill) {
        case "main-brain.app-navigation": {
          const result = await core.runTask("main-brain.app-navigation", decision.skillInput);
          return makeResult("navigate",
            "Main App ने " + result.output.label + " पेज खोलने का अनुरोध स्वीकार किया।",
            evidence.concat(["App Page Loader route: " + result.output.route]),
            reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan, action: result.output });
        }
        case "main-brain.app-status": {
          const result = await core.runTask("main-brain.app-status", {});
          const data = result.output;
          return makeResult("app-status", formatFoundationStatus(data.foundation) +
            "\nCore: " + data.core.state + " · Modules: " + data.core.moduleCount +
            " · Active Tasks: " + data.core.activeTaskCount +
            "\nMemory: " + data.memory.state + " · Knowledge: " + data.knowledge.state +
            "\nReasoning: " + data.reasoning.state + " · Planner: " + data.planner.state +
            " · Learning: " + data.learning.state +
            "\nNeural Model Runtime: अनुपलब्ध · External AI API: उपयोग नहीं हुआ",
            evidence.concat(["Main App, Core और स्थानीय Engine Diagnostics"]),
            reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan, diagnostics: data });
        }
        case "main-brain.memory-search": {
          try {
            const result = await core.runTask("main-brain.memory-search", decision.skillInput);
            return makeResult("memory-search", formatSearchResults(result.output, "स्थानीय स्मृति"),
              evidence.concat(["Capability-gated local Memory search"]),
              reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan,
                records: extractSearchRecords(result.output).length });
          } catch (error) {
            if (error && error.code === "CAPABILITY_REQUIRED") {
              return makeResult("memory-search",
                "स्थानीय स्मृति पढ़ने की अनुमति अभी उपलब्ध नहीं है। नीचे “स्मृति पढ़ने की अनुमति” बटन दबाकर अनुमति दें, फिर प्रश्न दोहराएँ।",
                evidence.concat(["Memory Permission default-deny है"]),
                reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan,
                  permissionRequired: "memory.read" });
            }
            throw error;
          }
        }
        case "main-brain.knowledge-search": {
          try {
            const result = await core.runTask("main-brain.knowledge-search", decision.skillInput);
            return makeResult("knowledge-search", formatSearchResults(result.output, "स्वीकृत स्थानीय Knowledge"),
              evidence.concat(["Accepted-only local Knowledge search"]),
              reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan,
                records: extractSearchRecords(result.output).length });
          } catch (error) {
            if (error && error.code === "CAPABILITY_REQUIRED") {
              return makeResult("knowledge-search",
                "स्वीकृत स्थानीय ज्ञान खोजने के लिए नीचे “स्थानीय ज्ञान पढ़ने की अनुमति” बटन दबाएँ। अनुमति मिलने पर यही प्रश्न फिर भेजें।",
                evidence.concat(["Knowledge Permission default-deny है"]),
                reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan,
                  permissionRequired: "knowledge.read" });
            }
            throw error;
          }
        }
        default:
          throw new Error("Reasoning Dispatch Main Brain की स्पष्ट Execution Allowlist में उपलब्ध नहीं है।");
      }
    }

    return makeResult(reasoningResult.intent, reasoningResult.answer, evidence,
      reasoningResult.confidence, { plan, reasoning: reasoningResult, taskPlan: rawPlan });
  }

  async function requestMemoryPermission(event, mode) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    if (mode === "read") return memory.requestPermissions(event, { read: true, write: false });
    if (mode === "write") return memory.requestPermissions(event, { read: false, write: true });
    throw new Error("अमान्य Memory Permission mode.");
  }

  async function requestKnowledgePermission(event) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return knowledge.requestPermissions(event, { read: true, propose: false });
  }

  async function requestLearningPermission(event, permissions = { read: true, write: false }) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.requestPermissions(event, permissions);
  }

  async function enableAutomaticLearning(event) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.enableAutomaticLearning(event);
  }

  async function disableAutomaticLearning() {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.disableAutomaticLearning();
  }

  async function flushAutomaticLearning() {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.flushAutomaticLearning();
  }

  async function listAutomaticObservations(options = {}) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.listAutomaticObservations(options);
  }

  async function listLearningCandidates(options = {}) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.listCandidates(options);
  }

  async function searchLearningCandidates(query, options = {}) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    return learning.searchCandidates(query, options);
  }

  async function proposeLearningCandidate(candidate, event) {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    const approval = learning.issueWriteApproval(event);
    return learning.proposeCandidate(candidate, approval);
  }

  async function reviewLearningCandidate(candidateId, decision, event, note = "") {
    if (state !== "ready") throw new Error("Main Brain Foundation अभी Ready नहीं है।");
    const approval = learning.issueWriteApproval(event);
    return learning.reviewCandidate(candidateId, decision, approval, note);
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
      try { await learning.dispose(); } catch (_) {}
      try { await planner.dispose(); } catch (_) {}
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
    saveConversation,
    requestLearningPermission,
    enableAutomaticLearning,
    disableAutomaticLearning,
    flushAutomaticLearning,
    listAutomaticObservations,
    listLearningCandidates,
    searchLearningCandidates,
    proposeLearningCandidate,
    reviewLearningCandidate,
    dispose,
    core,
    memory,
    knowledge,
    reasoning,
    planner,
    learning,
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
  const runtimeTestHooks = context[MAIN_BRAIN_RUNTIME_TEST_HOOK_PART2] || null;
  const controllerOptions = {
    app: context.app,
    host: win,
    navigate: context.navigate
  };
  if (runtimeTestHooks && runtimeTestHooks.enabled === true &&
      typeof runtimeTestHooks.storageFactory === "function") {
    controllerOptions.storageFactory = runtimeTestHooks.storageFactory;
  }
  const controller = getOrCreateMainBrainControllerPart2(controllerOptions);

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
    ".main-brain-learning-panel .note{line-height:1.6}",
    ".main-brain-learning-panel .status{overflow-wrap:anywhere}",
    ".main-brain-quick-actions .btn,.main-brain-permissions .btn{flex:1 1 145px}",
    ".main-brain-plan{margin:8px 0 0;padding-left:22px;color:var(--muted);font-size:.82rem}",
    ".main-brain-evidence{margin-top:7px;color:var(--muted);font-size:.74rem}",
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
  const tileValues = new Map();
  const tiles = [
    ["तर्क इंजन", "प्रारंभ की प्रतीक्षा"],
    ["Task Planner", "प्रारंभ की प्रतीक्षा"],
    ["नियंत्रित सीखना", "उपयोगकर्ता-अनुमोदित प्रस्ताव"],
    ["Neural LLM", "उपलब्ध नहीं · Neural Runtime अलग है"],
    ["बाहरी AI API", "उपयोग नहीं"]
  ];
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
  const learningReadButton = createElement(doc, "button", "btn", "Learning अभिलेख पढ़ने की अनुमति");
  learningReadButton.type = "button";
  const saveConversationButton = createElement(doc, "button", "btn primary", "यह बातचीत स्मृति में सुरक्षित करें");
  saveConversationButton.type = "button";
  permissionActions.append(memoryReadButton, memoryWriteButton, knowledgeReadButton,
    learningReadButton, saveConversationButton);
  permissionPanel.append(permissionStatus, permissionActions,
    createElement(doc, "p", "note",
      "स्मृति, ज्ञान और Learning Candidate इसी डिवाइस के स्थानीय Storage में रहेंगे। कोई अनुमति अपने-आप सक्रिय नहीं होती। Learning प्रस्तावों की समीक्षा और लेखन के लिए अलग स्पष्ट User Approval आवश्यक है; इससे Neural Weights अपने-आप प्रशिक्षित या सक्रिय नहीं होते।"));

  const automaticLearningPanel = createElement(doc, "section", "panel main-brain-learning-panel");
  automaticLearningPanel.appendChild(createElement(doc, "h2", "", "स्वचालित अनुभव-आधारित सीखना"));
  const automaticLearningStatus = createElement(doc, "div", "status",
    "स्वचालित Learning बंद है। आपकी स्पष्ट अनुमति के बाद ही अनुभव-संग्रह शुरू होगा।");
  automaticLearningStatus.setAttribute("role", "status");
  automaticLearningStatus.setAttribute("aria-live", "polite");
  const automaticLearningCount = createElement(doc, "p", "subtle",
    "संचित अनुभव: पढ़ने की अनुमति आवश्यक");
  automaticLearningCount.setAttribute("aria-live", "polite");
  const automaticLearningActions = createElement(doc, "div", "main-brain-permissions");
  const automaticLearningToggle = createElement(doc, "button", "btn primary",
    "स्वचालित सीखना चालू करें");
  automaticLearningToggle.type = "button";
  automaticLearningActions.appendChild(automaticLearningToggle);
  automaticLearningPanel.append(
    automaticLearningStatus,
    automaticLearningCount,
    automaticLearningActions,
    createElement(doc, "p", "note",
      "सक्रिय होने पर Main App के स्थानीय Core Task के केवल परिणाम, Module ID और अवधि सुरक्षित होंगे। बातचीत का पाठ/व्यक्तिगत संदेश संग्रहित नहीं होगा। यह अनुभव-संग्रह है; सक्रिय नियम, स्रोत-कोड या Neural Model Weights स्वतः नहीं बदलेंगे।")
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
    "• स्थानीय Contextual Symbolic Reasoning और सत्यापित गणना\n• Central Task Planner द्वारा सीमित Dependency DAG योजना; Planner स्वयं कार्य Execute नहीं करता\n• वास्तविक App/Storage/Brain diagnostics और allowlisted App नेविगेशन\n• अनुमति मिलने पर निजी Memory तथा स्वीकृत Knowledge खोज\n• User Approval से Learning Candidate प्रस्ताव और Append-only समीक्षा\n\nयह Neural LLM, स्वतः तथ्य-सत्यापन, स्वचालित Core परिवर्तन या Neural Weight Training नहीं है।");
  capabilityPanel.appendChild(capabilityText);

  shell.append(overview, appPanel, permissionPanel, automaticLearningPanel, chatPanel, capabilityPanel);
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
      setStatus(status,
        "Controller: " + current.state +
        " · Core: " + (current.core && current.core.state || "unknown") +
        " · Storage: " + (storage.backend || "unavailable") +
        " · Memory: " + (current.memory && current.memory.state || "unknown") +
        " · Knowledge: " + (current.knowledge && current.knowledge.state || "unknown") +
        " · Neural Model: not installed",
        current.state !== "ready");
      if (tileValues.has("तर्क इंजन")) {
        tileValues.get("तर्क इंजन").textContent =
          (current.reasoning && current.reasoning.state || "unknown") +
          " · " + (current.reasoning && current.reasoning.mode || "स्थानीय");
        tileValues.get("Task Planner").textContent =
          (current.planner && current.planner.state || "unknown") +
          " · " + (current.planner && current.planner.planning || "DAG");
        tileValues.get("नियंत्रित सीखना").textContent =
          (current.learning && current.learning.state || "unknown") +
          " · " + (current.learning && current.learning.reviewModel || "अनुमति आधारित");
      }

      const learningDiagnostics = current.learning || {};
      const automaticEnabled = learningDiagnostics.automaticExperienceLearning === "active";
      automaticLearningToggle.textContent = automaticEnabled
        ? "स्वचालित सीखना बंद करें"
        : "स्वचालित सीखना चालू करें";
      automaticLearningToggle.disabled = disposed || current.state !== "ready";
      setStatus(automaticLearningStatus,
        "स्वचालित अनुभव-संग्रह: " + (automaticEnabled ? "सक्रिय" : "बंद") +
        " · सक्रिय नियम/Weights में बदलाव के लिए अलग समीक्षा आवश्यक",
        false);

      try {
        const security = controller.integration.securityDiagnostics();
        const granted = new Set(security && security.grantedCapabilities || []);
        if (granted.has("memory.read")) {
          const observations = await controller.listAutomaticObservations({ limit: 1 });
          automaticLearningCount.textContent = "संचित अनुभव: " + observations.total +
            " / " + (learningDiagnostics.automaticObservationLimit || 200);
        } else {
          automaticLearningCount.textContent =
            "संचित अनुभव: संख्या देखने के लिए Memory Read अनुमति दें";
        }
      } catch (learningError) {
        automaticLearningCount.textContent = "संचित अनुभव: अभी उपलब्ध नहीं";
        setStatus(automaticLearningStatus,
          "स्वचालित Learning स्थिति पढ़ने में त्रुटि: " +
          (learningError && learningError.message || String(learningError)),
          true);
      }
    } catch (error) {
      setStatus(status, "Diagnostics उपलब्ध नहीं: " + (error && error.message || String(error)), true);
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
    const previousContext = conversation.slice();
    addMessage("user", text);
    setBusy(true);
    try {
      const result = await controller.respond(text, previousContext);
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

  async function onKnowledgePermission(event) {
    try {
      const granted = await controller.requestKnowledgePermission(event);
      setStatus(permissionStatus,
        "Knowledge Read के लिए स्वीकृत अधिकार: " + (granted.join(", ") || "कोई नहीं"));
    } catch (error) {
      setStatus(permissionStatus, "Knowledge अनुमति नहीं मिली: " + (error && error.message || String(error)), true);
    }
  }

  async function onLearningPermission(event) {
    try {
      const granted = await controller.requestLearningPermission(event, { read: true, write: false });
      const candidates = await controller.listLearningCandidates({ limit: 10 });
      setStatus(permissionStatus,
        "Learning Read स्वीकृत: " + (granted.join(", ") || "कोई नहीं") +
        " · अभिलेख: " + candidates.total);
    } catch (error) {
      setStatus(permissionStatus,
        "Learning अनुमति/अभिलेख उपलब्ध नहीं: " + (error && error.message || String(error)), true);
    }
  }

  async function onAutomaticLearningToggle(event) {
    if (disposed || busy) return;
    automaticLearningToggle.disabled = true;
    try {
      const current = controller.learning.diagnostics();
      if (current.automaticExperienceLearning === "active") {
        await controller.disableAutomaticLearning();
        await controller.flushAutomaticLearning();
        setStatus(permissionStatus,
          "स्वचालित Learning बंद है। आगे के Core Task परिणाम संग्रहित नहीं होंगे।");
      } else {
        await controller.enableAutomaticLearning(event);
        setStatus(permissionStatus,
          "स्वचालित Learning चालू है। स्थानीय Memory Read/Write अनुमति इसी Browser Session के लिए मिली है।");
      }
      await refreshStatus();
    } catch (error) {
      setStatus(automaticLearningStatus,
        "स्वचालित Learning चालू/बंद नहीं हुई: " +
        (error && error.message || String(error)), true);
      setStatus(permissionStatus,
        "अनुमति या प्रक्रिया पूरी नहीं हुई: " +
        (error && error.message || String(error)), true);
    } finally {
      automaticLearningToggle.disabled = disposed;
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
  listen(clearButton, "click", onClearConversation);
  listen(appActions, "click", onRouteClick);
  listen(refreshButton, "click", refreshStatus);
  listen(memoryReadButton, "click", event => { void onMemoryPermission(event, "read"); });
  listen(memoryWriteButton, "click", event => { void onMemoryPermission(event, "write"); });
  listen(knowledgeReadButton, "click", onKnowledgePermission);
  listen(learningReadButton, "click", onLearningPermission);
  listen(automaticLearningToggle, "click", onAutomaticLearningToggle);
  listen(saveConversationButton, "click", onSaveConversation);
  listen(input, "keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else sendButton.click();
    }
  });

  try {
    const result = await controller.initialize();
    setStatus(status,
      "Main Brain तैयार: " + result.state +
      " · Model-free Symbolic Reasoning सक्रिय · Neural Model अनुपलब्ध, पर समर्थित स्थानीय कार्य इसके बिना चलते हैं।");
    setStatus(chatStatus, "स्थानीय इंजन तैयार है। प्रश्न भेजें।");
  } catch (error) {
    setStatus(status,
      "Foundation Degraded: " + (error && error.message || String(error)) +
      "। सीमित सुरक्षित नियम-आधारित उत्तर उपलब्ध रहेंगे।",
      true);
    setStatus(chatStatus, "कुछ App/Memory/Knowledge कार्य Foundation के बिना उपलब्ध नहीं होंगे।", true);
  }
  await refreshStatus();

  return Object.freeze({
    async onShow() {
      if (!disposed) await refreshStatus();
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

export async function selfTest() {
  const checks = [];
  const check = (id, passed, message = "") => checks.push({ id, passed: Boolean(passed), ...(message ? { message: String(message).slice(0, 1800) } : {}) });
  try {
    check("version-declared", MAIN_BRAIN_PAGE_VERSION_PART2 === "1.3.0");
    check("central-reasoning-engine-contract-imported",
      typeof createBrainReasoningEnginePart2 === "function" &&
      BRAIN_REASONING_ENGINE_ID_PART2 === "brain.reasoning.analyze");
    check("central-task-planner-contract-imported",
      typeof createBrainTaskPlannerPart2 === "function");
    check("controlled-learning-engine-contract-imported",
      typeof createBrainLearningEnginePart2 === "function");
    check("deterministic-mode-declared", MAIN_BRAIN_ENGINE_MODE_PART2 === "deterministic-symbolic-local");
    check("greeting-intent", classifyRequest("नमस्कार").intent === "greeting");
    check("help-intent", classifyRequest("आप क्या कर सकते हैं?").intent === "help");
    check("app-status-intent", classifyRequest("ऐप की स्थिति जाँचिए").intent === "app-status");
    check("tts-navigation-intent", classifyRequest("TTS खोलें").route === "jump-text");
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
    const plan = buildPlan(classifyRequest("2 + 2"));
    check("degraded-fallback-plan-produces-ordered-steps",
      validatePlan(plan) === true && plan.steps.length > 0);

    const reasoningNavigation = {
      schema: "swar-sadhika.brain-reasoning-result",
      intent: "navigate",
      status: "dispatch-required",
      decision: {
        kind: "dispatch",
        requiredSkill: "main-brain.app-navigation",
        skillInput: { route: "jump-text" }
      }
    };
    const navigationRequest = buildPlannerRequest("TTS खोलें", reasoningNavigation);
    check("planner-request-binds-validated-reasoning-and-navigation-skill",
      navigationRequest.tasks.length === 2 &&
      navigationRequest.tasks[0].selectedModule === BRAIN_REASONING_ENGINE_ID_PART2 &&
      navigationRequest.tasks[1].selectedModule === "main-brain.app-navigation" &&
      navigationRequest.tasks[1].dependsOn[0] === "task.reasoning");

    const reasoningMemory = {
      schema: "swar-sadhika.brain-reasoning-result",
      intent: "memory-search",
      status: "dispatch-required",
      decision: {
        kind: "dispatch",
        requiredSkill: "main-brain.memory-search",
        skillInput: { query: "पिछली बातचीत", limit: 5 }
      }
    };
    const memoryRequest = buildPlannerRequest("मेरी स्मृति खोजें", reasoningMemory);
    check("planner-request-carries-exact-memory-capability",
      memoryRequest.tasks[1].requiredCapabilities.length === 1 &&
      memoryRequest.tasks[1].requiredCapabilities[0] === "memory.read");

    const reasoningUnsupported = {
      schema: "swar-sadhika.brain-reasoning-result",
      intent: "unsupported",
      status: "unsupported",
      decision: { kind: "unsupported", requiredSkill: null, skillInput: null }
    };
    const unsupportedRequest = buildPlannerRequest("अज्ञात प्रश्न", reasoningUnsupported);
    check("unsupported-plan-proposes-permission-gated-knowledge-search",
      unsupportedRequest.tasks.length === 2 &&
      unsupportedRequest.tasks[1].selectedModule === "main-brain.knowledge-search" &&
      unsupportedRequest.tasks[1].requiredCapabilities[0] === "knowledge.read");

    const displayPlan = toDisplayPlannerPlan({
      schema: "swar-sadhika.task-plan",
      state: "PLANNED",
      executionAllowed: false,
      normalizedIntent: "navigate",
      tasks: [
        { order: 1, title: "तर्क सत्यापित करें" },
        { order: 2, title: "पेज खोलें" }
      ]
    });
    check("planner-dag-converts-to-verified-page-plan",
      displayPlan.steps.length === 2 &&
      displayPlan.steps[1].order === 2 &&
      displayPlan.steps[1].description === "पेज खोलें");

    let unknownDispatchRejected = false;
    try {
      buildPlannerRequest("अज्ञात", {
        ...reasoningNavigation,
        decision: { kind: "dispatch", requiredSkill: "external.command", skillInput: {} }
      });
    } catch (_) { unknownDispatchRejected = true; }
    check("planner-rejects-unallowlisted-dispatch-skill", unknownDispatchRejected);

    let untrustedPlannerOutputRejected = false;
    try {
      toDisplayPlannerPlan({
        schema: "swar-sadhika.task-plan",
        state: "PLANNED",
        executionAllowed: true,
        normalizedIntent: "navigate",
        tasks: [{ order: 1, title: "execute external action" }]
      });
    } catch (_) { untrustedPlannerOutputRejected = true; }
    check("page-rejects-planner-output-that-claims-execution-authority",
      untrustedPlannerOutputRejected);

    try {
      const runtime = await runMainBrainMountedRuntimeIntegrationTestPart2();
      for (const item of runtime.checks) {
        check(item.id, item.passed, item.detail || "");
      }
      check("mounted-runtime-integration-suite-passed",
        runtime.status === "PASSED" && runtime.failed === 0,
        runtime.passed + "/" + runtime.total + " runtime assertions passed.");
    } catch (runtimeError) {
      check("mounted-runtime-integration-suite-passed", false,
        runtimeError && runtimeError.stack ? runtimeError.stack : String(runtimeError));
    }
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


/*
 * Mounted runtime integration fixture.
 *
 * It executes the real exported mount(), controller, Core, Memory/Knowledge,
 * Reasoning, Planner and Learning modules. Only the Page Loader bridge, DOM
 * surface and persistence adapter are deterministic test doubles. No user
 * data, production database, remote service or network connection is touched.
 */
function createMainBrainRuntimeTestStoragePart2() {
  const records = new Map();
  const metadata = new Map();
  const events = [];
  let disposed = false;
  const assertActive = () => {
    if (disposed) throw new Error("Runtime test storage is disposed.");
  };
  const storage = {
    async getRecord(id) {
      assertActive();
      return records.get(String(id)) || null;
    },
    async putRecord(record) {
      assertActive();
      records.set(String(record.id), record);
      return record;
    },
    async deleteRecord(id) {
      assertActive();
      return records.delete(String(id));
    },
    async listRecords(options = {}) {
      assertActive();
      const limit = Number.isInteger(options.limit) ? options.limit : 100;
      return [...records.values()].slice(0, Math.max(0, limit));
    },
    async getMetadata(key) {
      assertActive();
      return metadata.has(String(key)) ? metadata.get(String(key)) : null;
    },
    async putMetadata(key, value) {
      assertActive();
      metadata.set(String(key), value);
      return true;
    },
    async appendEvent(event) {
      assertActive();
      events.push(event);
      return event;
    },
    async listEvents(options = {}) {
      assertActive();
      const limit = Number.isInteger(options.limit) ? options.limit : 100;
      return events.slice(-Math.max(0, limit));
    },
    async diagnostics() {
      assertActive();
      return {
        backend: "runtime-test-memory",
        persistent: false,
        durability: "test-only-volatile",
        persistenceGranted: false,
        persistenceSupported: false,
        quotaWarning: false
      };
    },
    async requestPersistentStorage() {
      assertActive();
      return false;
    },
    async exportBackup() {
      assertActive();
      return { format: "runtime-test-only", records: [...records.values()] };
    },
    async importBackup() {
      assertActive();
      return { imported: 0, testOnly: true };
    },
    async restoreBackup() {
      assertActive();
      return { restored: false, testOnly: true };
    },
    async dispose() {
      disposed = true;
      return true;
    }
  };
  return {
    storage,
    storageFactory: async () => storage,
    isDisposed: () => disposed
  };
}

class MainBrainRuntimeTestClassListPart2 {
  constructor(element) {
    this.element = element;
  }
  toggle(name, force) {
    const current = new Set(String(this.element.className || "").split(/\s+/u).filter(Boolean));
    const enabled = force === undefined ? !current.has(name) : Boolean(force);
    if (enabled) current.add(name);
    else current.delete(name);
    this.element._className = [...current].join(" ");
    return enabled;
  }
  add(name) { this.toggle(name, true); }
  remove(name) { this.toggle(name, false); }
  contains(name) {
    return String(this.element.className || "").split(/\s+/u).includes(name);
  }
}

class MainBrainRuntimeTestElementPart2 {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || "div").toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.children = [];
    this.attributes = new Map();
    this.dataset = Object.create(null);
    this.listeners = new Map();
    this._text = "";
    this._className = "";
    this.classList = new MainBrainRuntimeTestClassListPart2(this);
    this.value = "";
    this.disabled = false;
    this.hidden = false;
    this.type = "";
  }
  set className(value) { this._className = String(value || ""); }
  get className() { return this._className; }
  set textContent(value) {
    this.children.forEach(child => { child.parentNode = null; });
    this.children = [];
    this._text = String(value == null ? "" : value);
  }
  get textContent() {
    return this._text + this.children.map(child => child.textContent).join("");
  }
  appendChild(child) {
    if (!child || typeof child !== "object") throw new TypeError("DOM child must be an object.");
    if (child.parentNode && typeof child.parentNode.removeChild === "function") {
      child.parentNode.removeChild(child);
    }
    this._text = "";
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...nodes) {
    for (const node of nodes) {
      this.appendChild(typeof node === "string"
        ? this.ownerDocument.createTextNode(node)
        : node);
    }
  }
  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error("Child is not attached to this test node.");
    this.children.splice(index, 1);
    child.parentNode = null;
    return child;
  }
  replaceChildren(...nodes) {
    this.children.forEach(child => { child.parentNode = null; });
    this.children = [];
    this._text = "";
    this.append(...nodes);
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  setAttribute(name, value) {
    this.attributes.set(String(name), String(value));
  }
  getAttribute(name) {
    return this.attributes.has(String(name)) ? this.attributes.get(String(name)) : null;
  }
  addEventListener(type, callback, options = {}) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add({ callback, once: Boolean(options && options.once) });
  }
  removeEventListener(type, callback) {
    const entries = this.listeners.get(type);
    if (!entries) return;
    for (const entry of entries) {
      if (entry.callback === callback) entries.delete(entry);
    }
  }
  async dispatchEvent(event) {
    const value = event || {};
    if (!value.target) value.target = this;
    const entries = [...(this.listeners.get(value.type) || [])];
    const pending = [];
    for (const entry of entries) {
      pending.push(entry.callback.call(this, value));
      if (entry.once) this.listeners.get(value.type).delete(entry);
    }
    await Promise.all(pending.map(item => Promise.resolve(item)));
    return true;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  querySelectorAll(selector) {
    const found = [];
    const matches = node => {
      if (selector.startsWith(".")) return node.classList.contains(selector.slice(1));
      if (selector === "button[data-route]") return node.tagName === "BUTTON" && Boolean(node.dataset.route);
      return node.tagName.toLowerCase() === selector.toLowerCase();
    };
    const visit = node => {
      for (const child of node.children) {
        if (matches(child)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }
  contains(candidate) {
    let current = candidate;
    while (current) {
      if (current === this) return true;
      current = current.parentNode;
    }
    return false;
  }
  closest(selector) {
    let current = this;
    while (current) {
      const matches = selector === "button[data-route]"
        ? current.tagName === "BUTTON" && Boolean(current.dataset.route)
        : selector.startsWith(".") && current.classList.contains(selector.slice(1));
      if (matches) return current;
      current = current.parentNode;
    }
    return null;
  }
  scrollIntoView() {}
  focus() {}
  requestSubmit() {
    return this.dispatchEvent({
      type: "submit",
      target: this,
      preventDefault() {}
    });
  }
}

function createMainBrainRuntimeTestDocumentPart2(host) {
  const document = {
    defaultView: host,
    createElement(tagName) {
      return new MainBrainRuntimeTestElementPart2(tagName, document);
    },
    createTextNode(text) {
      const node = new MainBrainRuntimeTestElementPart2("#text", document);
      node.textContent = text;
      return node;
    }
  };
  return document;
}

function createMainBrainRuntimeTestAppPart2() {
  const shared = new Map();
  const listeners = new Map();
  const navigations = [];
  const events = [];
  const state = {
    get(key) { return shared.get(key); },
    set(key, value) { shared.set(key, value); return value; },
    delete(key) { return shared.delete(key); }
  };
  return {
    state,
    navigations,
    events,
    emit(name, detail) {
      events.push({ name, detail });
      for (const callback of [...(listeners.get(name) || [])]) callback(detail);
    },
    on(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
      return () => listeners.get(name).delete(callback);
    },
    async navigate(route) {
      navigations.push(route);
      return { route };
    }
  };
}

async function runMainBrainMountedRuntimeIntegrationTestPart2() {
  const checks = [];
  const check = (id, passed, detail = "") => {
    checks.push({ id, passed: Boolean(passed), ...(detail ? { detail } : {}) });
  };
  const storageFixture = createMainBrainRuntimeTestStoragePart2();
  const app = createMainBrainRuntimeTestAppPart2();
  const hostListeners = new Map();
  let permissionConfirmation = false;
  class RuntimeEvent {
    constructor(type) { this.type = type; this.target = null; this.isTrusted = false; }
  }
  const host = Object.create(globalThis);
  // Object.create(globalThis) preserves inherited accessors. In Node.js 24,
  // globalThis.crypto is getter-only, so assignment throws in strict modules.
  // Define the test host's native APIs as own properties instead; this keeps
  // receiver-sensitive methods (for example crypto.randomUUID) correctly bound.
  Object.defineProperties(host, {
    crypto: { configurable: true, enumerable: true, writable: true, value: globalThis.crypto },
    Date: { configurable: true, enumerable: true, writable: true, value: Date },
    AbortController: { configurable: true, enumerable: true, writable: true, value: AbortController },
    Event: { configurable: true, enumerable: true, writable: true, value: RuntimeEvent },
    window: { configurable: true, enumerable: true, writable: true, value: {
      confirm: () => permissionConfirmation
    } }
  });
  host.addEventListener = (type, callback, options = {}) => {
    if (!hostListeners.has(type)) hostListeners.set(type, new Set());
    hostListeners.get(type).add({ callback, once: Boolean(options && options.once) });
  };
  host.removeEventListener = (type, callback) => {
    const entries = hostListeners.get(type);
    if (!entries) return;
    for (const entry of entries) {
      if (entry.callback === callback) entries.delete(entry);
    }
  };
  host.dispatchEvent = async event => {
    const entries = [...(hostListeners.get(event.type) || [])];
    for (const entry of entries) {
      entry.callback.call(host, event);
      if (entry.once) hostListeners.get(event.type).delete(entry);
    }
    await Promise.resolve();
    return true;
  };

  const document = createMainBrainRuntimeTestDocumentPart2(host);
  const root = document.createElement("main");
  const context = {
    root,
    document,
    app,
    navigate: route => app.navigate(route),
    [MAIN_BRAIN_RUNTIME_TEST_HOOK_PART2]: {
      enabled: true,
      storageFactory: storageFixture.storageFactory
    }
  };
  let mounted = null;
  let controller = null;

  try {
    mounted = await mount(context);
    controller = app.state.get(CONTROLLER_KEY) || null;
    const controllerStatus = controller ? await controller.getStatus() : null;
    check("runtime-mounted-page-creates-shared-controller",
      Boolean(mounted && controller && mounted.getStatus().localOnly === true));
    check("runtime-initializes-core-memory-knowledge-reasoning-planner-learning",
      Boolean(controllerStatus && controllerStatus.state === "ready" &&
        controllerStatus.core && controllerStatus.core.state === "ready" &&
        controllerStatus.memory && controllerStatus.memory.state === "ready" &&
        controllerStatus.knowledge && controllerStatus.knowledge.state === "ready" &&
        controllerStatus.reasoning && controllerStatus.reasoning.state === "ready" &&
        controllerStatus.planner && controllerStatus.planner.state === "ready" &&
        controllerStatus.learning && controllerStatus.learning.state === "ready"));
    check("runtime-uses-isolated-local-test-storage",
      Boolean(controllerStatus && controllerStatus.foundation &&
        controllerStatus.foundation.storage &&
        controllerStatus.foundation.storage.backend === "runtime-test-memory" &&
        controllerStatus.foundation.localOnly === true));
    check("runtime-emits-main-brain-ready-event",
      app.events.some(item => item.name === "brain:main-ready"));

    const input = root.querySelector(".main-brain-input");
    const form = root.querySelector(".main-brain-form");
    const chat = root.querySelector(".main-brain-chat");
    check("runtime-mount-renders-chat-form-and-input",
      Boolean(input && form && chat && root.querySelector(".main-brain-status-grid")));
    if (input && form && chat) {
      const submitControl = form.querySelector("button");
      const waitForUiIdle = async () => {
        // UI listeners intentionally fire-and-forget async handlers; wait until
        // their real submit handler has restored the submit control.
        for (let attempt = 0; attempt < 100; attempt += 1) {
          if (submitControl && !submitControl.disabled) return true;
          await new Promise(resolve => setTimeout(resolve, 0));
        }
        return Boolean(submitControl && !submitControl.disabled);
      };
      input.value = "नमस्कार";
      await form.dispatchEvent({
        type: "submit",
        target: form,
        preventDefault() {}
      });
      await waitForUiIdle();
      check("runtime-ui-submit-traverses-reasoning-and-task-planner",
        chat.textContent.includes("नमस्कार") &&
        chat.children.some(node => node.classList.contains("brain") &&
          node.textContent.length > 0) &&
        controllerStatus.planner.planning !== "unavailable");

      input.value = "ऐप की स्थिति जाँचिए";
      await form.dispatchEvent({
        type: "submit",
        target: form,
        preventDefault() {}
      });
      await waitForUiIdle();
      const statusChat = chat.textContent.slice(-1800);
      check("runtime-ui-status-request-dispatches-through-central-core",
        statusChat.includes("Main App Foundation: ready") &&
        controller.core.getStatus().moduleCount >= 4,
        "Core modules=" + controller.core.getStatus().moduleCount + "; chat tail=" + statusChat);

      input.value = "TTS खोलें";
      await form.dispatchEvent({
        type: "submit",
        target: form,
        preventDefault() {}
      });
      await waitForUiIdle();
      const navigationChat = chat.textContent.slice(-1800);
      check("runtime-ui-navigation-reaches-main-app-bridge",
        app.navigations.includes("jump-text") &&
        navigationChat.includes("पाठ / TTS"),
        "navigations=" + app.navigations.join(",") + "; chat tail=" + navigationChat);

      input.value = "मेरी स्मृति खोजें";
      await form.dispatchEvent({
        type: "submit",
        target: form,
        preventDefault() {}
      });
      await waitForUiIdle();
      const memoryBeforeConsent = chat.textContent.slice(-1800);
      check("runtime-memory-search-remains-default-deny-before-learning-consent",
        memoryBeforeConsent.includes("स्मृति पढ़ने की अनुमति") &&
        !controller.integration.securityDiagnostics().grantedCapabilities.includes("memory.read"),
        "chat tail=" + memoryBeforeConsent);

      const automaticPanel = root.querySelector(".main-brain-learning-panel");
      const automaticToggle = automaticPanel && automaticPanel.children[3] &&
        automaticPanel.children[3].children[0];
      const automaticStatus = automaticPanel && automaticPanel.children[1];
      const automaticCount = automaticPanel && automaticPanel.children[2];
      const automaticPanelDiagnostic = automaticPanel
        ? "children=" + automaticPanel.children.length +
          "; button=" + (automaticToggle && automaticToggle.textContent) +
          "; status=" + (automaticStatus && automaticStatus.textContent) +
          "; count=" + (automaticCount && automaticCount.textContent)
        : "automatic panel missing";
      check("runtime-automatic-learning-panel-renders-default-off",
        Boolean(automaticToggle && automaticStatus && automaticCount) &&
        automaticToggle.textContent === "स्वचालित सीखना चालू करें" &&
        automaticStatus.textContent.includes("बंद"),
        automaticPanelDiagnostic);

      if (automaticToggle) {
        const deniedClick = new RuntimeEvent("click");
        deniedClick.isTrusted = true;
        await automaticToggle.dispatchEvent(deniedClick);
        check("runtime-automatic-learning-requires-explicit-permission-confirmation",
          controller.learning.diagnostics().automaticExperienceLearning === "disabled" &&
          automaticToggle.textContent === "स्वचालित सीखना चालू करें");

        permissionConfirmation = true;
        const enabledClick = new RuntimeEvent("click");
        enabledClick.isTrusted = true;
        await automaticToggle.dispatchEvent(enabledClick);
        check("runtime-automatic-learning-enables-through-main-app-ui-and-consent",
          controller.learning.diagnostics().automaticExperienceLearning === "active" &&
          automaticToggle.textContent === "स्वचालित सीखना बंद करें");

        await controller.core.runTask("main-brain.app-status", {}, {});
        await controller.flushAutomaticLearning();
        await mounted.onShow();
        check("runtime-automatic-learning-counts-persisted-core-outcomes",
          automaticCount.textContent.includes("संचित अनुभव: 1") &&
          (await controller.listAutomaticObservations({ limit: 10 })).total === 1);

        const disabledClick = new RuntimeEvent("click");
        disabledClick.isTrusted = true;
        await automaticToggle.dispatchEvent(disabledClick);
        check("runtime-automatic-learning-stops-collection-from-main-app-ui",
          controller.learning.diagnostics().automaticExperienceLearning === "disabled" &&
          automaticToggle.textContent === "स्वचालित सीखना चालू करें");
      }

      input.value = "मेरी स्मृति खोजें";
      await form.dispatchEvent({
        type: "submit",
        target: form,
        preventDefault() {}
      });
      await waitForUiIdle();
      const memoryChat = chat.children.length
        ? chat.children[chat.children.length - 1].textContent
        : "";
      check("runtime-memory-search-uses-explicit-grant-after-learning-consent",
        !memoryChat.includes("स्मृति पढ़ने की अनुमति") &&
        controller.integration.securityDiagnostics().grantedCapabilities.includes("memory.read") &&
        controllerStatus.core.localOnly === true,
        "chat tail=" + memoryChat);

      input.value = "मुझे क्वांटम फील्ड थ्योरी समझाइए";
      await form.dispatchEvent({
        type: "submit",
        target: form,
        preventDefault() {}
      });
      await waitForUiIdle();
      const knowledgeChat = chat.textContent.slice(-1800);
      check("runtime-unsupported-request-does-not-bypass-knowledge-permission",
        knowledgeChat.includes("स्थानीय ज्ञान पढ़ने की अनुमति"),
        "chat tail=" + knowledgeChat);
    } else {
      check("runtime-ui-submit-traverses-reasoning-and-task-planner", false, "Chat form/input missing.");
      check("runtime-ui-status-request-dispatches-through-central-core", false, "Chat form/input missing.");
      check("runtime-ui-navigation-reaches-main-app-bridge", false, "Chat form/input missing.");
      check("runtime-memory-search-remains-default-deny", false, "Chat form/input missing.");
      check("runtime-unsupported-request-does-not-bypass-knowledge-permission", false, "Chat form/input missing.");
    }
  } catch (error) {
    check("runtime-mounted-integration-executes-without-unexpected-error", false,
      error && error.stack ? error.stack : String(error));
  } finally {
    if (mounted) {
      try { await mounted.unmount(); } catch (_) {}
    }
    if (controller) {
      try { await controller.dispose(); } catch (_) {}
    }
  }

  const finalControllerStatus = controller ? await controller.getStatus() : null;
  check("runtime-disposes-controller-and-isolated-storage",
    Boolean(controller && finalControllerStatus && finalControllerStatus.state === "disposed" &&
      storageFixture.isDisposed() &&
      app.state.get(CONTROLLER_KEY) === undefined),
    "controllerState=" + (finalControllerStatus && finalControllerStatus.state) +
      "; storageDisposed=" + storageFixture.isDisposed() +
      "; sharedStateCleared=" + (app.state.get(CONTROLLER_KEY) === undefined));
  return Object.freeze({
    status: checks.every(item => item.passed) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
    checks: Object.freeze(checks.map(item => Object.freeze(item)))
  });
}
