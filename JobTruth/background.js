chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "JOBTRUTH_ANALYZE_AI") return false;

  analyzeWithBackend(message.payload)
    .then((result) => sendResponse(result))
    .catch((error) => sendResponse({
      ok: false,
      explanation: `AI explanation unavailable: ${error.message}`
    }));

  return true;
});

async function analyzeWithBackend(payload) {
  const { jobTruthApiBaseUrl } = await chrome.storage.local.get(["jobTruthApiBaseUrl"]);

  if (!jobTruthApiBaseUrl) {
    return {
      ok: false,
      explanation: "Add your deployed JobTruth API URL in extension options to enable AI explanations."
    };
  }

  const endpoint = `${jobTruthApiBaseUrl.replace(/\/+$/, "")}/api/analyze-job`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: payload.title || "",
        company: payload.company || "",
        description: payload.description || "",
        applicants: Number(payload.trust?.applicants || 0),
        reposted: Boolean(payload.reposted),
        daysActive: Number(payload.trust?.activeDays || 0)
      })
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Backend request failed (${response.status}): ${body.slice(0, 180)}`);
    }

    const data = await response.json();

    return {
      ok: true,
      explanation: data.aiExplanation || "No AI explanation was returned.",
      backendAnalysis: data
    };
  } finally {
    clearTimeout(timeout);
  }
}
