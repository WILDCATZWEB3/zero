import { runMonitorCycle } from "./monitor";
import { recordMonitorRun } from "./storage";
import { ensureTelegramWebhook } from "./telegram";

const DEFAULT_INTERVAL_MS = 5 * 60_000;

type SchedulerState = {
  started: boolean;
  running: boolean;
  intervalMs: number;
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastError: string | null;
  lastCheckedTokens: number | null;
  lastNewAlerts: number | null;
};

const globalState = globalThis as typeof globalThis & { __proofScheduler?: SchedulerState };

function state(): SchedulerState {
  if (!globalState.__proofScheduler) {
    globalState.__proofScheduler = {
      started: false,
      running: false,
      intervalMs: DEFAULT_INTERVAL_MS,
      lastStartedAt: null,
      lastFinishedAt: null,
      lastError: null,
      lastCheckedTokens: null,
      lastNewAlerts: null,
    };
  }
  return globalState.__proofScheduler;
}

export function schedulerStatus() {
  const s = state();
  return {
    enabled: process.env.PROOF_MONITOR_DISABLED !== "1",
    started: s.started,
    running: s.running,
    intervalMs: s.intervalMs,
    lastStartedAt: s.lastStartedAt,
    lastFinishedAt: s.lastFinishedAt,
    lastError: s.lastError,
    lastCheckedTokens: s.lastCheckedTokens,
    lastNewAlerts: s.lastNewAlerts,
    note: "The in-process scheduler runs only while this Render instance is awake. A free instance sleeps after inactivity, which pauses monitoring until the next request wakes it. Startup runs one cycle, so a wake-up resumes monitoring.",
  };
}

async function tick(trigger: string) {
  const s = state();
  if (s.running) return;
  s.running = true;
  s.lastStartedAt = new Date().toISOString();
  try {
    const result = await runMonitorCycle();
    s.lastCheckedTokens = result.checkedTokens;
    s.lastNewAlerts = result.newAlerts;
    s.lastError = null;
    s.lastFinishedAt = new Date().toISOString();
    await recordMonitorRun({
      trigger,
      checkedTokens: result.checkedTokens,
      newAlerts: result.newAlerts,
      telegramDelivered: result.telegramDelivered,
    }).catch(() => {});
  } catch (err) {
    s.lastError = err instanceof Error ? err.message : "Monitor cycle failed";
    s.lastFinishedAt = new Date().toISOString();
  } finally {
    s.running = false;
  }
}

export function startBackgroundServices() {
  const s = state();
  if (s.started) return;
  s.started = true;

  const configured = Number(process.env.PROOF_MONITOR_INTERVAL_MS || DEFAULT_INTERVAL_MS);
  s.intervalMs = Number.isFinite(configured) && configured >= 60_000 ? configured : DEFAULT_INTERVAL_MS;

  void ensureTelegramWebhook().catch(() => {});

  if (process.env.PROOF_MONITOR_DISABLED === "1") return;

  const timer = setInterval(() => {
    void tick("scheduler");
  }, s.intervalMs);
  timer.unref?.();

  setTimeout(() => {
    void tick("startup");
  }, 5_000).unref?.();
}
