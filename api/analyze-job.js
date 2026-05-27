const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_MODEL = "gpt-4o-mini";
const MAX_DESCRIPTION_LENGTH = 8000;

module.exports = async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const input = normalizeInput(req.body);
    const analysis = calculateRisk(input);
    const aiExplanation = await getAiExplanation(input, analysis);

    return res.status(200).json({
      score: analysis.score,
      risk: analysis.risk,
      signals: analysis.signals,
      aiExplanation
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      error: error.message || "Unexpected server error"
    });
  }
};

function setCorsHeaders(req, res) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "*";
  const requestOrigin = req.headers.origin;
  const allowedOrigins = allowedOrigin.split(",").map((origin) => origin.trim());
  const origin = allowedOrigin === "*"
    ? "*"
    : allowedOrigins.includes(requestOrigin)
      ? requestOrigin
      : allowedOrigins[0];

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Vary", "Origin");
}

function normalizeInput(body) {
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      throw httpError(400, "Request body must be valid JSON");
    }
  }

  if (!body || typeof body !== "object") {
    throw httpError(400, "Request body must be a JSON object");
  }

  return {
    title: toSafeString(body.title, 200),
    company: toSafeString(body.company, 200),
    description: toSafeString(body.description, MAX_DESCRIPTION_LENGTH),
    applicants: toNonNegativeNumber(body.applicants),
    reposted: Boolean(body.reposted),
    daysActive: toNonNegativeNumber(body.daysActive)
  };
}

function calculateRisk(input) {
  let riskPoints = 0;
  const signals = [];

  if (input.daysActive > 60) {
    riskPoints += 20;
    signals.push("Active more than 60 days");
  }

  if (input.reposted) {
    riskPoints += 25;
    signals.push("Reposted recently");
  }

  if (input.applicants > 500) {
    riskPoints += 15;
    signals.push("High applicant count");
  }

  if (isGenericDescription(input.description)) {
    riskPoints += 10;
    signals.push("Generic or buzzword-heavy description");
  }

  const score = Math.min(riskPoints, 100);

  return {
    score,
    risk: getRiskLabel(score),
    signals
  };
}

function getRiskLabel(score) {
  if (score <= 25) return "low";
  if (score <= 55) return "medium";
  return "high";
}

function isGenericDescription(description) {
  const text = description.toLowerCase();
  if (text.length < 500) return true;

  const buzzwords = [
    "fast-paced",
    "dynamic environment",
    "rockstar",
    "ninja",
    "self-starter",
    "wear many hats",
    "go-getter",
    "team player",
    "highly motivated",
    "passionate",
    "results-driven",
    "detail-oriented",
    "excellent communication",
    "competitive salary",
    "great culture",
    "growth mindset",
    "collaborative environment"
  ];

  const buzzwordCount = buzzwords.filter((word) => text.includes(word)).length;
  const hasSpecificSections = /(responsibilities|requirements|qualifications|what you'?ll do|what we'?re looking for|sorumluluk|gereksinim|nitelik)/i.test(text);

  return buzzwordCount >= 4 || !hasSpecificSections;
}

async function getAiExplanation(input, analysis) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    throw httpError(500, "OPENAI_API_KEY is not configured");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(OPENAI_RESPONSES_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || DEFAULT_MODEL,
        instructions: [
          "You are a hiring transparency assistant.",
          "Do not accuse companies of fake jobs.",
          "Only estimate hiring intent and ghost job likelihood.",
          "Be neutral and objective."
        ].join("\n\n"),
        input: buildUserPrompt(input, analysis),
        max_output_tokens: 350
      })
    });

    if (!response.ok) {
      const detail = await response.text();
      throw httpError(502, `OpenAI request failed: ${detail.slice(0, 240)}`);
    }

    const data = await response.json();
    return sanitizeExplanation(extractOutputText(data));
  } finally {
    clearTimeout(timeout);
  }
}

function buildUserPrompt(input, analysis) {
  return [
    "Analyze these LinkedIn job listing signals.",
    "",
    `Title: ${input.title}`,
    `Company: ${input.company}`,
    `Applicants: ${input.applicants}`,
    `Reposted: ${input.reposted}`,
    `Days active: ${input.daysActive}`,
    `Risk score: ${analysis.score}`,
    `Risk label: ${analysis.risk}`,
    `Signals: ${analysis.signals.join(", ") || "None"}`,
    "",
    "Write a concise explanation with:",
    "- confidence summary",
    "- suspicious signals",
    "- neutral explanation",
    "",
    "Job description:",
    input.description
  ].join("\n");
}

function extractOutputText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  const chunks = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === "string") chunks.push(content.text);
    }
  }

  return chunks.join("\n").trim() || "No AI explanation was returned.";
}

function sanitizeExplanation(value) {
  return String(value)
    .replace(/\bfake jobs?\b/gi, "potential low-intent listings")
    .replace(/\bfake listings?\b/gi, "potential low-intent listings")
    .replace(/\bis fake\b/gi, "may show low hiring intent")
    .replace(/\bfake\b/gi, "low-intent")
    .trim();
}

function toSafeString(value, maxLength) {
  return String(value || "").replace(/\u0000/g, "").trim().slice(0, maxLength);
}

function toNonNegativeNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.floor(number);
}

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}
