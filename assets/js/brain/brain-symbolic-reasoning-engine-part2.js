/* Swar-Sadhika — Symbolic Reasoning Engine Part 2.
 * Deterministic, local-only reasoning foundation. It deliberately does not claim
 * to be a trained neural language model or a general-purpose LLM.
 *
 * Responsibilities:
 * - validate and normalize bounded Hindi/English user input;
 * - classify a conservative set of explicit intents;
 * - run safe arithmetic through a parser (never eval / Function);
 * - keep facts, assumptions, evidence and confidence separate;
 * - recommend allowlisted Core skills for App actions and protected searches;
 * - expose a Core-compatible built-in skill descriptor and direct self-tests.
 *
 * Task ordering/dependency planning belongs to the separate Task Planner.
 * Memory, Knowledge, App navigation and permissions remain owned by their
 * existing engines and the Central Brain Core.
 */

export const BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2 = "1.1.0";
export const BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2 = "main-brain.symbolic-reasoning";
export const BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2 = "deterministic-symbolic-local";

const MAX_INPUT_LENGTH = 8000;
const MAX_NORMALIZED_LENGTH = 8000;
const MAX_EXPRESSION_LENGTH = 160;
const MAX_TOKENS = 120;
const MAX_PARSE_DEPTH = 64;
const MAX_ABSOLUTE_RESULT = 1e15;
const MAX_EXPONENT = 100;
const MAX_EVIDENCE_ITEMS = 12;
const MAX_FACT_ITEMS = 20;

const NAVIGATION_ROUTES = Object.freeze([
  Object.freeze({ id: "index", label: "मीडिया इंडेक्स", terms: ["मीडिया इंडेक्स", "इंडेक्स पैनल", "फोटो", "वीडियो संग्रह"] }),
  Object.freeze({ id: "jump-text", label: "पाठ / TTS", terms: ["पाठ / tts", "पाठ", "टीटीएस", "tts", "वाचन", "text to speech"] }),
  Object.freeze({ id: "nano-brain", label: "नैनो ब्रेन", terms: ["नैनो ब्रेन", "nano brain"] }),
  Object.freeze({ id: "nano-server", label: "नैनो सर्वर", terms: ["नैनो सर्वर", "nano server"] }),
  Object.freeze({ id: "avatar", label: "अवतार", terms: ["अवतार", "avatar"] }),
  Object.freeze({ id: "video", label: "वीडियो क्लिप", terms: ["वीडियो क्लिप", "video clip"] }),
  Object.freeze({ id: "diagnostics", label: "फाइल जाँच", terms: ["फाइल जाँच", "डायग्नोस्टिक", "diagnostics"] }),
  Object.freeze({ id: "main-brain", label: "मुख्य दिमाग", terms: ["मुख्य दिमाग", "main brain"] })
]);

const ROUTE_IDS = new Set(NAVIGATION_ROUTES.map(item => item.id));
const NAVIGATION_VERB = /(?:खोल(?:ो|ें)?|जाओ|जाइ(?:ए|ये)|जाएँ|दिखा(?:ओ|इए|एँ)?|ले चलो|open|go\s+to|show|navigate)/iu;
const GREETING_PATTERN = /^(?:नमस्ते|नमस्कार|प्रणाम|हैलो|हेलो|hello|hi|hey|जय\s+श्री\s+राम|हर\s+हर\s+महादेव)[!,. \u0964।\s]*$/iu;
const HELP_PATTERN = /(?:क्या\s+कर\s+सकते|क्या\s+करोगे|मदद|सहायता|क्षमताएँ|capabilities|what\s+can\s+you\s+do|help)/iu;
const IDENTITY_PATTERN = /(?:तुम\s+कौन|आप\s+कौन|अपना\s+परिचय|who\s+are\s+you|your\s+identity)/iu;
const STATUS_PATTERN = /(?:ऐप|app|ब्रेन|दिमाग|सिस्टम|system).{0,32}(?:स्थिति|स्टेटस|जाँच|check|status)|(?:स्थिति|स्टेटस|जाँच).{0,32}(?:ऐप|app|ब्रेन|दिमाग|सिस्टम|system)/iu;
const MEMORY_PATTERN = /(?:मेरी\s+)?(?:स्मृति|याददाश्त|यादें|पहले\s+की\s+बात|पिछली\s+बातचीत|memory|remembered)/iu;
const KNOWLEDGE_PATTERN = /(?:ज्ञानकोश|स्थानीय\s+ज्ञान|संग्रह\s+में\s+खोज|ज्ञान\s+में\s+खोज|स्वीकृत\s+ज्ञान|verified\s+knowledge|knowledge\s+search)/iu;
const DATE_TIME_PATTERN = /(?:अभी\s+समय|वर्तमान\s+समय|कितने\s+बजे|आज\s+की\s+तारीख|आज\s+कौन\s+सी\s+तारीख|आज\s+का\s+दिन|current\s+time|what\s+time|today'?s\s+date|current\s+date)/iu;
const DOMAIN_KNOWLEDGE_PATTERN = /(?:संस्कृत|वैदिक|वेद|मंत्र|श्लोक|स्तोत्र|शिव|उच्चारण|व्याकरण|धर्म)/iu;
const QUESTION_PATTERN = /(?:क्या|कौन|कैसे|कब|क्यों|अर्थ|बताइ|समझाइ|खोज|जानना|what|why|how|explain|meaning)/iu;

const HINDI_NUMBER_WORDS = Object.freeze({
  "शून्य": "0", "सिफर": "0",
  "एक": "1", "दो": "2", "तीन": "3", "चार": "4", "पाँच": "5", "पांच": "5",
  "छह": "6", "छः": "6", "सात": "7", "आठ": "8", "नौ": "9", "दस": "10",
  "ग्यारह": "11", "बारह": "12", "तेरह": "13", "चौदह": "14", "पंद्रह": "15",
  "पन्द्रह": "15", "सोलह": "16", "सत्रह": "17", "अठारह": "18", "उन्नीस": "19",
  "बीस": "20", "पच्चीस": "25", "तीस": "30", "चालीस": "40", "पचास": "50",
  "साठ": "60", "सत्तर": "70", "अस्सी": "80", "नब्बे": "90", "सौ": "100"
});

const INTENT_SKILLS = Object.freeze({
  "app-status": "main-brain.app-status",
  "navigate": "main-brain.app-navigation",
  "memory-search": "main-brain.memory-search",
  "knowledge-search": "main-brain.knowledge-search",
  "singing-prepare": "brain-speech-singing.prepare"
});

const INTENT_RULES = Object.freeze({
  "greeting": "rule.greeting.exact",
  "help": "rule.help.explicit",
  "identity": "rule.identity.explicit",
  "date-time": "rule.datetime.explicit",
  "app-status": "rule.app-status.explicit",
  "navigate": "rule.navigation.allowlisted",
  "calculate": "rule.arithmetic.safe-parser",
  "memory-search": "rule.memory.explicit",
  "knowledge-search": "rule.knowledge.explicit",
  "singing-prepare": "rule.singing.prepare.explicit",
  "unsupported": "rule.fallback.no-guessing",
  "empty": "rule.input.empty"
});

export class BrainSymbolicReasoningErrorPart2 extends Error {
  constructor(message, code = "BRAIN_SYMBOLIC_REASONING_ERROR", options = {}) {
    super(message);
    this.name = "BrainSymbolicReasoningErrorPart2";
    this.code = code;
    this.retryable = options.retryable === true;
    if (options.details !== undefined) this.details = options.details;
    if (options.cause) this.cause = options.cause;
  }
}

function fail(message, code, options = {}) {
  throw new BrainSymbolicReasoningErrorPart2(message, code, options);
}

function freezeRecord(value) {
  return Object.freeze(value);
}

function safeText(value, maximum = MAX_INPUT_LENGTH) {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").replace(/\u0000/gu, "").trim().slice(0, maximum);
}

function normalizeText(value) {
  return safeText(value).replace(/\s+/gu, " ").toLocaleLowerCase("hi-IN");
}

function extractSingingPreparationText(rawText) {
  const source = safeText(rawText, MAX_INPUT_LENGTH);
  const match = source.match(/^(?:कृपया\s*)?(?:गायन(?:\s+की)?\s+योजना(?:\s+(?:बनाइए|बनाएं|तैयार\s+करें))?|prepare\s+singing\s+plan)\s*[:：-]\s*([\s\S]*)$/iu);
  if (!match) return null;
  const requestedText = safeText(match[1] || "", MAX_INPUT_LENGTH);
  return requestedText || null;
}

function normalizeHindiDigits(value) {
  const digits = "०१२३४५६७८९";
  return String(value).replace(/[०-९]/gu, character => String(digits.indexOf(character)));
}

function makeEvidence(ruleId, statement, confidence = 1, kind = "deterministic-rule") {
  return freezeRecord({
    kind,
    ruleId: safeText(ruleId, 120),
    statement: safeText(statement, 500),
    confidence: Math.max(0, Math.min(1, Number(confidence) || 0))
  });
}

function makeFact(id, value, source, confidence = 1) {
  return freezeRecord({
    id: safeText(id, 100),
    value: safeText(String(value), 1200),
    source: safeText(source, 100),
    confidence: Math.max(0, Math.min(1, Number(confidence) || 0))
  });
}

function findRoute(text) {
  if (!NAVIGATION_VERB.test(text)) return null;
  for (const route of NAVIGATION_ROUTES) {
    if (route.terms.some(term => text.includes(term.toLocaleLowerCase("hi-IN")))) {
      return route;
    }
  }
  return null;
}

function replaceHindiNumberWords(text) {
  let output = text;
  for (const [word, digit] of Object.entries(HINDI_NUMBER_WORDS)) {
    const expression = new RegExp("(^|[^\\p{L}])" + word + "(?=$|[^\\p{L}])", "giu");
    output = output.replace(expression, "$1" + digit);
  }
  return output;
}

export function extractBrainArithmeticExpressionPart2(rawText) {
  const original = safeText(rawText, MAX_EXPRESSION_LENGTH + 120);
  if (!original) return null;

  let source = normalizeHindiDigits(original);
  const wordOperation = /(?:जोड़|जोड़|प्लस|घटाओ|घटाएँ|घटाव|माइनस|गुणा|गुना|भाग|भागा|multiply|multiplied\s+by|divided\s+by|divide|plus|minus|subtract|times)/iu.test(source);
  const symbolOperation = /[+*/%^×÷]/u.test(source) || /-/u.test(source);
  if (!wordOperation && !symbolOperation) return null;

  source = source
    .replace(/[?？!！,，;；।\u0964]/gu, " ")
    .replace(/(?:कितना\s+होगा|कितना\s+है|का\s+उत्तर|का\s+हल|गणना\s+करो|calculate|solve|please|what\s+is|equals|बराबर)/giu, " ")
    .replace(/(?:जोड़ें|जोड़ो|जोड़|जोड़|प्लस|plus|add)/giu, "+")
    .replace(/(?:घटाएँ|घटाओ|घटाव|माइनस|minus|subtract)/giu, "-")
    .replace(/(?:गुणा\s+करें|गुणा|गुना|multiply|multiplied\s+by|times)/giu, "*")
    .replace(/(?:भाग\s+देने\s+पर|भाग|भागा|divided\s+by|divide)/giu, "/");

  source = replaceHindiNumberWords(source);
  source = source.replace(/×/gu, "*").replace(/÷/gu, "/").replace(/,/gu, "").trim();

  if (!source || source.length > MAX_EXPRESSION_LENGTH) return null;
  if (!/^[0-9\s().+\-*/%^]+$/u.test(source)) return null;
  if (!/[+\-*/%^]/u.test(source)) return null;
  return source;
}

function tokenizeArithmetic(source) {
  if (typeof source !== "string" || !source.trim() || source.length > MAX_EXPRESSION_LENGTH) {
    fail("गणितीय अभिव्यक्ति खाली या अनुमत सीमा से बड़ी है।", "INVALID_ARITHMETIC_INPUT");
  }
  const tokens = [];
  let offset = 0;

  while (offset < source.length) {
    const remainder = source.slice(offset);
    const whitespace = remainder.match(/^\s+/u);
    if (whitespace) {
      offset += whitespace[0].length;
      continue;
    }

    const number = remainder.match(/^(?:\d+(?:\.\d*)?|\.\d+)/u);
    if (number) {
      const value = Number(number[0]);
      if (!Number.isFinite(value)) fail("गणितीय संख्या अमान्य है।", "INVALID_ARITHMETIC_NUMBER");
      tokens.push(freezeRecord({ type: "number", value }));
      offset += number[0].length;
    } else {
      const operator = remainder[0];
      if (!"()+-*/%^".includes(operator)) {
        fail("गणना में असमर्थित चिह्न मिला।", "UNSUPPORTED_ARITHMETIC_TOKEN", {
          details: { offset }
        });
      }
      tokens.push(freezeRecord({ type: operator, value: operator }));
      offset += 1;
    }

    if (tokens.length > MAX_TOKENS) {
      fail("गणितीय अभिव्यक्ति में बहुत अधिक tokens हैं।", "ARITHMETIC_TOKEN_LIMIT");
    }
  }

  return tokens;
}

export function evaluateBrainArithmeticPart2(source) {
  const tokens = tokenizeArithmetic(source);
  let position = 0;
  let recursionDepth = 0;

  function enterDepth() {
    recursionDepth += 1;
    if (recursionDepth > MAX_PARSE_DEPTH) {
      fail("गणितीय अभिव्यक्ति बहुत अधिक nested है।", "ARITHMETIC_DEPTH_LIMIT");
    }
  }

  function leaveDepth() {
    recursionDepth -= 1;
  }

  function peek(type) {
    return position < tokens.length && tokens[position].type === type;
  }

  function take(type) {
    if (!peek(type)) {
      fail("गणितीय अभिव्यक्ति का क्रम अमान्य है।", "ARITHMETIC_SYNTAX_ERROR");
    }
    const token = tokens[position];
    position += 1;
    return token;
  }

  function guard(value) {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_ABSOLUTE_RESULT) {
      fail("परिणाम सुरक्षित संख्यात्मक सीमा से बाहर है।", "ARITHMETIC_RESULT_LIMIT");
    }
    return Object.is(value, -0) ? 0 : value;
  }

  function parsePrimary() {
    enterDepth();
    try {
      if (peek("number")) return take("number").value;
      if (peek("(")) {
        take("(");
        const value = parseAdditive();
        take(")");
        return value;
      }
      fail("संख्या या खुला कोष्ठक अपेक्षित है।", "ARITHMETIC_SYNTAX_ERROR");
    } finally {
      leaveDepth();
    }
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek("^")) {
      take("^");
      const exponent = parseUnary();
      if (Math.abs(exponent) > MAX_EXPONENT) {
        fail("घात की सीमा 100 है।", "ARITHMETIC_EXPONENT_LIMIT");
      }
      return guard(Math.pow(base, exponent));
    }
    return base;
  }

  function parseUnary() {
    enterDepth();
    try {
      if (peek("+")) {
        take("+");
        return parseUnary();
      }
      if (peek("-")) {
        take("-");
        return guard(-parseUnary());
      }
      return parsePower();
    } finally {
      leaveDepth();
    }
  }

  function parseMultiplicative() {
    let value = parseUnary();
    while (peek("*") || peek("/") || peek("%")) {
      const operator = tokens[position].type;
      position += 1;
      const right = parseUnary();
      if ((operator === "/" || operator === "%") && right === 0) {
        fail("शून्य से भाग या modulo परिभाषित नहीं है।", "ARITHMETIC_DIVISION_BY_ZERO");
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
      const operator = tokens[position].type;
      position += 1;
      const right = parseMultiplicative();
      value = guard(operator === "+" ? value + right : value - right);
    }
    return value;
  }

  const result = parseAdditive();
  if (position !== tokens.length) {
    fail("गणना में अतिरिक्त या असंगत चिह्न हैं।", "ARITHMETIC_TRAILING_TOKEN");
  }
  return guard(result);
}

function classifyNormalizedRequest(text) {
  if (!text) return { intent: "empty", confidence: 1, ruleId: INTENT_RULES.empty };
  if (GREETING_PATTERN.test(text)) return { intent: "greeting", confidence: 1, ruleId: INTENT_RULES.greeting };
  if (HELP_PATTERN.test(text)) return { intent: "help", confidence: 0.99, ruleId: INTENT_RULES.help };
  if (IDENTITY_PATTERN.test(text)) return { intent: "identity", confidence: 0.99, ruleId: INTENT_RULES.identity };
  if (DATE_TIME_PATTERN.test(text)) return { intent: "date-time", confidence: 0.98, ruleId: INTENT_RULES["date-time"] };
  if (STATUS_PATTERN.test(text)) return { intent: "app-status", confidence: 0.96, ruleId: INTENT_RULES["app-status"] };
  if (extractSingingPreparationText(text)) {
    return { intent: "singing-prepare", confidence: 0.99, ruleId: INTENT_RULES["singing-prepare"] };
  }

  const route = findRoute(text);
  if (route) {
    return {
      intent: "navigate",
      confidence: 0.98,
      ruleId: INTENT_RULES.navigate,
      route: route.id,
      routeLabel: route.label
    };
  }

  const arithmeticExpression = extractBrainArithmeticExpressionPart2(text);
  if (arithmeticExpression) {
    return {
      intent: "calculate",
      confidence: 0.97,
      ruleId: INTENT_RULES.calculate,
      expression: arithmeticExpression
    };
  }

  if (MEMORY_PATTERN.test(text)) {
    return { intent: "memory-search", confidence: 0.88, ruleId: INTENT_RULES["memory-search"] };
  }

  if (KNOWLEDGE_PATTERN.test(text) ||
      (DOMAIN_KNOWLEDGE_PATTERN.test(text) && QUESTION_PATTERN.test(text))) {
    return { intent: "knowledge-search", confidence: 0.78, ruleId: INTENT_RULES["knowledge-search"] };
  }

  return { intent: "unsupported", confidence: 0.25, ruleId: INTENT_RULES.unsupported };
}

export function classifyBrainIntentPart2(rawText) {
  const text = safeText(rawText);
  const normalized = normalizeText(text);
  const classified = classifyNormalizedRequest(normalized);
  return freezeRecord({
    intent: classified.intent,
    confidence: classified.confidence,
    ruleId: classified.ruleId,
    normalizedText: normalized.slice(0, MAX_NORMALIZED_LENGTH),
    ...(classified.route ? { route: classified.route, routeLabel: classified.routeLabel } : {}),
    ...(classified.expression ? { expression: classified.expression } : {})
  });
}

function formatNumber(value, host) {
  const intl = host && host.Intl ? host.Intl : Intl;
  if (intl && typeof intl.NumberFormat === "function") {
    return new intl.NumberFormat("hi-IN", { maximumFractionDigits: 10 }).format(value);
  }
  return String(value);
}

function buildDateTimeAnswer(host) {
  const DateConstructor = host && typeof host.Date === "function" ? host.Date : Date;
  const IntlObject = host && host.Intl ? host.Intl : Intl;
  const now = new DateConstructor();
  if (!Number.isFinite(now.getTime())) {
    fail("डिवाइस की स्थानीय तिथि और समय पढ़े नहीं जा सके।", "DEVICE_CLOCK_UNAVAILABLE", { retryable: true });
  }

  const date = IntlObject.DateTimeFormat("hi-IN", { dateStyle: "full" }).format(now);
  const time = IntlObject.DateTimeFormat("hi-IN", { timeStyle: "medium" }).format(now);
  let zone = "डिवाइस का स्थानीय समय-क्षेत्र";
  try {
    zone = IntlObject.DateTimeFormat().resolvedOptions().timeZone || zone;
  } catch (_) {}
  return "डिवाइस की स्थानीय तिथि: " + date + "। स्थानीय समय: " + time + "। समय-क्षेत्र: " + zone + "।";
}

function makeBaseFacts(text, classification) {
  const facts = [
    makeFact("input.length", String(text.length), "validated-user-input"),
    makeFact("intent.name", classification.intent, "deterministic-classifier"),
    makeFact("intent.rule", classification.ruleId, "deterministic-classifier")
  ];
  return facts.slice(0, MAX_FACT_ITEMS);
}

function makeResult({
  intent,
  status = "completed",
  answer = "",
  confidence = 1,
  facts = [],
  assumptions = [],
  evidence = [],
  requiredSkill = null,
  skillInput = null,
  route = null,
  calculation = null,
  normalizedInput = "",
  error = null
}) {
  const normalizedFacts = facts.slice(0, MAX_FACT_ITEMS).map(item => freezeRecord({
    id: safeText(item.id, 100),
    value: safeText(item.value, 1200),
    source: safeText(item.source, 100),
    confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0))
  }));
  const normalizedAssumptions = assumptions.slice(0, MAX_FACT_ITEMS).map(item => safeText(item, 500));
  const normalizedEvidence = evidence.slice(0, MAX_EVIDENCE_ITEMS).map(item => freezeRecord({
    kind: safeText(item.kind, 80),
    ruleId: safeText(item.ruleId, 120),
    statement: safeText(item.statement, 500),
    confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0))
  }));
  const confidenceValue = Math.max(0, Math.min(1, Number(confidence) || 0));

  return freezeRecord({
    schema: "swar-sadhika.brain-symbolic-reasoning-result",
    schemaVersion: 1,
    engine: BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2,
    version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
    mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
    intent,
    status,
    answer: safeText(answer, 12000),
    confidence: confidenceValue,
    facts: Object.freeze(normalizedFacts),
    assumptions: Object.freeze(normalizedAssumptions),
    evidence: Object.freeze(normalizedEvidence),
    requiredSkill,
    skillInput: skillInput === null ? null : freezeRecord({ ...skillInput }),
    route,
    calculation,
    normalizedInput: safeText(normalizedInput, MAX_NORMALIZED_LENGTH),
    error: error ? freezeRecord({
      code: safeText(error.code || "REASONING_ERROR", 100),
      message: safeText(error.message || String(error), 500),
      retryable: error.retryable === true
    }) : null
  });
}

function routeForIntent(classification, text) {
  if (classification.intent === "singing-prepare") {
    const requestedText = extractSingingPreparationText(text);
    if (!requestedText) {
      fail("गायन योजना के लिए स्पष्ट संस्कृत पाठ आवश्यक है।", "SINGING_PREPARATION_TEXT_REQUIRED");
    }
    return {
      requiredSkill: INTENT_SKILLS["singing-prepare"],
      skillInput: { text: requestedText },
      answer: "स्थानीय संस्कृत G2P और गायन-योजना Skill को भेजने के लिए स्पष्ट आदेश तैयार है; यह स्वयं Audio उत्पन्न नहीं करता।"
    };
  }
  if (classification.intent === "navigate") {
    const route = NAVIGATION_ROUTES.find(item => item.id === classification.route);
    if (!route || !ROUTE_IDS.has(route.id)) {
      fail("नेविगेशन Route स्वीकृत सूची में नहीं है।", "ROUTE_NOT_ALLOWED");
    }
    return {
      requiredSkill: INTENT_SKILLS.navigate,
      skillInput: { route: route.id },
      route: route.id,
      answer: "अनुरोधित पेज खोलने के लिए Main App के allowlisted Navigation Skill की आवश्यकता है।"
    };
  }
  if (classification.intent === "app-status") {
    return {
      requiredSkill: INTENT_SKILLS["app-status"],
      skillInput: {},
      answer: "वास्तविक स्थिति बताने के लिए Main App Diagnostics Skill चलाना आवश्यक है।"
    };
  }
  if (classification.intent === "memory-search") {
    const query = text.replace(/(?:मेरी\s+)?(?:स्मृति|याददाश्त|यादें|memory|remembered)/giu, " ").trim();
    return {
      requiredSkill: INTENT_SKILLS["memory-search"],
      skillInput: { query: query || "बातचीत", limit: 5 },
      answer: "यह खोज केवल Memory Read अनुमति मिलने पर स्थानीय स्मृति में होगी।"
    };
  }
  if (classification.intent === "knowledge-search") {
    const query = text.replace(/(?:स्थानीय\s+ज्ञान|ज्ञानकोश|स्वीकृत\s+ज्ञान|verified\s+knowledge|knowledge\s+search|संग्रह\s+में\s+खोज|ज्ञान\s+में\s+खोज)/giu, " ").trim();
    return {
      requiredSkill: INTENT_SKILLS["knowledge-search"],
      skillInput: { query: query || text, limit: 5 },
      answer: "यह खोज केवल Knowledge Read अनुमति मिलने पर स्वीकृत स्थानीय ज्ञान-संग्रह में होगी।"
    };
  }
  return null;
}

function deterministicAnswer(classification, host) {
  switch (classification.intent) {
    case "greeting":
      return {
        answer: "नमस्कार। मैं Swar-Sadhika का स्थानीय Symbolic Reasoning Engine हूँ। मैं समर्थित निर्देश पहचानता हूँ, सुरक्षित गणना करता हूँ और सत्यापित App Skills के लिए अनुरोध तैयार करता हूँ।",
        evidence: [makeEvidence(classification.ruleId, "संदेश अभिवादन के स्पष्ट नियम से मेल खाता है।")]
      };
    case "help":
      return {
        answer: "इस Engine की सत्यापित क्षमताएँ हैं: कुछ स्पष्ट हिंदी/अंग्रेज़ी इरादों की पहचान, सुरक्षित अंकगणित, डिवाइस की स्थानीय तिथि/समय, App Status Skill का अनुरोध, allowlisted पेज नेविगेशन और अनुमति-आधारित स्थानीय Memory/Knowledge खोज। यह सामान्य मुक्त-रूप LLM नहीं है।",
        evidence: [makeEvidence(classification.ruleId, "क्षमता-सूची इस Engine के घोषित और परीक्षण योग्य कार्यों पर आधारित है।")]
      };
    case "identity":
      return {
        answer: "मैं Swar-Sadhika का नियम-आधारित स्थानीय Symbolic Reasoning Engine हूँ। मेरे निर्णय JavaScript नियमों और सत्यापन योग्य प्रक्रियाओं से निकलते हैं। मैं स्वयं को प्रशिक्षित Neural Model या ChatGPT-जैसा LLM नहीं बताता।",
        evidence: [makeEvidence(classification.ruleId, "पहचान Engine के implementation mode और declared capabilities से ली गई है.")]
      };
    case "date-time":
      return {
        answer: buildDateTimeAnswer(host),
        evidence: [makeEvidence(classification.ruleId, "तिथि और समय डिवाइस की Date तथा Intl APIs से पढ़े गए।")]
      };
    case "calculate": {
      const value = evaluateBrainArithmeticPart2(classification.expression);
      const answer = classification.expression + " = " + formatNumber(value, host);
      return {
        answer,
        calculation: freezeRecord({
          expression: classification.expression,
          value,
          exact: Number.isInteger(value)
        }),
        evidence: [
          makeEvidence(classification.ruleId, "गणना स्थानीय parser, operator precedence और परिणाम-सीमा जाँच से हुई।"),
          makeEvidence("arithmetic.no-code-execution", "उपयोगकर्ता की अभिव्यक्ति को code की तरह execute नहीं किया गया।")
        ]
      };
    }
    case "empty":
      return {
        answer: "कृपया अपना प्रश्न या निर्देश लिखें।",
        evidence: [makeEvidence(classification.ruleId, "खाली इनपुट स्वीकार नहीं किया गया।")]
      };
    case "unsupported":
    default:
      return {
        answer: "यह प्रश्न अभी मेरे सत्यापित स्थानीय नियमों से हल नहीं हो रहा। बिना प्रमाण के उत्तर गढ़ने के बजाय मैं इसे असमर्थित बता रहा हूँ। इस संस्करण में सामान्य Neural Language Model उपलब्ध नहीं है।",
        evidence: [makeEvidence(classification.ruleId, "कोई लागू deterministic intent rule नहीं मिला।", 0.25)]
      };
  }
}

function validateCore(core) {
  if (!core || typeof core !== "object" ||
      typeof core.getStatus !== "function" ||
      typeof core.registerModule !== "function" ||
      typeof core.unregisterModule !== "function" ||
      typeof core.listModules !== "function") {
    fail("Reasoning Engine को Central Brain Core का वास्तविक contract चाहिए।", "CORE_CONTRACT_REQUIRED");
  }
}

export function createBrainSymbolicReasoningEnginePart2(options = {}) {
  const host = options.host || globalThis;
  let state = "new";
  let core = null;
  let registered = false;
  let disposed = false;
  let lastError = null;

  function assertUsable() {
    if (disposed || state === "disposed") {
      fail("Symbolic Reasoning Engine बंद हो चुका है।", "ENGINE_DISPOSED");
    }
  }

  function classify(input) {
    assertUsable();
    if (typeof input !== "string") {
      fail("Reasoning Input string होना चाहिए।", "INVALID_REASONING_INPUT");
    }
    if (input.length > MAX_INPUT_LENGTH) {
      fail("Reasoning Input 8,000 वर्णों से बड़ा है।", "REASONING_INPUT_TOO_LARGE");
    }
    return classifyBrainIntentPart2(input);
  }

  function reason(input, reasonOptions = {}) {
    assertUsable();
    if (typeof input !== "string") {
      fail("Reasoning Input string होना चाहिए।", "INVALID_REASONING_INPUT");
    }
    if (input.length > MAX_INPUT_LENGTH) {
      fail("Reasoning Input 8,000 वर्णों से बड़ा है।", "REASONING_INPUT_TOO_LARGE");
    }
    if (reasonOptions && reasonOptions.signal && reasonOptions.signal.aborted) {
      fail("Reasoning Task प्रारंभ होने से पहले रद्द किया गया।", "TASK_ABORTED");
    }

    const text = safeText(input);
    const classification = classifyBrainIntentPart2(text);
    const facts = makeBaseFacts(text, classification);
    const evidence = [makeEvidence(
      classification.ruleId,
      "Intent को निर्धारित स्थानीय नियम से classify किया गया।",
      classification.confidence
    )];

    try {
      const delegated = routeForIntent(classification, text);
      if (delegated) {
        facts.push(makeFact("decision.required-skill", delegated.requiredSkill, "allowlisted-skill-map"));
        return makeResult({
          intent: classification.intent,
          status: "dispatch-required",
          answer: delegated.answer,
          confidence: classification.confidence,
          facts,
          assumptions: [],
          evidence,
          requiredSkill: delegated.requiredSkill,
          skillInput: delegated.skillInput,
          route: delegated.route || null,
          normalizedInput: classification.normalizedText
        });
      }

      const response = deterministicAnswer(classification, host);
      facts.push(makeFact("decision.type", classification.intent, "deterministic-reasoning"));
      if (response.calculation) {
        facts.push(makeFact("calculation.expression", response.calculation.expression, "safe-arithmetic-parser"));
        facts.push(makeFact("calculation.result", response.calculation.value, "safe-arithmetic-parser"));
      }
      return makeResult({
        intent: classification.intent,
        status: classification.intent === "unsupported" ? "unsupported" : "completed",
        answer: response.answer,
        confidence: classification.confidence,
        facts,
        assumptions: [],
        evidence: evidence.concat(response.evidence || []),
        calculation: response.calculation || null,
        normalizedInput: classification.normalizedText
      });
    } catch (error) {
      lastError = {
        code: error && error.code ? String(error.code) : "REASONING_FAILED",
        message: error && error.message ? String(error.message) : String(error)
      };
      return makeResult({
        intent: classification.intent,
        status: "failed",
        answer: "यह अनुरोध सुरक्षित रूप से पूरा नहीं हुआ: " + lastError.message,
        confidence: 0,
        facts,
        assumptions: [],
        evidence,
        normalizedInput: classification.normalizedText,
        error
      });
    }
  }

  function createCoreSkillDescriptor() {
    assertUsable();
    return freezeRecord({
      id: BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2,
      title: "Deterministic Local Symbolic Reasoning Engine",
      version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
      risk: "low",
      capabilities: Object.freeze([]),
      execution: "builtin",
      enabled: true,
      execute: async context => {
        if (!context || !context.input || typeof context.input.text !== "string") {
          fail("Core Skill Input में text string आवश्यक है।", "INVALID_SKILL_INPUT");
        }
        if (context.signal && context.signal.aborted) {
          fail("Reasoning Skill रद्द किया गया।", "TASK_ABORTED");
        }
        const result = reason(context.input.text, { signal: context.signal });
        if (result.status === "failed") {
          fail(result.answer, result.error ? result.error.code : "REASONING_FAILED");
        }
        return result;
      }
    });
  }

  function registerWithCore(targetCore) {
    assertUsable();
    validateCore(targetCore);
    const coreStatus = targetCore.getStatus();
    if (!coreStatus || coreStatus.state !== "ready") {
      fail("Central Brain Core पहले Ready होना चाहिए।", "CORE_NOT_READY", { retryable: true });
    }
    if (registered) {
      if (core !== targetCore) fail("Engine पहले से दूसरे Core में registered है।", "CORE_ALREADY_BOUND");
      return freezeRecord({ registered: true, alreadyRegistered: true, id: BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2 });
    }

    const existing = targetCore.listModules().some(item => item.id === BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2);
    if (existing) fail("Reasoning Engine Module ID पहले से Core में मौजूद है।", "DUPLICATE_MODULE");
    targetCore.registerModule(createCoreSkillDescriptor());
    core = targetCore;
    registered = true;
    state = "ready";
    return freezeRecord({ registered: true, alreadyRegistered: false, id: BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2 });
  }

  function initialize() {
    assertUsable();
    if (state === "new") state = "ready";
    return diagnostics();
  }

  function diagnostics() {
    return freezeRecord({
      id: BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2,
      version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
      state,
      initialized: state === "ready",
      registeredWithCore: registered,
      coreState: core ? core.getStatus().state : "unbound",
      mode: BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2,
      localOnly: true,
      externalAiApi: false,
      modelRequired: false,
      generalLanguageModel: "not-installed",
      arithmeticParser: "active",
      intentClassifier: "rule-based",
      taskPlanner: "separate-module",
      lastError
    });
  }

  async function dispose() {
    if (disposed) return false;
    disposed = true;
    if (registered && core) {
      try { core.unregisterModule(BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2); } catch (_) {}
    }
    registered = false;
    core = null;
    state = "disposed";
    return true;
  }

  return Object.freeze({
    initialize,
    classify,
    reason,
    createCoreSkillDescriptor,
    registerWithCore,
    diagnostics,
    dispose
  });
}

function testResult() {
  const checks = [];
  const check = (id, passed, message = "") => {
    checks.push(freezeRecord({ id, passed: Boolean(passed), ...(message ? { message } : {}) }));
  };

  try {
    check("version-declared", BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2 === "1.1.0");
    check("engine-id-declared", BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2 === "main-brain.symbolic-reasoning");
    check("mode-is-deterministic-local", BRAIN_SYMBOLIC_REASONING_ENGINE_MODE_PART2 === "deterministic-symbolic-local");

    check("greeting-classification", classifyBrainIntentPart2("नमस्कार").intent === "greeting");
    check("help-classification", classifyBrainIntentPart2("आप क्या कर सकते हैं?").intent === "help");
    check("identity-classification", classifyBrainIntentPart2("आप कौन हैं?").intent === "identity");
    check("status-classification", classifyBrainIntentPart2("ऐप की स्थिति जाँचिए").intent === "app-status");
    check("navigation-classification", classifyBrainIntentPart2("TTS खोलें").route === "jump-text");
    check("nano-brain-route-classification", classifyBrainIntentPart2("नैनो ब्रेन खोलें").route === "nano-brain");
    check("memory-classification", classifyBrainIntentPart2("मेरी स्मृति में क्या सुरक्षित है?").intent === "memory-search");
    check("knowledge-classification", classifyBrainIntentPart2("स्वीकृत ज्ञान में शिव मंत्र खोजें").intent === "knowledge-search");
    check("hindi-singing-preparation-classification",
      classifyBrainIntentPart2("गायन योजना बनाइए: ॐ नमः शिवाय").intent === "singing-prepare");
    check("english-singing-preparation-classification",
      classifyBrainIntentPart2("Prepare singing plan: Om Namah Shivaya").intent === "singing-prepare");
    check("empty-singing-preparation-is-not-dispatched",
      classifyBrainIntentPart2("गायन योजना बनाइए:").intent !== "singing-prepare");
    check("ordinary-singing-request-is-not-misclassified",
      classifyBrainIntentPart2("मुझे गाना सुनाइए").intent !== "singing-prepare");
    check("unsupported-classification", classifyBrainIntentPart2("क्वांटम क्षेत्र सिद्धांत का पूरा प्रमाण दें").intent === "unsupported");

    check("hindi-digit-normalization", normalizeHindiDigits("१२३") === "123");
    check("arithmetic-symbol-normalization",
      extractBrainArithmeticExpressionPart2("१२५ × २४ कितना होगा") === "125 * 24");
    check("arithmetic-hindi-word-normalization",
      extractBrainArithmeticExpressionPart2("दो जोड़ दो") === "2 + 2");
    check("arithmetic-english-normalization",
      extractBrainArithmeticExpressionPart2("12 multiplied by 3") === "12 * 3");

    check("arithmetic-addition", evaluateBrainArithmeticPart2("2 + 2") === 4);
    check("arithmetic-precedence", evaluateBrainArithmeticPart2("2 + 3 * 4") === 14);
    check("arithmetic-parentheses", evaluateBrainArithmeticPart2("(2 + 3) * 4") === 20);
    check("arithmetic-unary", evaluateBrainArithmeticPart2("-3 * 2") === -6);
    check("arithmetic-power-right-associative", evaluateBrainArithmeticPart2("2 ^ 3 ^ 2") === 512);
    check("arithmetic-unary-power-precedence", evaluateBrainArithmeticPart2("-2 ^ 2") === -4);
    check("arithmetic-modulo", evaluateBrainArithmeticPart2("17 % 5") === 2);

    let zeroRejected = false;
    try { evaluateBrainArithmeticPart2("8 / 0"); } catch (error) {
      zeroRejected = error.code === "ARITHMETIC_DIVISION_BY_ZERO";
    }
    check("division-by-zero-rejected", zeroRejected);

    let executableRejected = false;
    try { evaluateBrainArithmeticPart2("2 + alert(1)"); } catch (_) { executableRejected = true; }
    check("javascript-expression-rejected", executableRejected);

    let trailingRejected = false;
    try { evaluateBrainArithmeticPart2("2 + 3 xyz"); } catch (_) { trailingRejected = true; }
    check("unsupported-token-rejected", trailingRejected);

    let depthRejected = false;
    try { evaluateBrainArithmeticPart2("(".repeat(80) + "1" + ")".repeat(80)); } catch (_) { depthRejected = true; }
    check("parser-depth-bounded", depthRejected);

    const engine = createBrainSymbolicReasoningEnginePart2({ host: globalThis });
    const greeting = engine.reason("नमस्कार");
    check("engine-returns-structured-result",
      greeting.schema === "swar-sadhika.brain-symbolic-reasoning-result" &&
      greeting.intent === "greeting" && greeting.status === "completed");
    check("facts-and-evidence-separated",
      Array.isArray(greeting.facts) && Array.isArray(greeting.evidence) &&
      Array.isArray(greeting.assumptions));
    check("unsupported-result-states-uncertainty",
      engine.reason("क्वांटम क्षेत्र सिद्धांत का पूरा प्रमाण दें").status === "unsupported");
    const navigation = engine.reason("TTS खोलें");
    check("protected-actions-return-core-skill-dispatch",
      navigation.status === "dispatch-required" &&
      navigation.requiredSkill === "main-brain.app-navigation" &&
      navigation.skillInput.route === "jump-text");
    const singingPreparation = engine.reason("गायन योजना बनाइए: ॐ नमः शिवाय");
    check("singing-preparation-proposes-exact-local-core-skill-and-original-text",
      singingPreparation.status === "dispatch-required" &&
      singingPreparation.requiredSkill === "brain-speech-singing.prepare" &&
      singingPreparation.skillInput.text === "ॐ नमः शिवाय" &&
      singingPreparation.intent === "singing-prepare");
    const englishSingingPreparation = engine.reason("Prepare singing plan: Om Namah Shivaya");
    check("english-singing-preparation-preserves-requested-text",
      englishSingingPreparation.status === "dispatch-required" &&
      englishSingingPreparation.skillInput.text === "Om Namah Shivaya");
    check("memory-request-dispatch-does-not-bypass-permission",
      engine.reason("मेरी स्मृति दिखाएँ").requiredSkill === "main-brain.memory-search");
    const descriptor = engine.createCoreSkillDescriptor();
    check("core-descriptor-contract",
      descriptor.id === BRAIN_SYMBOLIC_REASONING_ENGINE_ID_PART2 &&
      descriptor.execution === "builtin" &&
      descriptor.risk === "low" &&
      descriptor.capabilities.length === 0 &&
      typeof descriptor.execute === "function");
    check("diagnostics-do-not-claim-neural-model",
      engine.diagnostics().generalLanguageModel === "not-installed" &&
      engine.diagnostics().modelRequired === false);
    check("no-executable-code-path",
      !String(evaluateBrainArithmeticPart2).includes("eval(") &&
      !String(evaluateBrainArithmeticPart2).includes("new Function("));
    void engine.dispose();
  } catch (error) {
    checks.push(freezeRecord({
      id: "symbolic-reasoning-selftest-unexpected-error",
      passed: false,
      message: error && error.message ? error.message : String(error)
    }));
  }

  const passed = checks.filter(item => item.passed).length;
  return Object.freeze({
    module: "brain-symbolic-reasoning-engine-part2",
    version: BRAIN_SYMBOLIC_REASONING_ENGINE_VERSION_PART2,
    status: passed === checks.length ? "PASSED" : "FAILED",
    total: checks.length,
    passed,
    failed: checks.length - passed,
    skipped: Object.freeze([]),
    checks: Object.freeze(checks)
  });
}

export function selfTest() {
  return testResult();
}
