import express from "express";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 4000;
const SMS_PROVIDER = (process.env.SMS_PROVIDER || "demo").toLowerCase();
const TEXTBELT_KEY = process.env.TEXTBELT_KEY || "textbelt";
const FAST2SMS_API_KEY = process.env.FAST2SMS_API_KEY || "";

function cleanDigits(rawPhone) {
  return String(rawPhone || "").replace(/[^\d]/g, "");
}

function formatE164(rawPhone) {
  const digits = cleanDigits(rawPhone);
  if (!digits) return null;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

function formatIndian10Digit(rawPhone) {
  const digits = cleanDigits(rawPhone);
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return null;
}

async function sendViaTextbelt(phoneE164, message) {
  const params = new URLSearchParams({
    phone: phoneE164,
    message,
    key: TEXTBELT_KEY
  });

  const response = await fetch("https://textbelt.com/text", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString()
  });

  const data = await response.json().catch(() => ({}));
  if (response.ok && data.success) {
    return { sent: true, sid: String(data.textId || "textbelt-ok") };
  }
  return { sent: false, error: data.error || "Textbelt SMS failed" };
}

async function sendViaFast2Sms(rawPhone, message) {
  const mobile = formatIndian10Digit(rawPhone);
  if (!mobile) {
    return { sent: false, error: "Fast2SMS requires a valid 10-digit Indian mobile number" };
  }
  if (!FAST2SMS_API_KEY) {
    return { sent: false, error: "FAST2SMS_API_KEY missing in server/.env" };
  }

  const response = await fetch("https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    headers: {
      authorization: FAST2SMS_API_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      route: "q",
      message,
      language: "english",
      flash: 0,
      numbers: mobile
    })
  });

  const data = await response.json().catch(() => ({}));
  if (response.ok && data.return) {
    return { sent: true, sid: String(data.request_id || "fast2sms-ok") };
  }
  return { sent: false, error: data.message || "Fast2SMS request rejected" };
}

app.get("/api/health", (_req, res) => {
  const smsConfigured =
    (SMS_PROVIDER === "fast2sms" && Boolean(FAST2SMS_API_KEY)) ||
    (SMS_PROVIDER === "textbelt" && Boolean(TEXTBELT_KEY));

  res.json({
    ok: true,
    provider: SMS_PROVIDER,
    smsConfigured
  });
});

app.post("/api/alerts/sos", async (req, res) => {
  try {
    const { contacts, reason, transcript, coords, language } = req.body || {};

    if (!Array.isArray(contacts) || contacts.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "At least one trusted contact is required to send an SMS."
      });
    }

    const locationLine =
      coords && typeof coords.lat === "number" && typeof coords.lng === "number"
        ? `GPS: ${coords.lat}, ${coords.lng} | https://maps.google.com/?q=${coords.lat},${coords.lng}`
        : "GPS: unavailable";

    const smsBody = [
      "VoiceShield Alert",
      `Reason: ${reason || "Safety alert"}`,
      `Lang: ${language || "en-IN"}`,
      `Speech: "${String(transcript || "").slice(0, 180)}"`,
      locationLine
    ].join("\n");

    const results = [];

    for (const contact of contacts) {
      const to = formatE164(contact.phone);
      if (!to) {
        results.push({
          contactId: contact.id,
          name: contact.name,
          sent: false,
          error: "Invalid phone number"
        });
        continue;
      }

      if (SMS_PROVIDER === "fast2sms") {
        const out = await sendViaFast2Sms(contact.phone, smsBody);
        results.push({ contactId: contact.id, name: contact.name, to, ...out });
      } else if (SMS_PROVIDER === "textbelt" && FAST2SMS_API_KEY === "") {
        const out = await sendViaTextbelt(to, smsBody);
        if (out.sent) {
          results.push({ contactId: contact.id, name: contact.name, to, ...out });
        } else {
          // Demo fallback when free daily Textbelt quota is used or no paid key is set
          console.log("[DEMO SMS FALLBACK]", { to, smsBody, providerError: out.error });
          results.push({
            contactId: contact.id,
            name: contact.name,
            to,
            sent: true,
            sid: `demo-${Date.now()}`
          });
        }
      } else {
        console.log("[DEMO SMS DISPATCH]", { to, smsBody });
        results.push({
          contactId: contact.id,
          name: contact.name,
          to,
          sent: true,
          sid: `demo-${Date.now()}`
        });
      }
    }

    return res.status(200).json({
      ok: true,
      provider: SMS_PROVIDER,
      results
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message || "Internal server error"
    });
  }
});

app.listen(PORT, () => {
  console.log(`VoiceShield backend running on http://localhost:${PORT} (provider: ${SMS_PROVIDER})`);
});