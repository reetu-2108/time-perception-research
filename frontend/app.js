const DURATIONS_MS = [700, 1000, 1500, 2200, 3000];
const CONDITIONS = {
  NORMAL: "normal",
  COGNITIVE_LOAD: "cognitive_load",
};
const FIXATION_MS = 500;
const MEMORY_DISPLAY_MS = 1400;
const BETWEEN_TRIAL_MS = 650;

const state = {
  participantId: "",
  trials: [],
  currentTrialIndex: 0,
  currentTrialStartedAt: 0,
  sessionStartedAt: "",
};

const screens = {
  setup: document.querySelector("#setup-screen"),
  trial: document.querySelector("#trial-screen"),
  results: document.querySelector("#results-screen"),
};

const setupForm = document.querySelector("#setup-form");
const responseForm = document.querySelector("#response-form");
const participantIdInput = document.querySelector("#participant-id");
const trialCountSelect = document.querySelector("#trial-count");
const trialNumber = document.querySelector("#trial-number");
const trialTotal = document.querySelector("#trial-total");
const conditionLabel = document.querySelector("#condition-label");
const progressFill = document.querySelector("#progress-fill");
const stageMessage = document.querySelector("#stage-message");
const memoryCue = document.querySelector("#memory-cue");
const fixation = document.querySelector("#fixation");
const stimulus = document.querySelector("#stimulus");
const estimateInput = document.querySelector("#estimate-input");
const memoryResponseGroup = document.querySelector("#memory-response-group");
const memoryResponseInput = document.querySelector("#memory-response-input");

const metricTrials = document.querySelector("#metric-trials");
const metricMeanError = document.querySelector("#metric-mean-error");
const metricMeanAbsoluteError = document.querySelector("#metric-mean-absolute-error");
const metricMemoryAccuracy = document.querySelector("#metric-memory-accuracy");
const resultsChart = document.querySelector("#results-chart");
const saveStatus = document.querySelector("#save-status");

document.querySelector("#download-csv").addEventListener("click", downloadCsv);
document.querySelector("#download-json").addEventListener("click", downloadJson);
document.querySelector("#restart").addEventListener("click", restart);

setupForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const trialCount = Number(trialCountSelect.value);
  state.participantId = participantIdInput.value.trim() || createParticipantId();
  state.currentTrialIndex = 0;
  state.sessionStartedAt = new Date().toISOString();
  state.trials = buildTrials(trialCount);

  trialTotal.textContent = String(state.trials.length);
  showScreen("trial");
  runTrial();
});

responseForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const estimateMs = Number(estimateInput.value);
  const trial = state.trials[state.currentTrialIndex];
  const submittedAt = performance.now();

  trial.estimateMs = estimateMs;
  trial.errorMs = estimateMs - trial.durationMs;
  trial.absoluteErrorMs = Math.abs(trial.errorMs);
  trial.memoryResponse = trial.condition === CONDITIONS.COGNITIVE_LOAD
    ? memoryResponseInput.value.trim()
    : "";
  trial.memoryCorrect = trial.condition === CONDITIONS.COGNITIVE_LOAD
    ? trial.memoryResponse === trial.memoryTarget
    : "";
  trial.responseLatencyMs = Math.round(submittedAt - state.currentTrialStartedAt);
  trial.completedAt = new Date().toISOString();

  state.currentTrialIndex += 1;
  estimateInput.value = "";
  memoryResponseInput.value = "";
  responseForm.hidden = true;

  if (state.currentTrialIndex >= state.trials.length) {
    showResults();
    return;
  }

  stageMessage.hidden = false;
  stageMessage.textContent = "Next trial";
  window.setTimeout(runTrial, BETWEEN_TRIAL_MS);
});

function showScreen(name) {
  Object.values(screens).forEach((screen) => screen.classList.remove("active"));
  screens[name].classList.add("active");
}

function buildTrials(count) {
  return shuffle(Array.from({ length: count }, (_, index) => ({
    participantId: state.participantId,
    sessionStartedAt: state.sessionStartedAt,
    trialNumber: index + 1,
    condition: index % 2 === 0 ? CONDITIONS.NORMAL : CONDITIONS.COGNITIVE_LOAD,
    durationMs: DURATIONS_MS[index % DURATIONS_MS.length],
    memoryTarget: index % 2 === 0 ? "" : createMemoryTarget(),
    memoryResponse: "",
    memoryCorrect: "",
    estimateMs: null,
    errorMs: null,
    absoluteErrorMs: null,
    responseLatencyMs: null,
    shownAt: null,
    completedAt: null,
    userAgent: navigator.userAgent,
  }))).map((trial, index) => ({
    ...trial,
    trialNumber: index + 1,
  }));
}

function runTrial() {
  const trial = state.trials[state.currentTrialIndex];

  trialNumber.textContent = String(state.currentTrialIndex + 1);
  conditionLabel.textContent = trial.condition === CONDITIONS.COGNITIVE_LOAD ? "Memory trial" : "Normal trial";
  conditionLabel.classList.toggle("load", trial.condition === CONDITIONS.COGNITIVE_LOAD);
  progressFill.style.width = `${(state.currentTrialIndex / state.trials.length) * 100}%`;
  responseForm.hidden = true;
  memoryResponseGroup.hidden = trial.condition !== CONDITIONS.COGNITIVE_LOAD;
  memoryResponseInput.required = trial.condition === CONDITIONS.COGNITIVE_LOAD;
  memoryCue.hidden = true;
  stimulus.hidden = true;
  stageMessage.hidden = false;
  fixation.hidden = true;

  if (trial.condition === CONDITIONS.COGNITIVE_LOAD) {
    stageMessage.textContent = "Remember this number while estimating the circle duration.";
    memoryCue.textContent = trial.memoryTarget;
    memoryCue.hidden = false;

    window.setTimeout(() => {
      memoryCue.hidden = true;
      runFixationAndStimulus(trial);
    }, MEMORY_DISPLAY_MS);
    return;
  }

  runFixationAndStimulus(trial);
}

function runFixationAndStimulus(trial) {
  stageMessage.textContent = "Focus on the plus sign. The circle will appear next.";
  fixation.hidden = false;

  window.setTimeout(() => {
    fixation.hidden = true;
    stimulus.hidden = false;
    stageMessage.hidden = false;
    stageMessage.textContent = trial.condition === CONDITIONS.COGNITIVE_LOAD
      ? "Keep the number in mind while estimating the circle duration."
      : "Estimate the circle duration. Do not count out loud.";
    trial.shownAt = new Date().toISOString();
    state.currentTrialStartedAt = performance.now();

    window.setTimeout(() => {
      stimulus.hidden = true;
      stageMessage.hidden = false;
      stageMessage.textContent = trial.condition === CONDITIONS.COGNITIVE_LOAD
        ? "Now enter the circle duration and the number you remembered."
        : "Now type your estimate in milliseconds. 1000 ms = 1 second.";
      responseForm.hidden = false;
      estimateInput.focus();
    }, trial.durationMs);
  }, FIXATION_MS);
}

function showResults() {
  progressFill.style.width = "100%";
  showScreen("results");

  const completed = state.trials.filter((trial) => Number.isFinite(trial.errorMs));
  const meanError = mean(completed.map((trial) => trial.errorMs));
  const meanAbsoluteError = mean(completed.map((trial) => trial.absoluteErrorMs));
  const memoryTrials = completed.filter((trial) => trial.condition === CONDITIONS.COGNITIVE_LOAD);
  const memoryAccuracy = memoryTrials.length === 0
    ? 0
    : (memoryTrials.filter((trial) => trial.memoryCorrect).length / memoryTrials.length) * 100;

  metricTrials.textContent = String(completed.length);
  metricMeanError.textContent = `${Math.round(meanError)} ms`;
  metricMeanAbsoluteError.textContent = `${Math.round(meanAbsoluteError)} ms`;
  metricMemoryAccuracy.textContent = `${Math.round(memoryAccuracy)}%`;

  drawChart(completed);
  saveSession();
}

function drawChart(trials) {
  const ctx = resultsChart.getContext("2d");
  const width = resultsChart.width;
  const height = resultsChart.height;
  const padding = { top: 54, right: 30, bottom: 56, left: 76 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxDuration = roundUpToNiceNumber(Math.max(...trials.flatMap((trial) => [trial.durationMs, trial.estimateMs]), 1000));

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  drawChartTitle(ctx, padding);
  drawGrid(ctx, padding, plotWidth, plotHeight, maxDuration);
  drawSeries(ctx, trials, "durationMs", "#0f766e", padding, plotWidth, plotHeight, maxDuration, "actual");
  drawSeries(ctx, trials, "estimateMs", "#9f315e", padding, plotWidth, plotHeight, maxDuration, "estimate");
  drawLegend(ctx, width, padding);

  ctx.fillStyle = "#5e675f";
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Trial number", padding.left + plotWidth / 2, height - 16);
  ctx.textAlign = "left";
  ctx.save();
  ctx.translate(18, height / 2 + 35);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.fillText("Duration in milliseconds", 0, 0);
  ctx.restore();
}

function drawChartTitle(ctx, padding) {
  ctx.fillStyle = "#17201a";
  ctx.font = "800 20px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Actual vs Estimated Duration", padding.left, 28);

  ctx.fillStyle = "#5e675f";
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.fillText("Lower distance between lines means more accurate estimation.", padding.left, 46);
}

function drawGrid(ctx, padding, plotWidth, plotHeight, maxDuration) {
  const tickCount = 5;

  ctx.strokeStyle = "#d9d2c3";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + plotHeight);
  ctx.lineTo(padding.left + plotWidth, padding.top + plotHeight);
  ctx.stroke();

  ctx.fillStyle = "#5e675f";
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (let tick = 0; tick <= tickCount; tick += 1) {
    const value = (maxDuration / tickCount) * tick;
    const y = padding.top + plotHeight - (value / maxDuration) * plotHeight;

    ctx.strokeStyle = tick === 0 ? "#c8bfad" : "#ece7dc";
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + plotWidth, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(value)}`, padding.left - 12, y);
  }
}

function drawLegend(ctx, width, padding) {
  const items = [
    { label: "Actual duration", color: "#0f766e" },
    { label: "Participant estimate", color: "#9f315e" },
  ];
  const startX = width - padding.right - 300;
  const y = 26;

  ctx.font = "700 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  items.forEach((item, index) => {
    const x = startX + index * 148;

    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 26, y);
    ctx.stroke();

    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(x + 13, y, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#17201a";
    ctx.fillText(item.label, x + 34, y);
  });
}

function drawSeries(ctx, trials, key, color, padding, plotWidth, plotHeight, maxDuration, type) {
  const xStep = trials.length > 1 ? plotWidth / (trials.length - 1) : plotWidth;

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = type === "actual" ? 3 : 2.5;
  ctx.setLineDash(type === "actual" ? [] : [8, 7]);
  ctx.beginPath();

  trials.forEach((trial, index) => {
    const x = padding.left + xStep * index;
    const y = padding.top + plotHeight - (trial[key] / maxDuration) * plotHeight;

    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  ctx.stroke();
  ctx.setLineDash([]);

  trials.forEach((trial, index) => {
    const x = padding.left + xStep * index;
    const y = padding.top + plotHeight - (trial[key] / maxDuration) * plotHeight;

    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, type === "actual" ? 4.5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

function roundUpToNiceNumber(value) {
  const step = value <= 2000 ? 500 : 1000;
  return Math.ceil(value / step) * step;
}

function downloadCsv() {
  const columns = [
    "participantId",
    "sessionStartedAt",
    "trialNumber",
    "condition",
    "durationMs",
    "memoryTarget",
    "memoryResponse",
    "memoryCorrect",
    "estimateMs",
    "errorMs",
    "absoluteErrorMs",
    "responseLatencyMs",
    "shownAt",
    "completedAt",
    "userAgent",
  ];

  const rows = state.trials.map((trial) => columns.map((column) => csvCell(trial[column])).join(","));
  const csv = [columns.join(","), ...rows].join("\n");
  downloadFile(csv, `time-perception-${state.participantId}.csv`, "text/csv");
}

function downloadJson() {
  downloadFile(JSON.stringify(createSessionPayload(), null, 2), `time-perception-${state.participantId}.json`, "application/json");
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function restart() {
  saveStatus.className = "save-status";
  saveStatus.textContent = "Saving session to dataset...";
  showScreen("setup");
}

async function saveSession() {
  if (window.location.protocol === "file:") {
    saveStatus.className = "save-status error";
    saveStatus.textContent = "Automatic saving needs the local server. Use Download CSV for this run.";
    return;
  }

  saveStatus.className = "save-status";
  saveStatus.textContent = "Saving session to dataset...";

  try {
    const response = await fetch("/api/sessions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(createSessionPayload()),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Save failed");
    }

    saveStatus.className = "save-status success";
    saveStatus.textContent = `Saved to ${result.files.join(" and ")}`;
  } catch (error) {
    saveStatus.className = "save-status error";
    saveStatus.textContent = `Could not save automatically: ${error.message}. Use Download CSV as backup.`;
  }
}

function createSessionPayload() {
  return {
    participantId: state.participantId,
    sessionStartedAt: state.sessionStartedAt,
    exportedAt: new Date().toISOString(),
    trials: state.trials,
  };
}

function createParticipantId() {
  return `P${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function createMemoryTarget() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function shuffle(items) {
  const copy = [...items];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }

  return copy;
}

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const text = String(value).replaceAll('"', '""');
  return `"${text}"`;
}
