const dataSource = document.querySelector("#data-source");
const participantCount = document.querySelector("#participant-count");
const trialCount = document.querySelector("#trial-count");
const normalMae = document.querySelector("#normal-mae");
const loadMae = document.querySelector("#load-mae");
const memoryAccuracy = document.querySelector("#memory-accuracy");
const recentSessions = document.querySelector("#recent-sessions");
const conditionChart = document.querySelector("#condition-chart");

loadDashboard();

async function loadDashboard() {
  try {
    const response = await fetch("/api/dashboard-data");
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Could not load dashboard data");
    }

    renderDashboard(data);
  } catch (error) {
    dataSource.textContent = `Dashboard data unavailable: ${error.message}`;
    drawEmptyChart();
  }
}

function renderDashboard(data) {
  dataSource.textContent = `Dataset source: ${data.source}`;
  participantCount.textContent = data.participantCount;
  trialCount.textContent = data.trialCount;
  normalMae.textContent = formatMs(data.normal.meanAbsoluteErrorMs);
  loadMae.textContent = formatMs(data.cognitiveLoad.meanAbsoluteErrorMs);
  memoryAccuracy.textContent = data.memoryAccuracy === null
    ? "n/a"
    : `${Math.round(data.memoryAccuracy * 100)}%`;

  renderRecentSessions(data.recentSessions);
  drawConditionChart(data);
}

function renderRecentSessions(sessions) {
  recentSessions.innerHTML = "";

  if (sessions.length === 0) {
    const row = document.createElement("tr");
    row.innerHTML = '<td colspan="4">No saved sessions yet.</td>';
    recentSessions.append(row);
    return;
  }

  sessions.forEach((session) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${escapeHtml(session.participantId)}</td>
      <td>${session.trialCount}</td>
      <td>${escapeHtml(formatDate(session.sessionStartedAt))}</td>
      <td>${escapeHtml(session.sourceFile)}</td>
    `;
    recentSessions.append(row);
  });
}

function drawConditionChart(data) {
  const series = [
    {
      label: "Mean error",
      values: [data.normal.meanErrorMs, data.cognitiveLoad.meanErrorMs],
      color: "#0f766e",
    },
    {
      label: "Mean absolute error",
      values: [data.normal.meanAbsoluteErrorMs, data.cognitiveLoad.meanAbsoluteErrorMs],
      color: "#9f315e",
    },
  ];
  const labels = ["Normal", "Memory"];
  const values = series.flatMap((item) => item.values).filter((value) => value !== null);

  if (values.length === 0) {
    drawEmptyChart();
    return;
  }

  const ctx = conditionChart.getContext("2d");
  const width = conditionChart.width;
  const height = conditionChart.height;
  const padding = { top: 48, right: 32, bottom: 58, left: 78 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = roundUp(Math.max(...values, 100));
  const groupWidth = plotWidth / labels.length;
  const barWidth = 72;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  drawChartGrid(ctx, padding, plotWidth, plotHeight, maxValue);

  labels.forEach((label, labelIndex) => {
    const groupCenter = padding.left + groupWidth * labelIndex + groupWidth / 2;

    series.forEach((item, seriesIndex) => {
      const value = item.values[labelIndex];
      if (value === null) return;

      const x = groupCenter + (seriesIndex === 0 ? -barWidth - 5 : 5);
      const barHeight = Math.abs(value) / maxValue * plotHeight;
      const y = padding.top + plotHeight - barHeight;

      ctx.fillStyle = item.color;
      ctx.fillRect(x, y, barWidth, barHeight);
      ctx.fillStyle = "#17201a";
      ctx.font = "700 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${Math.round(value)} ms`, x + barWidth / 2, y - 8);
    });

    ctx.fillStyle = "#17201a";
    ctx.font = "800 13px system-ui, sans-serif";
    ctx.fillText(label, groupCenter, height - 20);
  });

  drawLegend(ctx, series, width, padding.top - 26);
}

function drawChartGrid(ctx, padding, plotWidth, plotHeight, maxValue) {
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

  for (let tick = 0; tick <= 5; tick += 1) {
    const value = maxValue / 5 * tick;
    const y = padding.top + plotHeight - value / maxValue * plotHeight;

    ctx.strokeStyle = tick === 0 ? "#c8bfad" : "#ece7dc";
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + plotWidth, y);
    ctx.stroke();
    ctx.fillText(String(Math.round(value)), padding.left - 12, y);
  }
}

function drawLegend(ctx, series, width, y) {
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = "700 12px system-ui, sans-serif";

  series.forEach((item, index) => {
    const x = width - 330 + index * 150;
    ctx.fillStyle = item.color;
    ctx.fillRect(x, y - 6, 18, 12);
    ctx.fillStyle = "#17201a";
    ctx.fillText(item.label, x + 26, y);
  });
}

function drawEmptyChart() {
  const ctx = conditionChart.getContext("2d");
  ctx.clearRect(0, 0, conditionChart.width, conditionChart.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, conditionChart.width, conditionChart.height);
  ctx.fillStyle = "#5e675f";
  ctx.font = "800 18px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("No trial data yet", conditionChart.width / 2, conditionChart.height / 2);
}

function formatMs(value) {
  return value === null ? "n/a" : `${Math.round(value)} ms`;
}

function formatDate(value) {
  if (!value) return "n/a";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function roundUp(value) {
  const step = value <= 1000 ? 250 : 500;
  return Math.ceil(value / step) * step;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
