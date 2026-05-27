# JobTruth

JobTruth has two parts:

1. `JobTruth/` - Chrome Manifest V3 extension.
2. `api/analyze-job.js` - secure Vercel serverless backend for hiring trust analysis.

The extension extracts LinkedIn job signals and sends them to the backend. The backend calculates risk, calls OpenAI with `OPENAI_API_KEY`, and returns a neutral hiring-intent explanation.

## Deploy backend

See `DEPLOYMENT.md`.

## Load extension locally

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select `C:\Users\furka\Documents\city_card_deck\JobTruth`.
5. Open **JobTruth > Details > Extension options**.
6. Paste your deployed Vercel base URL.
7. Refresh a LinkedIn job page and click **Analyze Job**.
