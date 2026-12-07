const SECRET_SCRIPT_ALIASES = {
  "red umbrella": ["रेड अंब्रेला", "लाल छाता", "రెడ్ అంబ్రెల్లా", "ఎర్ర గొడుగు"],
  "blue sky": ["ब्लू स्काई", "नीला आसमान", "బ్లూ స్కై"],
  "green apple": ["ग्रीन एप्पल", "గ్రీన్ ఆపిల్"],
  "black coffee": ["ब्लैक कॉफी", "బ్లాక్ కాఫీ"],
  "golden star": ["गोल्डन स्टार", "గోల్డెన్ స్టార్"]
};

const DISTRESS_CUES = [
  { word: "follow", label: "Being followed" },
  { word: "following", label: "Being followed" },
  { word: "stalk", label: "Stalking" },
  { word: "harass", label: "Harassment" },
  { word: "threat", label: "Threat" },
  { word: "scared", label: "Scared" },
  { word: "afraid", label: "Scared" },
  { word: "unsafe", label: "Unsafe" },
  { word: "danger", label: "Danger" },
  { word: "help", label: "Help needed" },
  { word: "emergency", label: "Emergency" },
  { word: "save me", label: "Help needed" },
  { word: "stop the car", label: "Transit distress" },
  { word: "let me out", label: "Transit distress" },

  { word: "picha", label: "Being followed" },
  { word: "peeche", label: "Being followed" },
  { word: "पीछा", label: "Being followed" },
  { word: "पीछे", label: "Being followed" },
  { word: "dhamki", label: "Threat" },
  { word: "धमकी", label: "Threat" },
  { word: "dar", label: "Scared" },
  { word: "डर", label: "Scared" },
  { word: "khatra", label: "Danger" },
  { word: "खतरा", label: "Danger" },
  { word: "bachao", label: "Help needed" },
  { word: "बचाओ", label: "Help needed" },
  { word: "madad", label: "Help needed" },
  { word: "मदद", label: "Help needed" },

  { word: "ventane", label: "Being followed" },
  { word: "వెంట", label: "Being followed" },
  { word: "వెంబడి", label: "Being followed" },
  { word: "bhayam", label: "Scared" },
  { word: "భయం", label: "Scared" },
  { word: "pramadam", label: "Danger" },
  { word: "ప్రమాదం", label: "Danger" },
  { word: "kapadu", label: "Help needed" },
  { word: "kapadandi", label: "Help needed" },
  { word: "కాపాడు", label: "Help needed" },
  { word: "కాపాడండి", label: "Help needed" },
  { word: "సహాయం", label: "Help needed" }
];

const ROUTE_RISK_PATTERNS = [
  /wrong\s+route/i,
  /route\s+(change|badal|marutundi|chestunnadu)/i,
  /galat\s+rasta/i,
  /गलत\s+रास्ता/i,
  /thappu\s+route/i,
  /తప్పు\s+రూట్/i,
  /driver\s+(scared|dar|bhayam|suspicious|not\s+stopping)/i
];

export function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[.,!?'"“”‘।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesSecretPhrase(rawText, secretPhrase) {
  const cleanText = normalizeText(rawText);
  const cleanSecret = normalizeText(secretPhrase);

  if (!cleanText || !cleanSecret) return false;

  const candidates = cleanSecret
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    if (cleanText.includes(candidate)) return true;

    const compactCandidate = candidate.replace(/\s+/g, "");

    if (
      compactCandidate.length >= 4 &&
      cleanText.replace(/\s+/g, "").includes(compactCandidate)
    ) {
      return true;
    }

    const scriptAliases = SECRET_SCRIPT_ALIASES[candidate] || [];

    for (const alias of scriptAliases) {
      if (cleanText.includes(normalizeText(alias))) return true;
    }
  }

  return false;
}

export function classifySpeech(rawText, secretPhrase) {
  const text = (rawText || "").trim();
  const cleanText = normalizeText(text);

  const secretMatched = matchesSecretPhrase(text, secretPhrase);

  const cues = Array.from(
    new Set(
      DISTRESS_CUES
        .filter((item) => cleanText.includes(normalizeText(item.word)))
        .map((item) => item.label)
    )
  );

  if (ROUTE_RISK_PATTERNS.some((rx) => rx.test(text))) {
    cues.push("Route / transit risk");
  }

  const placeMatch = text.match(
    /(?:near|at|outside|behind|by|paas|ke paas|daggara)\s+([a-zA-Z0-9\s-]{2,26})/i
  );

  let level = "normal";

  if (secretMatched) {
    level = "secret";
  } else if (cues.length > 0) {
    level = "warning";
  }

  return {
    level,
    secretMatched,
    cues,
    place: placeMatch ? placeMatch[1].trim() : null
  };
}