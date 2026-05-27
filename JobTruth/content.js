(function () {
  const ROOT_ID = "jobtruth-root";
  const PANEL_ID = "jobtruth-panel";

  if (window.location.hostname.replace(/^www\./, "") !== "linkedin.com") return;
  if (!window.location.pathname.startsWith("/jobs/")) return;
  if (document.getElementById(ROOT_ID)) return;

  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.innerHTML = `
    <button class="jt-button" type="button" aria-expanded="false" aria-controls="${PANEL_ID}">
      <span class="jt-button-icon" aria-hidden="true">JT</span>
      <span>Analyze Job</span>
    </button>
    <section id="${PANEL_ID}" class="jt-panel" aria-live="polite" hidden>
      <div class="jt-panel-header">
        <div>
          <p class="jt-eyebrow">JobTruth</p>
          <h2>Hiring Trust Analysis</h2>
        </div>
        <button class="jt-close" type="button" aria-label="Close JobTruth panel">x</button>
      </div>
      <div class="jt-content"></div>
    </section>
  `;

  document.documentElement.appendChild(root);

  const button = root.querySelector(".jt-button");
  const panel = root.querySelector(".jt-panel");
  const close = root.querySelector(".jt-close");
  const content = root.querySelector(".jt-content");

  button.addEventListener("click", () => {
    if (!panel.hidden) {
      hidePanel();
      return;
    }

    const data = analyzeJob();
    data.trust = buildTrustAnalysis(data);
    content.innerHTML = renderAnalysis(data);
    showPanel();
    requestAiExplanation(data);
  });

  close.addEventListener("click", hidePanel);

  root.addEventListener("click", async (event) => {
    const copyButton = event.target.closest(".jt-copy");
    if (!copyButton) return;

    const description = content.querySelector(".jt-description pre")?.innerText || "";
    await navigator.clipboard.writeText(description);
    copyButton.textContent = "Copied";
    setTimeout(() => {
      copyButton.textContent = "Copy";
    }, 1400);
  });

  function showPanel() {
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
  }

  function hidePanel() {
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }

  function analyzeJob() {
    const pageText = getJobPageText();

    return {
      title: getJobTitle(),
      company: getCompanyName(),
      applicantCount: getApplicantCount(pageText),
      reposted: isReposted(pageText),
      postedAge: getPostedAge(pageText),
      description: getDescription()
    };
  }

  function buildTrustAnalysis(data) {
    let risk = 0;
    const signals = [];
    const activeDays = parsePostedAgeDays(data.postedAge);
    const applicants = parseApplicantNumber(data.applicantCount);
    const generic = getGenericDescriptionSignal(data.description);

    if (activeDays !== null && activeDays > 60) {
      risk += 20;
      signals.push({
        icon: "D",
        title: "Long active duration",
        detail: `Listing appears active for about ${activeDays} days.`
      });
    }

    if (data.reposted) {
      risk += 25;
      signals.push({
        icon: "R",
        title: "Reposting behavior",
        detail: "The listing includes reposting language."
      });
    }

    if (applicants !== null && applicants > 500) {
      risk += 15;
      signals.push({
        icon: "A",
        title: "High applicant volume",
        detail: `${applicants}+ applicants or applications detected.`
      });
    }

    if (generic.isGeneric) {
      risk += 10;
      signals.push({
        icon: "G",
        title: "Generic description",
        detail: generic.reason
      });
    }

    risk = Math.min(risk, 100);

    return {
      risk,
      score: 100 - risk,
      badge: getRiskBadge(risk),
      signals,
      activeDays,
      applicants,
      genericDescription: generic.isGeneric
    };
  }

  function getRiskBadge(risk) {
    if (risk <= 25) return { label: "Low Risk", tone: "low" };
    if (risk <= 55) return { label: "Medium Risk", tone: "medium" };
    return { label: "High Risk", tone: "high" };
  }

  function getGenericDescriptionSignal(description) {
    const text = normalizeForSearch(description).toLowerCase();
    if (!text || text === "not found") return { isGeneric: true, reason: "The job description was not available to inspect." };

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
    const matches = buzzwords.filter((word) => text.includes(word));
    const shortDescription = text.length < 700;
    const thinResponsibilities = !/(responsibilities|requirements|qualifications|what you'?ll do|what we'?re looking for|sorumluluk|gereksinim|nitelik)/i.test(text);

    if (matches.length >= 4) {
      return { isGeneric: true, reason: `Buzzword-heavy language detected: ${matches.slice(0, 4).join(", ")}.` };
    }

    if (shortDescription && thinResponsibilities) {
      return { isGeneric: true, reason: "The description is short and lacks concrete responsibility or requirement sections." };
    }

    return { isGeneric: false, reason: "Description has enough specific detail for the rule-based check." };
  }

  async function requestAiExplanation(data) {
    updateAiExplanation("Analyzing hiring signals...", true);

    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      updateAiExplanation("AI explanation is available only when the extension is running in Chrome.", false);
      return;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        type: "JOBTRUTH_ANALYZE_AI",
        payload: {
          title: data.title,
          company: data.company,
          applicantCount: data.applicantCount,
          reposted: data.reposted,
          postedAge: data.postedAge,
          trust: data.trust,
          description: data.description.slice(0, 5000)
        }
      });

      updateAiExplanation(response?.explanation || "AI explanation was not returned.", false);
    } catch (error) {
      updateAiExplanation(`AI explanation unavailable: ${error.message}`, false);
    }
  }

  function updateAiExplanation(message, isLoading) {
    const node = content.querySelector(".jt-ai-body");
    if (!node) return;

    node.classList.toggle("jt-loading", isLoading);
    node.innerHTML = isLoading
      ? `<span class="jt-spinner" aria-hidden="true"></span><span>${escapeHtml(message)}</span>`
      : `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>`;
  }

  function getJobTitle() {
    return getTextFromSelectors([
      ".job-details-jobs-unified-top-card__job-title h1",
      ".jobs-unified-top-card__job-title h1",
      ".job-details-jobs-unified-top-card__job-title",
      ".jobs-unified-top-card__job-title",
      "h1"
    ]) || "Not found";
  }

  function getCompanyName() {
    return getTextFromSelectors([
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name a",
      ".jobs-unified-top-card__company-name",
      ".jobs-details-top-card__company-url",
      ".jobs-details-top-card__company-info a"
    ]) || "Not found";
  }

  function getApplicantCount(text) {
    const normalized = normalizeForSearch(text);
    const candidateText = getApplicantCandidateText(normalized);
    const patterns = [
      { regex: /(\d[\d,.\s]*)\s+ki\u015fi\s+ba\u015fvurdu/i, format: (match) => `${cleanCount(match[1])} kisi basvurdu` },
      { regex: /(\d[\d,.\s]*)\s+ki\u015fi\s+ba\u015fvuru\s+yapt\u0131/i, format: (match) => `${cleanCount(match[1])} kisi basvuru yapti` },
      { regex: /(\d[\d,.\s]*)\s+ba\u015fvurudan\s+fazla/i, format: (match) => `${cleanCount(match[1])}+ basvuru` },
      { regex: /(\d[\d,.\s]*)\+?\s+ba\u015fvurudan\s+fazla/i, format: (match) => `${cleanCount(match[1])}+ basvuru` },
      { regex: /over\s+(\d[\d,.\s]*)\s+applicants?/i, format: (match) => `Over ${cleanCount(match[1])} applicants` },
      { regex: /be among the first\s+(\d[\d,.\s]*)\s+applicants?/i, format: (match) => `${cleanCount(match[1])} applicants` },
      { regex: /see how you compare to\s+(\d[\d,.\s]*)\s+applicants?/i, format: (match) => `${cleanCount(match[1])} applicants` },
      { regex: /(\d[\d,.\s]*)\+?\s+applicants?/i, format: (match) => `${cleanCount(match[1])} applicant${cleanCount(match[1]) === "1" ? "" : "s"}` },
      { regex: /(\d[\d,.\s]*)\s+people\s+(?:have\s+)?clicked\s+apply/i, format: (match) => `${cleanCount(match[1])} people clicked apply` },
      { regex: /(\d[\d,.\s]*)\s+(?:ba\u015fvuran|aday)/i, format: (match) => `${cleanCount(match[1])} basvuran` },
      { regex: /(\d[\d,.\s]*)\s+ba\u015fvuru/i, format: (match) => `${cleanCount(match[1])} basvuru` }
    ];

    for (const chunk of candidateText) {
      for (const pattern of patterns) {
        const match = chunk.match(pattern.regex);
        if (match) return pattern.format(match);
      }
    }

    if (/be among the first applicants/i.test(normalized)) return "Be among the first applicants";
    if (/ilk ba\u015fvuranlardan/i.test(normalized)) return "Ilk basvuranlardan";
    return "Not found";
  }

  function isReposted(text) {
    const normalized = normalizeForSearch(text);

    return [
      /\breposted\b/i,
      /\brepost\b/i,
      /\bre-listed\b/i,
      /\bposted again\b/i,
      /yeniden\s+yay\u0131nland(?:\u0131|\u0131\u011f\u0131|\u0131\u011f\u0131n\u0131|an)/i,
      /tekrar\s+yay\u0131nland(?:\u0131|\u0131\u011f\u0131|\u0131\u011f\u0131n\u0131|an)/i,
      /yeniden\s+payla\u015f(?:\u0131ld\u0131|\u0131ld\u0131\u011f\u0131|\u0131ld\u0131\u011f\u0131n\u0131|\u0131lan)/i,
      /tekrar\s+payla\u015f(?:\u0131ld\u0131|\u0131ld\u0131\u011f\u0131|\u0131ld\u0131\u011f\u0131n\u0131|\u0131lan)/i
    ].some((pattern) => pattern.test(normalized));
  }

  function getPostedAge(text) {
    const normalized = normalizeForSearch(text);
    const candidateText = [
      ...splitUsefulChunks(getTopCardText()),
      ...splitUsefulChunks(normalized)
    ];
    const patterns = [
      /\breposted\s+((?:\d+\+?\s+)?(?:minute|hour|day|week|month|year)s?\s+ago)\b/i,
      /\bposted\s+((?:\d+\+?\s+)?(?:minute|hour|day|week|month|year)s?\s+ago)\b/i,
      /\b((?:\d+\+?\s+)?(?:minute|hour|day|week|month|year)s?\s+ago)\b/i,
      /((?:\d+\+?\s*)?(?:dakika|saat|g\u00fcn|hafta|ay|y\u0131l)\s+\u00f6nce)\s+(?:yay\u0131nland\u0131|yay\u0131nlanan|payla\u015f\u0131ld\u0131|payla\u015f\u0131lan|ilan edildi)/i,
      /(?:yay\u0131nland\u0131|yay\u0131nlanan|payla\u015f\u0131ld\u0131|payla\u015f\u0131lan|ilan edildi)\s+((?:\d+\+?\s*)?(?:dakika|saat|g\u00fcn|hafta|ay|y\u0131l)\s+\u00f6nce)/i,
      /((?:\d+\+?\s*)?(?:dakika|saat|g\u00fcn|hafta|ay|y\u0131l)\s+\u00f6nce)/i,
      /\b(today|just now)\b/i,
      /\b(bug\u00fcn|az \u00f6nce|\u015fimdi)\b/i
    ];

    for (const chunk of candidateText) {
      if (!/(posted|reposted|yay\u0131n|payla\u015f|ilan|ago|\u00f6nce|today|bug\u00fcn|az \u00f6nce|\u015fimdi)/i.test(chunk)) continue;
      for (const pattern of patterns) {
        const match = chunk.match(pattern);
        if (match) return normalizePostedAge(match[1] || match[0]);
      }
    }

    return "Not found";
  }

  function parsePostedAgeDays(value) {
    const text = normalizeForSearch(value).toLowerCase();
    const amount = Number((text.match(/\d+/) || ["1"])[0]);
    if (!text || text === "not found") return null;
    if (/just now|today|bug\u00fcn|az \u00f6nce|\u015fimdi|minute|hour|dakika|saat/.test(text)) return 0;
    if (/day|g\u00fcn/.test(text)) return amount;
    if (/week|hafta/.test(text)) return amount * 7;
    if (/month|ay/.test(text)) return amount * 30;
    if (/year|y\u0131l/.test(text)) return amount * 365;
    return null;
  }

  function parseApplicantNumber(value) {
    const match = normalizeForSearch(value).match(/\d[\d,.\s]*/);
    if (!match) return null;
    const cleaned = match[0].replace(/[^\d]/g, "");
    return cleaned ? Number(cleaned) : null;
  }

  function getDescription() {
    for (const selector of [
      ".jobs-description-content__text",
      ".jobs-box__html-content",
      "#job-details",
      ".jobs-description__content",
      ".description__text"
    ]) {
      const text = normalizeText(document.querySelector(selector)?.innerText);
      if (text) return text;
    }

    return "Not found";
  }

  function getTextFromSelectors(selectors) {
    for (const selector of selectors) {
      const text = normalizeText(document.querySelector(selector)?.innerText);
      if (text) return text;
    }
    return "";
  }

  function getJobPageText() {
    const selectors = [
      ".job-details-jobs-unified-top-card__primary-description-container",
      ".job-details-jobs-unified-top-card__tertiary-description-container",
      ".job-details-jobs-unified-top-card__job-insight",
      ".jobs-unified-top-card__primary-description",
      ".jobs-unified-top-card__subtitle-secondary-grouping",
      ".jobs-unified-top-card__job-insight",
      ".jobs-details-top-card__content-container",
      ".jobs-details-top-card__job-info",
      "[class*='jobs-unified-top-card']",
      "[class*='job-details-jobs-unified-top-card']",
      "[class*='job-insight']"
    ];

    const chunks = selectors
      .flatMap((selector) => Array.from(document.querySelectorAll(selector)))
      .map((node) => normalizeText(node.innerText))
      .filter(Boolean);

    chunks.push(normalizeText(document.body.innerText || ""));
    return Array.from(new Set(chunks)).join("\n");
  }

  function getTopCardText() {
    return Array.from(document.querySelectorAll([
      ".job-details-jobs-unified-top-card__primary-description-container",
      ".job-details-jobs-unified-top-card__tertiary-description-container",
      ".job-details-jobs-unified-top-card__job-insight",
      ".jobs-unified-top-card__primary-description",
      ".jobs-unified-top-card__subtitle-secondary-grouping",
      ".jobs-unified-top-card__job-insight",
      ".jobs-details-top-card__content-container",
      ".jobs-details-top-card__job-info",
      "[class*='jobs-unified-top-card']",
      "[class*='job-details-jobs-unified-top-card']"
    ].join(",")))
      .map((node) => normalizeText(node.innerText))
      .filter(Boolean)
      .join("\n");
  }

  function getApplicantCandidateText(text) {
    const chunks = splitUsefulChunks(text).filter((chunk) =>
      /(applicant|clicked apply|ba\u015fvuru|ba\u015fvuran|aday|ki\u015fi ba\u015fvurdu)/i.test(chunk)
    );

    return chunks.length ? chunks : [text];
  }

  function splitUsefulChunks(text) {
    return normalizeText(text)
      .split(/\n|\u2022|\||\u00b7|(?<=\.)\s+/)
      .map((chunk) => normalizeForSearch(chunk))
      .filter(Boolean);
  }

  function normalizeForSearch(value) {
    return normalizeText(value).replace(/\s+/g, " ");
  }

  function cleanCount(value) {
    return String(value).replace(/\s+/g, " ").trim();
  }

  function normalizePostedAge(value) {
    return String(value)
      .replace(/\s+/g, " ")
      .replace(/^\s*posted\s+/i, "")
      .replace(/^\s*reposted\s+/i, "")
      .trim();
  }

  function normalizeText(value) {
    return (value || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function renderAnalysis(data) {
    const fields = [
      ["Job title", data.title],
      ["Company", data.company],
      ["Applicant count", data.applicantCount],
      ["Reposted", data.reposted ? "Yes" : "No"],
      ["Open for", data.postedAge]
    ];
    const trust = data.trust;

    return `
      <section class="jt-score-card jt-risk-${trust.badge.tone}">
        <div class="jt-score-ring" style="--jt-score:${trust.score}">
          <strong>${trust.score}</strong>
          <span>/100</span>
        </div>
        <div class="jt-score-copy">
          <div class="jt-score-topline">
            <h3>Job Trust Score</h3>
            <span class="jt-risk-badge">${escapeHtml(trust.badge.label)}</span>
          </div>
          <p>Rule-based estimate of hiring intent signals. Higher score means fewer detected risk signals.</p>
        </div>
      </section>

      <div class="jt-grid">
        ${fields.map(([label, value]) => `
          <article class="jt-field">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
          </article>
        `).join("")}
      </div>

      <section class="jt-section">
        <div class="jt-section-title">
          <h3>Suspicious signals</h3>
          <span>${trust.risk}/100 risk</span>
        </div>
        <div class="jt-signal-list">
          ${(trust.signals.length ? trust.signals : [{
            icon: "OK",
            title: "No major risk signals",
            detail: "The rule-based scan did not detect strong low-intent signals."
          }]).map((signal) => `
            <article class="jt-signal">
              <span class="jt-signal-icon">${escapeHtml(signal.icon)}</span>
              <div>
                <strong>${escapeHtml(signal.title)}</strong>
                <p>${escapeHtml(signal.detail)}</p>
              </div>
            </article>
          `).join("")}
        </div>
      </section>

      <section class="jt-section jt-ai-section">
        <div class="jt-section-title">
          <h3>AI Explanation</h3>
          <span>OpenAI</span>
        </div>
        <div class="jt-ai-body jt-loading">
          <span class="jt-spinner" aria-hidden="true"></span>
          <span>Analyzing hiring signals...</span>
        </div>
      </section>

      <div class="jt-description">
        <div class="jt-description-header">
          <h3>Full job description</h3>
          <button class="jt-copy" type="button">Copy</button>
        </div>
        <pre>${escapeHtml(data.description)}</pre>
      </div>
    `;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
})();
