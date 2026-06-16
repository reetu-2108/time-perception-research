const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const ROOT_DIR = path.resolve(__dirname, "..");
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");
const RAW_DATA_DIR = path.join(ROOT_DIR, "data", "raw");
const PROCESSED_DATA_DIR = path.join(ROOT_DIR, "data", "processed");
const COMBINED_CSV_PATH = path.join(PROCESSED_DATA_DIR, "combined_trials.csv");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};

const CSV_COLUMNS = [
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

fs.mkdirSync(RAW_DATA_DIR, { recursive: true });

const server = http.createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/api/sessions") {
    await saveSession(req, res);
    return;
  }

  if (req.method === "GET" && req.url === "/api/dashboard-data") {
    sendJson(res, 200, buildDashboardData());
    return;
  }

  if (req.method === "GET") {
    serveStaticFile(req, res);
    return;
  }

  sendJson(res, 405, { error: "Method not allowed" });
});

server.listen(PORT, HOST, () => {
  console.log(`Time perception app running at http://${HOST}:${PORT}`);
  console.log(`Completed sessions will be saved in ${RAW_DATA_DIR}`);
});

async function saveSession(req, res) {
  try {
    const payload = await readJsonBody(req);
    const session = validateSession(payload);
    const baseName = createSessionBaseName(session);
    const jsonPath = path.join(RAW_DATA_DIR, `${baseName}.json`);
    const csvPath = path.join(RAW_DATA_DIR, `${baseName}.csv`);

    fs.writeFileSync(jsonPath, JSON.stringify(session, null, 2));
    fs.writeFileSync(csvPath, toCsv(session.trials));

    sendJson(res, 201, {
      message: "Session saved",
      files: [
        path.relative(ROOT_DIR, jsonPath),
        path.relative(ROOT_DIR, csvPath),
      ],
    });
  } catch (error) {
    sendJson(res, 400, { error: error.message });
  }
}

function serveStaticFile(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(FRONTEND_DIR, requestedPath));

  if (!filePath.startsWith(FRONTEND_DIR)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  const extension = path.extname(filePath);
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
  });
  fs.createReadStream(filePath).pipe(res);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;

      if (body.length > 1_000_000) {
        reject(new Error("Request body is too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });

    req.on("error", reject);
  });
}

function validateSession(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Session payload is required");
  }

  if (!Array.isArray(payload.trials) || payload.trials.length === 0) {
    throw new Error("Session must include at least one trial");
  }

  const participantId = sanitizeParticipantId(payload.participantId);
  const sessionStartedAt = typeof payload.sessionStartedAt === "string"
    ? payload.sessionStartedAt
    : new Date().toISOString();

  return {
    participantId,
    sessionStartedAt,
    savedAt: new Date().toISOString(),
    trials: payload.trials.map((trial, index) => ({
      ...trial,
      participantId,
      sessionStartedAt,
      trialNumber: Number(trial.trialNumber || index + 1),
    })),
  };
}

function createSessionBaseName(session) {
  const timestamp = session.sessionStartedAt
    .replaceAll(":", "-")
    .replaceAll(".", "-");

  return `time-perception-${session.participantId}-${timestamp}`;
}

function sanitizeParticipantId(value) {
  const fallback = `P${Date.now()}`;
  const participantId = String(value || fallback)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 40);

  return participantId || fallback;
}

function toCsv(trials) {
  const rows = trials.map((trial) => CSV_COLUMNS
    .map((column) => csvCell(trial[column]))
    .join(","));

  return `${CSV_COLUMNS.join(",")}\n${rows.join("\n")}\n`;
}

function buildDashboardData() {
  const rows = loadDashboardRows();
  const participants = new Set(rows.map((row) => row.participantId).filter(Boolean));
  const normalRows = rows.filter((row) => row.condition === "normal");
  const loadRows = rows.filter((row) => row.condition === "cognitive_load");
  const memoryRows = loadRows.filter((row) => row.memoryCorrect !== "");
  const memoryCorrect = memoryRows.filter((row) => row.memoryCorrect === true).length;

  return {
    source: fs.existsSync(COMBINED_CSV_PATH)
      ? path.relative(ROOT_DIR, COMBINED_CSV_PATH)
      : path.relative(ROOT_DIR, RAW_DATA_DIR),
    participantCount: participants.size,
    trialCount: rows.length,
    normal: summarizeCondition(normalRows),
    cognitiveLoad: summarizeCondition(loadRows),
    memoryAccuracy: memoryRows.length === 0 ? null : memoryCorrect / memoryRows.length,
    recentSessions: summarizeRecentSessions(rows),
  };
}

function loadDashboardRows() {
  const csvPaths = fs.existsSync(COMBINED_CSV_PATH)
    ? [COMBINED_CSV_PATH]
    : fs.readdirSync(RAW_DATA_DIR)
      .filter((fileName) => fileName.endsWith(".csv"))
      .map((fileName) => path.join(RAW_DATA_DIR, fileName));

  return csvPaths.flatMap((csvPath) => {
    const text = fs.readFileSync(csvPath, "utf-8");
    return parseCsv(text).map((row) => normalizeDashboardRow(row, path.basename(csvPath)));
  });
}

function normalizeDashboardRow(row, sourceFile) {
  return {
    ...row,
    sourceFile,
    condition: row.condition || "normal",
    durationMs: parseNumber(row.durationMs),
    estimateMs: parseNumber(row.estimateMs),
    errorMs: parseNumber(row.errorMs),
    absoluteErrorMs: parseNumber(row.absoluteErrorMs),
    responseLatencyMs: parseNumber(row.responseLatencyMs),
    memoryCorrect: parseBoolean(row.memoryCorrect),
  };
}

function summarizeCondition(rows) {
  return {
    trialCount: rows.length,
    meanErrorMs: meanNumber(rows.map((row) => row.errorMs)),
    meanAbsoluteErrorMs: meanNumber(rows.map((row) => row.absoluteErrorMs)),
    meanResponseLatencyMs: meanNumber(rows.map((row) => row.responseLatencyMs)),
  };
}

function summarizeRecentSessions(rows) {
  const sessions = new Map();

  rows.forEach((row) => {
    const key = `${row.participantId || "unknown"}-${row.sessionStartedAt || row.sourceFile}`;

    if (!sessions.has(key)) {
      sessions.set(key, {
        participantId: row.participantId || "unknown",
        sessionStartedAt: row.sessionStartedAt || "",
        sourceFile: row.sourceFile,
        trialCount: 0,
      });
    }

    sessions.get(key).trialCount += 1;
  });

  return [...sessions.values()]
    .sort((a, b) => String(b.sessionStartedAt).localeCompare(String(a.sessionStartedAt)))
    .slice(0, 6);
}

function parseCsv(text) {
  const rows = [];
  const table = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      table.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length) {
    row.push(cell);
    table.push(row);
  }

  const headers = table.shift() || [];

  table.forEach((values) => {
    if (values.every((value) => value === "")) return;
    rows.push(Object.fromEntries(headers.map((header, index) => [header, values[index] || ""])));
  });

  return rows;
}

function meanNumber(values) {
  const numbers = values.filter((value) => Number.isFinite(value));

  if (numbers.length === 0) return null;

  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}

function parseNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseBoolean(value) {
  if (value === true || value === false) return value;
  if (typeof value !== "string" || value === "") return "";
  return value.toLowerCase() === "true";
}

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const text = String(value).replaceAll('"', '""');
  return `"${text}"`;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(payload));
}
