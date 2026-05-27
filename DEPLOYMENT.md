# JobTruth Vercel Backend Deployment

This project includes a secure Vercel serverless endpoint:

`POST /api/analyze-job`

The Chrome extension sends job listing signals to this endpoint. The endpoint calculates the risk score server-side, calls OpenAI with `OPENAI_API_KEY`, and returns a safe JSON response.

## 1. Install Vercel CLI

```bash
npm install -g vercel
```

## 2. Log in

```bash
vercel login
```

## 3. Deploy the project

From this folder:

```bash
vercel
```

Follow the prompts. When Vercel asks for the project directory, use the current directory.

## 4. Add environment variables

In the Vercel dashboard:

1. Open your JobTruth project.
2. Go to **Settings**.
3. Open **Environment Variables**.
4. Add:

```text
OPENAI_API_KEY=sk-your-openai-api-key
OPENAI_MODEL=gpt-4o-mini
ALLOWED_ORIGIN=*
```

For stricter CORS after loading the extension, replace `ALLOWED_ORIGIN=*` with your extension origin:

```text
ALLOWED_ORIGIN=chrome-extension://YOUR_EXTENSION_ID
```

You can find the extension ID on `chrome://extensions`.

## 5. Deploy production

```bash
vercel --prod
```

Your backend URL will look like:

```text
https://your-project.vercel.app
```

## 6. Connect Chrome extension

1. Open `chrome://extensions`.
2. Open **JobTruth** details.
3. Click **Extension options**.
4. Paste your Vercel base URL, for example:

```text
https://your-project.vercel.app
```

5. Save.
6. Reload the extension.
7. Refresh the LinkedIn job page and click **Analyze Job**.

## Test request

```bash
curl -X POST https://your-project.vercel.app/api/analyze-job \
  -H "Content-Type: application/json" \
  -d "{\"title\":\"Software Engineer\",\"company\":\"Example Co\",\"description\":\"Fast-paced dynamic environment looking for a passionate team player with excellent communication.\",\"applicants\":650,\"reposted\":true,\"daysActive\":75}"
```

Expected response shape:

```json
{
  "score": 70,
  "risk": "high",
  "signals": [
    "Active more than 60 days",
    "Reposted recently",
    "High applicant count",
    "Generic or buzzword-heavy description"
  ],
  "aiExplanation": "..."
}
```
