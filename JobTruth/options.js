const apiUrlInput = document.getElementById("apiUrl");
const saveButton = document.getElementById("save");
const clearButton = document.getElementById("clear");
const status = document.getElementById("status");

chrome.storage.local.get(["jobTruthApiBaseUrl"], (items) => {
  apiUrlInput.value = items.jobTruthApiBaseUrl || "";
});

saveButton.addEventListener("click", async () => {
  await chrome.storage.local.set({
    jobTruthApiBaseUrl: apiUrlInput.value.trim()
  });
  showStatus("Settings saved.");
});

clearButton.addEventListener("click", async () => {
  apiUrlInput.value = "";
  await chrome.storage.local.remove("jobTruthApiBaseUrl");
  showStatus("Backend URL cleared.");
});

function showStatus(message) {
  status.textContent = message;
  setTimeout(() => {
    status.textContent = "";
  }, 1800);
}
