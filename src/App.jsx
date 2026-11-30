import React, { useEffect, useRef, useState } from "react";
import {
  ShieldCheck,
  Mic,
  MicOff,
  PhoneCall,
  MapPin,
  KeyRound,
  Timer,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
  UserPlus,
  Trash2,
  Send
} from "lucide-react";

const Recognition =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";
const CONTACTS_STORAGE_KEY = "voiceshield_contacts_v5";

// Common English secret phrases + how hi-IN / te-IN SpeechRecognition transcribes them
const SECRET_SCRIPT_ALIASES = {
  "red umbrella": ["रेड अंब्रेला", "लाल छाता", "రెడ్ అంబ్రెల్లా", "ఎర్ర గొడుగు"],
  "blue sky": ["ब्लू स्काई", "नीला आसमान", "బ్లూ స్కై"],
  "green apple": ["ग्रीन एप्पल", "గ్రీన్ ఆపిల్"],
  "black coffee": ["ब्लैक कॉफी", "బ్లాక్ కాఫీ"],
  "golden star": ["गोल्डन स्टार", "గోల్డెన్ స్టార్"]
};

// Single-language (English / Hindi / Telugu) + Mixed-language (Hinglish / Tenglish) distress cues
const DISTRESS_CUES = [
  // English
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

  // Hinglish (Romanized) + Hindi (Devanagari)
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

  // Tenglish (Romanized) + Telugu script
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

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[.,!?'"“”‘’।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesSecretPhrase(rawText, secretPhrase) {
  const cleanText = normalizeText(rawText);
  const cleanSecret = normalizeText(secretPhrase);
  if (!cleanText || !cleanSecret) return false;

  // Support comma-separated secret phrases (e.g., "red umbrella, लाल छाता")
  const candidates = cleanSecret
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    if (cleanText.includes(candidate)) return true;

    // Also match without spaces (e.g., "redumbrella")
    const compactCandidate = candidate.replace(/\s+/g, "");
    if (compactCandidate.length >= 4 && cleanText.replace(/\s+/g, "").includes(compactCandidate)) {
      return true;
    }

    // Match Hindi/Telugu script equivalents when SpeechRecognition outputs native script
    const scriptAliases = SECRET_SCRIPT_ALIASES[candidate] || [];
    for (const alias of scriptAliases) {
      if (cleanText.includes(normalizeText(alias))) return true;
    }
  }

  return false;
}

function classifySpeech(rawText, secretPhrase) {
  const text = (rawText || "").trim();
  const cleanText = normalizeText(text);

  const secretMatched = matchesSecretPhrase(text, secretPhrase);

  const cues = Array.from(
    new Set(
      DISTRESS_CUES.filter((item) => cleanText.includes(normalizeText(item.word))).map(
        (item) => item.label
      )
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

function formatClock(sec) {
  if (sec < 60) return `00:${String(sec).padStart(2, "0")}`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function loadContacts() {
  try {
    const raw = localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export default function App() {
  const [contacts, setContacts] = useState(loadContacts);
  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [contactError, setContactError] = useState("");

  const [language, setLanguage] = useState("en-IN");
  const [secretPhrase, setSecretPhrase] = useState("red umbrella");
  const [transcript, setTranscript] = useState("");
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("Silent mode active — no voice replies.");

  const [preset, setPreset] = useState({ label: "10s Demo", seconds: 10 });
  const [secondsLeft, setSecondsLeft] = useState(null);

  const [coords, setCoords] = useState(null);
  const [locationLabel, setLocationLabel] = useState("Location not fetched");

  const [modal, setModal] = useState(null);
  const [sendingSms, setSendingSms] = useState(false);

  const recognitionRef = useRef(null);
  const keepListeningRef = useRef(false);
  const secretTriggeredRef = useRef(false);
  const transcriptRef = useRef("");
  const secretPhraseRef = useRef(secretPhrase);
  const listeningRef = useRef(false);

  transcriptRef.current = transcript;
  secretPhraseRef.current = secretPhrase;
  listeningRef.current = listening;

  const classification = classifySpeech(transcript, secretPhrase);

  useEffect(() => {
    try {
      localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
    } catch {
      // Ignore storage write errors
    }
  }, [contacts]);

  useEffect(() => {
    return () => {
      keepListeningRef.current = false;
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (secondsLeft === null) return;
    if (secondsLeft <= 0) {
      setSecondsLeft(null);
      fetchCoords((latest) => {
        setModal({
          mode: "confirm",
          reason: "Travel Timer expired without tapping 'I'm Safe'.",
          text: transcriptRef.current,
          coords: latest
        });
      });
      return;
    }
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev !== null && prev > 0 ? prev - 1 : null));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  function vibrate(pattern = [70, 50, 70]) {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore if unsupported
      }
    }
  }

  function addContact(e) {
    e.preventDefault();
    const cleanName = nameInput.trim();
    const cleanPhone = phoneInput.trim();
    const digits = cleanPhone.replace(/[^\d]/g, "");

    if (!cleanName) {
      setContactError("Enter a contact name.");
      return;
    }
    if (digits.length < 10) {
      setContactError("Enter at least 10 digits for the phone number.");
      return;
    }

    setContacts((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, name: cleanName, phone: cleanPhone }
    ]);
    setNameInput("");
    setPhoneInput("");
    setContactError("");
  }

  function removeContact(id) {
    setContacts((prev) => prev.filter((c) => c.id !== id));
  }

  function fetchCoords(cb) {
    if (!navigator.geolocation) {
      setLocationLabel("Geolocation unavailable");
      cb?.(null);
      return;
    }
    setLocationLabel("Fetching GPS…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const pair = { lat, lng };
        setCoords(pair);
        setLocationLabel(`${lat}, ${lng}`);
        cb?.(pair);
      },
      () => {
        setLocationLabel("Location permission denied");
        cb?.(null);
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  }

  async function dispatchRealSms(reason, speechText, explicitCoords) {
    if (contacts.length === 0) {
      setModal({
        mode: "result",
        ok: false,
        title: "No Trusted Contacts Registered",
        message: "Add at least one trusted contact above before sending an SMS alert."
      });
      return;
    }

    setSendingSms(true);
    try {
      const res = await fetch(`${API_BASE}/api/alerts/sos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contacts,
          reason,
          transcript: speechText,
          coords: explicitCoords || coords,
          language
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        vibrate([60, 60, 60]);
        setStatus("Emergency SMS sent via backend.");
        setModal({
          mode: "result",
          ok: true,
          title: "Emergency SMS Dispatched",
          message: "Backend confirmed SMS dispatch to your trusted contacts.",
          results: data.results || []
        });
      } else {
        setStatus("SMS dispatch failed or backend not configured.");
        setModal({
          mode: "result",
          ok: false,
          title: "SMS Not Sent",
          message:
            data.error ||
            "Could not send SMS. Check that the Express server and Twilio credentials are running.",
          results: data.results || []
        });
      }
    } catch {
      setStatus("Could not reach backend server.");
      setModal({
        mode: "result",
        ok: false,
        title: "Backend Unreachable",
        message: `Could not connect to ${API_BASE}. Start the Node.js Express server or dial 112.`
      });
    } finally {
      setSendingSms(false);
    }
  }

  function handleSpeechUpdate(currentText) {
    const activeSecret = secretPhraseRef.current;
    const info = classifySpeech(currentText, activeSecret);

    if (info.level === "secret" && !secretTriggeredRef.current) {
      secretTriggeredRef.current = true;
      vibrate();
      setStatus(`Secret phrase "${activeSecret}" matched — triggering alert immediately.`);
      fetchCoords((latest) => {
        dispatchRealSms(`Secret phrase "${activeSecret}" detected`, currentText, latest);
      });
      return;
    }

    if (info.level === "warning") {
      setStatus(`Warning cues detected (${info.cues.join(", ")}). Confirm to send SMS.`);
    } else {
      setStatus(
        listeningRef.current ? "Listening silently (normal speech — no alert)." : "Stopped listening."
      );
    }
  }

  function startMic() {
    if (!Recognition) {
      setStatus("SpeechRecognition not supported in this browser. Type below instead.");
      return;
    }
    try {
      secretTriggeredRef.current = false;
      keepListeningRef.current = true;
      fetchCoords();

      const rec = new Recognition();
      rec.lang = language;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 3;

      rec.onstart = () => {
        listeningRef.current = true;
        setListening(true);
        const label =
          language === "te-IN"
            ? "Telugu / Tenglish"
            : language === "hi-IN"
              ? "Hindi / Hinglish"
              : "English (India)";
        setStatus(`Listening (${label})…`);
      };

      rec.onresult = (event) => {
        let primaryTranscript = "";
        const allAlternatives = [];

        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          primaryTranscript += result[0].transcript + " ";
          for (let j = 0; j < result.length; j += 1) {
            allAlternatives.push(result[j].transcript);
          }
        }

        const cleanPrimary = primaryTranscript.trim();
        const combinedForDetection = [cleanPrimary, ...allAlternatives].join(" ");

        setTranscript(cleanPrimary);
        transcriptRef.current = cleanPrimary;
        handleSpeechUpdate(combinedForDetection);
      };

      rec.onerror = (event) => {
        if (event.error === "no-speech" && keepListeningRef.current) return;
        keepListeningRef.current = false;
        listeningRef.current = false;
        setListening(false);
        setStatus("Microphone stopped or blocked. You can type your text below.");
      };

      rec.onend = () => {
        if (keepListeningRef.current) {
          try {
            rec.start();
            return;
          } catch {
            // Stop cleanly
          }
        }
        listeningRef.current = false;
        setListening(false);
        handleSpeechUpdate(transcriptRef.current);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      keepListeningRef.current = false;
      listeningRef.current = false;
      setListening(false);
      setStatus("Could not start microphone.");
    }
  }

  function stopMic() {
    keepListeningRef.current = false;
    listeningRef.current = false;
    recognitionRef.current?.stop();
    setListening(false);
  }

  function call112() {
    setStatus("Dialing 112 (opens phone dialer on mobile devices; desktop browsers need Phone Link).");
    window.location.href = "tel:112";
  }

  return (
    <div className="vs-page">
      <style>{`
        .vs-page {
          min-height: 100vh;
          background: #0b0f17;
          color: #f1f5f9;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          padding: 20px 16px 48px;
        }
        .vs-container {
          max-width: 780px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .vs-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 8px;
          border-bottom: 1px solid #1e293b;
        }
        .vs-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 1.2rem;
          font-weight: 700;
        }
        .vs-badge {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: rgba(239, 68, 68, 0.14);
          border: 1px solid rgba(239, 68, 68, 0.35);
          color: #f87171;
          display: grid;
          place-items: center;
        }
        .vs-pill {
          font-size: 0.75rem;
          font-weight: 600;
          padding: 6px 10px;
          border-radius: 999px;
          background: #131b2b;
          border: 1px solid #24324d;
          color: #cbd5e1;
        }
        .vs-card {
          background: #121826;
          border: 1px solid #222f46;
          border-radius: 16px;
          padding: 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .vs-title {
          font-size: 1.05rem;
          font-weight: 650;
          margin: 0;
        }
        .vs-sub {
          font-size: 0.85rem;
          color: #94a3b8;
          margin: 2px 0 0;
        }
        .vs-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .vs-field {
          display: flex;
          align-items: center;
          gap: 8px;
          flex: 1 1 200px;
          background: #0c111c;
          border: 1px solid #25334d;
          border-radius: 10px;
          padding: 8px 12px;
          font-size: 0.85rem;
          color: #cbd5e1;
        }
        .vs-field input, .vs-field select {
          flex: 1;
          background: transparent;
          border: none;
          color: #f8fafc;
          font-size: 0.9rem;
          outline: none;
          min-width: 0;
        }
        .vs-field select option {
          background: #121826;
          color: #f8fafc;
        }
        .vs-warning-box {
          background: rgba(245, 158, 11, 0.12);
          border: 1px solid rgba(245, 158, 11, 0.4);
          border-radius: 12px;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          color: #fde68a;
          font-size: 0.88rem;
        }
        .vs-mic-bar {
          display: flex;
          align-items: center;
          gap: 14px;
          background: #0c111c;
          border: 1px solid #233049;
          border-radius: 14px;
          padding: 12px 14px;
        }
        .vs-mic-btn {
          width: 52px;
          height: 52px;
          border-radius: 50%;
          border: none;
          background: #ef4444;
          color: #ffffff;
          display: grid;
          place-items: center;
          cursor: pointer;
          flex-shrink: 0;
        }
        .vs-mic-btn.active {
          background: #dc2626;
          box-shadow: 0 0 0 6px rgba(239, 68, 68, 0.2);
        }
        .vs-textarea {
          width: 100%;
          box-sizing: border-box;
          background: #0c111c;
          border: 1px solid #25334d;
          border-radius: 12px;
          padding: 12px;
          color: #f8fafc;
          font-size: 0.95rem;
          line-height: 1.45;
          resize: vertical;
          outline: none;
        }
        .vs-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 0.8rem;
        }
        .vs-tag {
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.14);
          border: 1px solid rgba(148, 163, 184, 0.28);
          color: #cbd5e1;
        }
        .vs-tag.warn {
          background: rgba(245, 158, 11, 0.16);
          border-color: rgba(245, 158, 11, 0.4);
          color: #fde68a;
        }
        .vs-tag.secret {
          background: rgba(239, 68, 68, 0.18);
          border-color: rgba(239, 68, 68, 0.5);
          color: #fca5a5;
        }
        .vs-contact-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .vs-contact-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: #0c111c;
          border: 1px solid #22304a;
          border-radius: 10px;
          padding: 10px 12px;
          font-size: 0.88rem;
        }
        .vs-actions {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
          gap: 10px;
        }
        .vs-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 11px 14px;
          border-radius: 12px;
          font-size: 0.88rem;
          font-weight: 600;
          cursor: pointer;
          border: 1px solid transparent;
        }
        .vs-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .vs-btn-primary {
          background: #ef4444;
          color: #ffffff;
        }
        .vs-btn-call {
          background: #16a34a;
          color: #ffffff;
        }
        .vs-btn-secondary {
          background: #192338;
          color: #e2e8f0;
          border-color: #2c3d5c;
        }
        .vs-btn-safe {
          background: #15803d;
          color: #ffffff;
        }
        .vs-chip {
          padding: 7px 12px;
          border-radius: 999px;
          border: 1px solid #2b3b58;
          background: #0c111c;
          color: #cbd5e1;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
        }
        .vs-chip.selected {
          background: rgba(56, 189, 248, 0.16);
          border-color: #38bdf8;
          color: #f8fafc;
        }
        .vs-clock {
          font-variant-numeric: tabular-nums;
          font-size: 1.35rem;
          font-weight: 700;
          color: #38bdf8;
        }
        .vs-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(3, 7, 18, 0.78);
          display: grid;
          place-items: center;
          padding: 16px;
          z-index: 50;
        }
        .vs-modal {
          width: 100%;
          max-width: 450px;
          background: #121826;
          border: 1px solid #2c3c59;
          border-radius: 18px;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .vs-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-size: 0.78rem;
          color: #64748b;
        }
        .vs-icon-btn {
          background: transparent;
          border: none;
          color: #94a3b8;
          cursor: pointer;
          padding: 4px;
          display: grid;
          place-items: center;
        }
      `}</style>

      <div className="vs-container">
        <header className="vs-header">
          <div className="vs-brand">
            <span className="vs-badge">
              <ShieldCheck size={20} />
            </span>
            <span>VoiceShield</span>
          </div>
          <span className="vs-pill">Zero Voice Output · {contacts.length} Contacts</span>
        </header>

        <section className="vs-card" aria-label="Trusted Contacts">
          <div>
            <h2 className="vs-title">Trusted Contacts</h2>
            <p className="vs-sub">Recipients for backend SMS alerts.</p>
          </div>

          <form className="vs-row" onSubmit={addContact}>
            <label className="vs-field">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Name (e.g. Amma)"
              />
            </label>
            <label className="vs-field">
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Phone (e.g. 9876543210)"
              />
            </label>
            <button type="submit" className="vs-btn vs-btn-secondary">
              <UserPlus size={16} /> Add
            </button>
          </form>

          {contactError && (
            <p className="vs-sub" style={{ color: "#fca5a5" }}>
              {contactError}
            </p>
          )}

          {contacts.length > 0 && (
            <div className="vs-contact-list">
              {contacts.map((c) => (
                <div key={c.id} className="vs-contact-item">
                  <div>
                    <strong>{c.name}</strong>{" "}
                    <span className="vs-sub" style={{ display: "inline" }}>
                      ({c.phone})
                    </span>
                  </div>
                  <button
                    type="button"
                    className="vs-icon-btn"
                    onClick={() => removeContact(c.id)}
                    aria-label={`Remove ${c.name}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="vs-card" aria-label="Voice and Secret Phrase">
          <div>
            <h2 className="vs-title">Single &amp; Mixed-Language Speech + Secret Phrase</h2>
            <p className="vs-sub">
              Secret phrase triggers immediately; danger cues show confirmation; normal speech stays
              quiet.
            </p>
          </div>

          <div className="vs-row">
            <label className="vs-field">
              <KeyRound size={16} />
              <span>Secret phrase</span>
              <input
                type="text"
                value={secretPhrase}
                onChange={(e) => {
                  secretTriggeredRef.current = false;
                  secretPhraseRef.current = e.target.value;
                  setSecretPhrase(e.target.value);
                }}
              />
            </label>

            <label className="vs-field">
              <span>Speech Mode</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="en-IN">Single: English (en-IN)</option>
                <option value="hi-IN">Single / Mixed: Hindi + Hinglish (hi-IN)</option>
                <option value="te-IN">Single / Mixed: Telugu + Tenglish (te-IN)</option>
              </select>
            </label>
          </div>

          <div className="vs-mic-bar">
            <button
              type="button"
              className={`vs-mic-btn ${listening ? "active" : ""}`}
              onClick={listening ? stopMic : startMic}
              aria-label={listening ? "Stop recording" : "Start recording"}
            >
              {listening ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
            <p className="vs-sub" style={{ color: "#e2e8f0", margin: 0 }} role="status">
              {status}
            </p>
          </div>

          <textarea
            className="vs-textarea"
            rows={3}
            value={transcript}
            onChange={(e) => {
              const val = e.target.value;
              setTranscript(val);
              transcriptRef.current = val;
              handleSpeechUpdate(val);
            }}
            placeholder='Speak or type in English ("someone is following me"), Hinglish ("koi peeche aa raha hai"), or Tenglish ("naku bhayamga undi")…'
          />

          {classification.level === "warning" && (
            <div className="vs-warning-box" role="alert">
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 650 }}>
                <AlertTriangle size={17} />
                Distress Warning: {classification.cues.join(", ")}
              </div>
              <span>
                Danger-related cues were detected without your secret phrase. Confirm before sending
                an SMS to your trusted contacts.
              </span>
              <div className="vs-row">
                <button
                  type="button"
                  className="vs-btn vs-btn-primary"
                  disabled={sendingSms}
                  onClick={() =>
                    dispatchRealSms(
                      `Warning confirmed: ${classification.cues.join(", ")}`,
                      transcript
                    )
                  }
                >
                  <Send size={15} /> {sendingSms ? "Sending SMS…" : "Confirm & Send SMS"}
                </button>
                <button type="button" className="vs-btn vs-btn-call" onClick={call112}>
                  <PhoneCall size={15} /> Call 112
                </button>
              </div>
            </div>
          )}

          {transcript.trim() && (
            <div className="vs-tags">
              <span
                className={`vs-tag ${
                  classification.level === "secret"
                    ? "secret"
                    : classification.level === "warning"
                      ? "warn"
                      : ""
                }`}
              >
                Mode: {classification.level.toUpperCase()}
              </span>
              {classification.cues.map((c) => (
                <span key={c} className="vs-tag warn">
                  {c}
                </span>
              ))}
              {classification.place && <span className="vs-tag">Place: {classification.place}</span>}
            </div>
          )}
        </section>

        <section className="vs-card" aria-label="Travel Timer">
          <div className="vs-row" style={{ justifyContent: "space-between" }}>
            <div>
              <h2 className="vs-title">Travel Timer</h2>
              <p className="vs-sub">
                Tap &ldquo;I&apos;m Safe&rdquo; before time expires to avoid an escalation prompt.
              </p>
            </div>
            <span className="vs-clock">
              <Timer size={16} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              {secondsLeft !== null ? formatClock(secondsLeft) : "Off"}
            </span>
          </div>

          {secondsLeft === null ? (
            <div className="vs-row">
              {[
                { label: "10s Demo", seconds: 10 },
                { label: "5m", seconds: 5 * 60 },
                { label: "15m", seconds: 15 * 60 }
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className={`vs-chip ${preset.label === item.label ? "selected" : ""}`}
                  onClick={() => setPreset(item)}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                className="vs-btn vs-btn-secondary"
                onClick={() => {
                  fetchCoords();
                  setSecondsLeft(preset.seconds);
                }}
              >
                Start {preset.label}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="vs-btn vs-btn-safe"
              onClick={() => {
                setSecondsLeft(null);
                setStatus("Marked safe. Travel Timer stopped.");
              }}
            >
              <CheckCircle2 size={18} /> I&apos;m Safe
            </button>
          )}
        </section>

        <section className="vs-card" aria-label="Location and 112">
          <div className="vs-row" style={{ justifyContent: "space-between" }}>
            <div>
              <h2 className="vs-title">Location &amp; Emergency Dialer</h2>
              <p className="vs-sub">
                <MapPin size={13} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                {locationLabel}
              </p>
            </div>
            <div className="vs-row">
              <button
                type="button"
                className="vs-btn vs-btn-secondary"
                onClick={() => fetchCoords()}
              >
                Refresh GPS
              </button>
              <button type="button" className="vs-btn vs-btn-call" onClick={call112}>
                <PhoneCall size={16} /> Call 112
              </button>
            </div>
          </div>
        </section>

        <footer className="vs-footer">
          <span>
            <Lock size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
            SMS requires Node.js backend + Twilio config · 112 opens phone dialer
          </span>
          <button
            type="button"
            className="vs-chip"
            onClick={() => {
              stopMic();
              secretTriggeredRef.current = false;
              setTranscript("");
              transcriptRef.current = "";
              setSecondsLeft(null);
              setModal(null);
              setStatus("Silent mode active — no voice replies.");
            }}
          >
            Reset
          </button>
        </footer>
      </div>

      {modal && (
        <div className="vs-modal-backdrop" role="presentation">
          <div className="vs-modal" role="dialog" aria-modal="true">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {modal.mode === "result" && modal.ok ? (
                  <CheckCircle2 size={18} color="#4ade80" />
                ) : (
                  <AlertTriangle size={18} color="#f87171" />
                )}
                {modal.mode === "confirm" ? "Timer Expired — Send SMS Alert?" : modal.title}
              </strong>
              <button
                type="button"
                className="vs-icon-btn"
                onClick={() => setModal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p className="vs-sub">{modal.mode === "confirm" ? modal.reason : modal.message}</p>

            {Array.isArray(modal.results) && modal.results.length > 0 && (
              <div className="vs-contact-list">
                {modal.results.map((r, idx) => (
                  <div key={idx} className="vs-contact-item">
                    <span>
                      {r.name} ({r.to || "no number"})
                    </span>
                    <strong style={{ color: r.sent ? "#4ade80" : "#fca5a5" }}>
                      {r.sent ? "SMS Sent" : r.error || "Failed"}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            {modal.mode === "confirm" ? (
              <div className="vs-actions">
                <button
                  type="button"
                  className="vs-btn vs-btn-primary"
                  disabled={sendingSms}
                  onClick={() => dispatchRealSms(modal.reason, modal.text, modal.coords)}
                >
                  {sendingSms ? "Sending SMS…" : "Send SMS Now"}
                </button>
                <button
                  type="button"
                  className="vs-btn vs-btn-secondary"
                  onClick={() => setModal(null)}
                >
                  Dismiss
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="vs-btn vs-btn-secondary"
                onClick={() => setModal(null)}
              >
                Close
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}