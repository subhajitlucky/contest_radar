#!/usr/bin/env node
/**
 * ContestRadar Radar Arena judge worker.
 *
 * Dependency-free Node 22 script. Claims queued code submissions over HTTP,
 * executes untrusted code in hardened ephemeral Docker containers, compares
 * outputs on the host, and posts verdicts. Never exposes tokens or hidden test
 * outputs to sandboxed submissions.
 */

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = parseArgs(process.argv.slice(2));
const WORKER_URL = (process.env.JUDGE_WORKER_URL ?? "http://127.0.0.1:3100").replace(/\/+$/, "");
const WORKER_TOKEN = process.env.JUDGE_WORKER_TOKEN ?? "";
const SANDBOX_IMAGE = process.env.JUDGE_SANDBOX_IMAGE ?? "contestradar-judge-sandbox:latest";
const DOCKER_BIN = process.env.JUDGE_DOCKER_BIN ?? "docker";
const WORKER_ID =
  process.env.JUDGE_WORKER_ID?.trim() || `${os.hostname()}-${process.pid}-${randomBytes(3).toString("hex")}`;
const MAX_OUTPUT_BYTES = 256 * 1024;
const COMPILE_TIMEOUT_MS = 30_000;
// Docker container creation, image layer mounts, and process launch can spike on
// busy shared CI runners. Per-test time limits are enforced from the in-container
// bash `time` measurement, while this grace only sizes the outer kill timer.
const SANDBOX_STARTUP_GRACE_MS = 5_000;
const RUNTIME_MARKER = "__CR_RUNTIME__";
const WORKER_VERSION = "1.3.0";
let lastHeartbeatAt = 0;

function parseArgs(argv) {
  const parsed = {
    once: false,
    maxSeconds: 0,
    pollMs: 1500,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--once") parsed.once = true;
    else if (item === "--help" || item === "-h") parsed.help = true;
    else if (item.startsWith("--max-seconds=")) parsed.maxSeconds = Number(item.split("=")[1]);
    else if (item === "--max-seconds") parsed.maxSeconds = Number(argv[++index]);
    else if (item.startsWith("--poll-ms=")) parsed.pollMs = Number(item.split("=")[1]);
    else if (item === "--poll-ms") parsed.pollMs = Number(argv[++index]);
  }
  if (!Number.isFinite(parsed.maxSeconds) || parsed.maxSeconds < 0) parsed.maxSeconds = 0;
  if (!Number.isFinite(parsed.pollMs) || parsed.pollMs < 200) parsed.pollMs = 1500;
  return parsed;
}

function log(...parts) {
  console.error(`[judge-worker ${WORKER_ID}]`, ...parts);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeOutput(value) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "");
}

function truncate(value, max = 500) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function timedShellCommand(command) {
  return ["bash", "-c", `TIMEFORMAT="${RUNTIME_MARKER}%R"; time "$@"`, "_", ...command];
}

function extractMeasuredRuntimeMs(stderr) {
  let measuredMs = null;
  for (const rawLine of String(stderr ?? "").split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith(RUNTIME_MARKER)) continue;
    const seconds = Number(line.slice(RUNTIME_MARKER.length));
    if (Number.isFinite(seconds) && seconds >= 0) {
      measuredMs = Math.round(seconds * 1000);
    }
  }
  return measuredMs;
}

async function claimSubmission() {
  const response = await fetch(`${WORKER_URL}/api/judge/claim`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WORKER_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ workerId: WORKER_ID }),
  });
  if (response.status === 204) return null;
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Claim failed with HTTP ${response.status}: ${truncate(text, 200)}`);
  }
  const payload = JSON.parse(text);
  if (!payload?.ok || !payload.submission) {
    throw new Error("Claim response missing submission.");
  }
  return payload.submission;
}

async function completeSubmission(payload) {
  const response = await fetch(`${WORKER_URL}/api/judge/complete`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WORKER_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...payload, workerId: WORKER_ID }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Complete failed with HTTP ${response.status}: ${truncate(text, 200)}`);
  }
}

function sandboxBaseArgs(containerName, memoryLimitMb) {
  return [
    "run",
    "--rm",
    "--interactive",
    "--name",
    containerName,
    "--network",
    "none",
    "--read-only",
    "--tmpfs",
    "/tmp:rw,nosuid,nodev,size=64m",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--user",
    "65534:65534",
    "--cpus",
    "1",
    "--pids-limit",
    "64",
    "--memory",
    `${memoryLimitMb}m`,
    "--memory-swap",
    `${memoryLimitMb}m`,
    "--label",
    "contestradar.judge=1",
  ];
}

function removeContainer(name) {
  try {
    spawnSync(DOCKER_BIN, ["rm", "-f", name], { stdio: "ignore", timeout: 5000 });
  } catch {
    // Best effort cleanup only.
  }
}

function runDocker(dockerArgs, options) {
  return new Promise((resolve) => {
    const start = Date.now();
    let stdout = "";
    let stderr = "";
    let outputBytes = 0;
    let outputExceeded = false;
    let timedOut = false;
    let settled = false;
    let child;

    const finish = (extra = {}) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        exitCode: extra.exitCode ?? null,
        signal: extra.signal ?? null,
        stdout,
        stderr,
        durationMs: Date.now() - start,
        timedOut,
        outputExceeded,
        spawnError: extra.spawnError ?? null,
      });
    };

    try {
      child = spawn(DOCKER_BIN, dockerArgs, {
        stdio: ["pipe", "pipe", "pipe"],
        env: { PATH: process.env.PATH ?? "/usr/bin:/bin" },
      });
    } catch (error) {
      resolve({
        exitCode: null,
        signal: null,
        stdout: "",
        stderr: "",
        durationMs: Date.now() - start,
        timedOut: false,
        outputExceeded: false,
        spawnError: error instanceof Error ? error.message : "spawn failed",
      });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      if (options.containerName) removeContainer(options.containerName);
      finish({ signal: "SIGKILL" });
    }, options.timeoutMs);

    const collect = (chunk, isStdout) => {
      if (outputBytes >= MAX_OUTPUT_BYTES) {
        if (!outputExceeded) {
          outputExceeded = true;
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
          if (options.containerName) removeContainer(options.containerName);
          finish({ signal: "SIGKILL" });
        }
        return;
      }
      const text = chunk.toString("utf8");
      const remaining = MAX_OUTPUT_BYTES - outputBytes;
      const slice = text.slice(0, remaining);
      outputBytes += Buffer.byteLength(slice);
      if (isStdout) stdout += slice;
      else stderr += slice;
    };

    child.stdout?.on("data", (chunk) => collect(chunk, true));
    child.stderr?.on("data", (chunk) => collect(chunk, false));
    child.on("error", (error) => {
      finish({ spawnError: error instanceof Error ? error.message : "spawn failed" });
    });
    child.on("close", (code, signal) => {
      finish({ exitCode: code, signal });
    });

    try {
      if (typeof options.input === "string" && options.input.length > 0) {
        child.stdin.write(options.input);
      }
      child.stdin.end();
    } catch {
      // Stream may already be closed if the process failed to start.
    }
  });
}

async function judgeSubmission(submission) {
  const totalTests = Array.isArray(submission.tests) ? submission.tests.length : 0;
  if (totalTests === 0) {
    return {
      submissionId: submission.id,
      verdict: "internal_error",
      passedTests: 0,
      totalTests: 0,
      runtimeMs: 0,
      message: "No tests configured for this problem.",
    };
  }
  if (!["cpp", "python", "javascript"].includes(submission.language)) {
    return {
      submissionId: submission.id,
      verdict: "internal_error",
      passedTests: 0,
      totalTests,
      runtimeMs: 0,
      message: "Unsupported language.",
    };
  }

  const memoryLimitMb = Math.max(64, Math.min(1024, Number(submission.problem?.memoryLimitMb) || 256));
  const timeLimitMs = Math.max(500, Math.min(10_000, Number(submission.problem?.timeLimitMs) || 2000));
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cr-judge-"));
  const srcDir = path.join(tempRoot, "src");
  const binDir = path.join(tempRoot, "bin");
  fs.mkdirSync(srcDir, { mode: 0o755 });
  fs.mkdirSync(binDir, { mode: 0o777 });
  fs.chmodSync(binDir, 0o777);

  let passedTests = 0;
  let runtimeMs = 0;
  let verdict = "accepted";
  let message = null;

  try {
    const sourceName =
      submission.language === "cpp"
        ? "solution.cpp"
        : submission.language === "python"
          ? "main.py"
          : "solution.js";
    const sourcePath = path.join(srcDir, sourceName);
    fs.writeFileSync(sourcePath, submission.sourceCode, { mode: 0o644 });
    fs.chmodSync(srcDir, 0o755);

    if (submission.language === "cpp") {
      const compileName = `cr-judge-compile-${submission.id}-${randomBytes(4).toString("hex")}`;
      const compile = await runDocker(
        [
          ...sandboxBaseArgs(compileName, 512),
          "-v",
          `${srcDir}:/work:ro`,
          "-v",
          `${binDir}:/out:rw`,
          SANDBOX_IMAGE,
          "g++",
          "-O2",
          "-std=c++17",
          "/work/solution.cpp",
          "-o",
          "/out/solution",
        ],
        { containerName: compileName, timeoutMs: COMPILE_TIMEOUT_MS }
      );
      runtimeMs = Math.round(compile.durationMs);
      if (compile.spawnError) {
        return {
          submissionId: submission.id,
          verdict: "internal_error",
          passedTests: 0,
          totalTests,
          runtimeMs,
          message: "Sandbox runtime is unavailable.",
        };
      }
      if (compile.timedOut) {
        return {
          submissionId: submission.id,
          verdict: "compile_error",
          passedTests: 0,
          totalTests,
          runtimeMs,
          message: "Compilation timed out.",
        };
      }
      if (compile.exitCode !== 0) {
        return {
          submissionId: submission.id,
          verdict: "compile_error",
          passedTests: 0,
          totalTests,
          runtimeMs,
          message: truncate(compile.stderr || compile.stdout || "Compilation failed."),
        };
      }
    }

    const command =
      submission.language === "cpp"
        ? ["/out/solution"]
        : submission.language === "python"
          ? ["python3", "-B", "/work/main.py"]
          : ["node", "/work/solution.js"];
    const mounts =
      submission.language === "cpp"
        ? ["-v", `${binDir}:/out:ro`]
        : ["-v", `${srcDir}:/work:ro`];

    for (let index = 0; index < submission.tests.length; index += 1) {
      const test = submission.tests[index];
      const testName = `cr-judge-${submission.id}-${index}-${randomBytes(4).toString("hex")}`;
      const run = await runDocker(
        [
          ...sandboxBaseArgs(testName, memoryLimitMb),
          ...mounts,
          SANDBOX_IMAGE,
          ...timedShellCommand(command),
        ],
        {
          containerName: testName,
          input: typeof test.input === "string" ? test.input : String(test.input ?? ""),
          timeoutMs: timeLimitMs + SANDBOX_STARTUP_GRACE_MS,
        }
      );
      const measuredMs = extractMeasuredRuntimeMs(run.stderr);
      runtimeMs = Math.max(runtimeMs, measuredMs ?? Math.round(run.durationMs));
      if (run.spawnError) {
        verdict = "internal_error";
        message = "Sandbox runtime is unavailable.";
        break;
      }
      if (run.timedOut) {
        verdict = "time_limit_exceeded";
        message = `Time limit exceeded on test ${index + 1}.`;
        break;
      }
      if (run.outputExceeded) {
        verdict = "wrong_answer";
        message = `Output limit exceeded on test ${index + 1}.`;
        break;
      }
      if (run.exitCode === 137) {
        verdict = "memory_limit_exceeded";
        message = `Memory limit exceeded or process killed on test ${index + 1}.`;
        break;
      }
      if (measuredMs !== null && measuredMs > timeLimitMs) {
        verdict = "time_limit_exceeded";
        message = `Time limit exceeded on test ${index + 1}.`;
        break;
      }
      if (run.exitCode !== 0) {
        verdict = "runtime_error";
        message = `Runtime error (exit ${run.exitCode ?? run.signal ?? "unknown"}) on test ${index + 1}.`;
        break;
      }
      if (normalizeOutput(run.stdout) !== normalizeOutput(test.expectedOutput)) {
        verdict = "wrong_answer";
        message = `Wrong answer on test ${index + 1}.`;
        break;
      }
      passedTests += 1;
    }

    if (verdict === "accepted" && passedTests !== totalTests) {
      verdict = "wrong_answer";
      message = "Not all tests passed.";
    }
    return {
      submissionId: submission.id,
      verdict,
      passedTests,
      totalTests,
      runtimeMs: Math.max(0, Math.round(runtimeMs)),
      message: message ? truncate(message) : null,
    };
  } finally {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup failure
    }
  }
}

async function sendHeartbeat(extra = {}) {
  try {
    const response = await fetch(`${WORKER_URL}/api/judge/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WORKER_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        workerId: WORKER_ID,
        version: WORKER_VERSION,
        sandboxImage: SANDBOX_IMAGE,
        processedCount: extra.processedCount ?? 0,
        currentJob: extra.currentJob ?? null,
      }),
    });
    lastHeartbeatAt = Date.now();
    if (!response.ok && !extra.quiet) {
      log(`heartbeat failed with HTTP ${response.status}`);
    }
  } catch (error) {
    if (!extra.quiet) log("heartbeat error:", error instanceof Error ? error.message : String(error));
  }
}

async function claimRun() {
  const response = await fetch(`${WORKER_URL}/api/judge/claim-run`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WORKER_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ workerId: WORKER_ID }),
  });
  if (response.status === 204) return null;
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Run claim failed with HTTP ${response.status}: ${truncate(text, 200)}`);
  }
  const payload = JSON.parse(text);
  if (!payload?.ok || !payload.run) throw new Error("Run claim response missing run.");
  return payload.run;
}

async function completeRun(payload) {
  const response = await fetch(`${WORKER_URL}/api/judge/complete-run`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WORKER_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...payload, workerId: WORKER_ID }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Run complete failed with HTTP ${response.status}: ${truncate(text, 200)}`);
  }
}

function truncateRunOutput(value, max = 65536) {
  const text = String(value ?? "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

async function judgeRun(run) {
  const memoryLimitMb = Math.max(64, Math.min(1024, Number(run.problem?.memoryLimitMb) || 256));
  const timeLimitMs = Math.max(500, Math.min(10_000, Number(run.problem?.timeLimitMs) || 2000));
  if (!["cpp", "python", "javascript"].includes(run.language)) {
    return {
      runId: run.id,
      verdict: "internal_error",
      output: null,
      message: "Unsupported language.",
      runtimeMs: 0,
    };
  }
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cr-run-"));
  const srcDir = path.join(tempRoot, "src");
  const binDir = path.join(tempRoot, "bin");
  fs.mkdirSync(srcDir, { mode: 0o755 });
  fs.mkdirSync(binDir, { mode: 0o777 });
  fs.chmodSync(binDir, 0o777);
  let runtimeMs = 0;
  try {
    const sourceName =
      run.language === "cpp" ? "solution.cpp" : run.language === "python" ? "main.py" : "solution.js";
    fs.writeFileSync(path.join(srcDir, sourceName), run.sourceCode, { mode: 0o644 });
    fs.chmodSync(srcDir, 0o755);
    if (run.language === "cpp") {
      const compileName = `cr-run-compile-${run.id}-${randomBytes(4).toString("hex")}`;
      const compile = await runDocker(
        [
          ...sandboxBaseArgs(compileName, 512),
          "-v",
          `${srcDir}:/work:ro`,
          "-v",
          `${binDir}:/out:rw`,
          SANDBOX_IMAGE,
          "g++",
          "-O2",
          "-std=c++17",
          "/work/solution.cpp",
          "-o",
          "/out/solution",
        ],
        { containerName: compileName, timeoutMs: COMPILE_TIMEOUT_MS }
      );
      runtimeMs = Math.round(compile.durationMs);
      if (compile.spawnError) {
        return { runId: run.id, verdict: "internal_error", output: null, message: "Sandbox runtime is unavailable.", runtimeMs };
      }
      if (compile.timedOut) {
        return { runId: run.id, verdict: "compile_error", output: "", message: "Compilation timed out.", runtimeMs };
      }
      if (compile.exitCode !== 0) {
        return {
          runId: run.id,
          verdict: "compile_error",
          output: "",
          message: truncate(compile.stderr || compile.stdout || "Compilation failed."),
          runtimeMs,
        };
      }
    }
    const command =
      run.language === "cpp"
        ? ["/out/solution"]
        : run.language === "python"
          ? ["python3", "-B", "/work/main.py"]
          : ["node", "/work/solution.js"];
    const mounts =
      run.language === "cpp" ? ["-v", `${binDir}:/out:ro`] : ["-v", `${srcDir}:/work:ro`];
    const containerName = `cr-run-${run.id}-${randomBytes(4).toString("hex")}`;
    const result = await runDocker(
      [...sandboxBaseArgs(containerName, memoryLimitMb), ...mounts, SANDBOX_IMAGE, ...timedShellCommand(command)],
      {
        containerName,
        input: typeof run.input === "string" ? run.input : "",
        timeoutMs: timeLimitMs + SANDBOX_STARTUP_GRACE_MS,
      }
    );
    const measuredMs = extractMeasuredRuntimeMs(result.stderr);
    runtimeMs = measuredMs ?? Math.round(result.durationMs);
    const stdout = truncateRunOutput(result.stdout);
    if (result.spawnError) {
      return { runId: run.id, verdict: "internal_error", output: null, message: "Sandbox runtime is unavailable.", runtimeMs };
    }
    if (result.timedOut) {
      return { runId: run.id, verdict: "time_limit_exceeded", output: stdout || null, message: "Time limit exceeded.", runtimeMs };
    }
    if (result.outputExceeded) {
      return { runId: run.id, verdict: "runtime_error", output: null, message: "Output limit exceeded.", runtimeMs };
    }
    if (result.exitCode === 137) {
      return { runId: run.id, verdict: "memory_limit_exceeded", output: stdout || null, message: "Memory limit exceeded or process killed.", runtimeMs };
    }
    if (measuredMs !== null && measuredMs > timeLimitMs) {
      return { runId: run.id, verdict: "time_limit_exceeded", output: stdout || null, message: "Time limit exceeded.", runtimeMs };
    }
    if (result.exitCode !== 0) {
      return {
        runId: run.id,
        verdict: "runtime_error",
        output: stdout || null,
        message: `Runtime error (exit ${result.exitCode ?? result.signal ?? "unknown"}).`,
        runtimeMs,
      };
    }
    if (run.expectedOutput !== null && run.expectedOutput !== undefined) {
      if (normalizeOutput(result.stdout) !== normalizeOutput(run.expectedOutput)) {
        return { runId: run.id, verdict: "wrong_answer", output: stdout, message: "Sample output did not match.", runtimeMs };
      }
      return { runId: run.id, verdict: "ok", output: stdout, message: "Sample passed.", runtimeMs };
    }
    return { runId: run.id, verdict: "ok", output: stdout, message: "Custom run finished.", runtimeMs };
  } catch (error) {
    return {
      runId: run.id,
      verdict: "internal_error",
      output: null,
      message: truncate(error instanceof Error ? error.message : "Run worker internal error."),
      runtimeMs,
    };
  } finally {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup failure
    }
  }
}

async function claimAgentCode() {
  const response = await fetch(`${WORKER_URL}/api/judge/claim-agent-code`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WORKER_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ workerId: WORKER_ID }),
  });
  if (response.status === 204) return null;
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Agent code claim failed with HTTP ${response.status}: ${truncate(text, 200)}`);
  }
  const payload = JSON.parse(text);
  if (!payload?.ok || !payload.submission) {
    throw new Error("Agent code claim response missing submission.");
  }
  return payload.submission;
}

async function completeAgentCode(payload) {
  const response = await fetch(`${WORKER_URL}/api/judge/complete-agent-code`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${WORKER_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...payload, workerId: WORKER_ID }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Agent code complete failed with HTTP ${response.status}: ${truncate(text, 200)}`);
  }
}

async function main() {
  if (args.help) {
    console.log(
      "Usage: node judge-worker/worker.mjs [--once] [--max-seconds N] [--poll-ms N]\nEnv: JUDGE_WORKER_URL, JUDGE_WORKER_TOKEN, JUDGE_SANDBOX_IMAGE, JUDGE_WORKER_ID"
    );
    return;
  }
  if (!WORKER_TOKEN) {
    console.error("JUDGE_WORKER_TOKEN is required.");
    process.exit(1);
  }
  const startedAt = Date.now();
  const deadline = args.maxSeconds > 0 ? startedAt + args.maxSeconds * 1000 : Number.POSITIVE_INFINITY;
  let processed = 0;
  let idleRounds = 0;
  log(`started for ${WORKER_URL} using ${SANDBOX_IMAGE}${args.once ? " (once)" : ""}`);
  await sendHeartbeat({ processedCount: processed });

  while (Date.now() < deadline) {
    if (Date.now() - lastHeartbeatAt > 10_000) {
      await sendHeartbeat({ processedCount: processed });
    }
    let submission = null;
    let run = null;
    let agentCode = null;
    try {
      submission = await claimSubmission();
    } catch (error) {
      log("claim error:", error instanceof Error ? error.message : String(error));
      if (args.once) {
        process.exitCode = 1;
        break;
      }
      await sleep(args.pollMs);
      continue;
    }
    if (!submission) {
      try {
        run = await claimRun();
      } catch (error) {
        log("run claim error:", error instanceof Error ? error.message : String(error));
        if (args.once) {
          process.exitCode = 1;
          break;
        }
        await sleep(args.pollMs);
        continue;
      }
    }
    if (!submission && !run) {
      try {
        agentCode = await claimAgentCode();
      } catch (error) {
        log("agent code claim error:", error instanceof Error ? error.message : String(error));
        if (args.once) {
          process.exitCode = 1;
          break;
        }
        await sleep(args.pollMs);
        continue;
      }
    }
    if (!submission && !run && !agentCode) {
      if (args.once || process.env.JUDGE_EXIT_WHEN_IDLE === "1") break;
      idleRounds += 1;
      await sleep(args.pollMs);
      continue;
    }
    idleRounds = 0;
    if (submission) {
      await sendHeartbeat({ processedCount: processed, currentJob: `submission:${submission.id}`, quiet: true });
      let result;
      try {
        result = await judgeSubmission(submission);
      } catch (error) {
        log("judge error:", error instanceof Error ? error.message : String(error));
        result = {
          submissionId: submission.id,
          verdict: "internal_error",
          passedTests: 0,
          totalTests: Array.isArray(submission.tests) ? submission.tests.length : 0,
          runtimeMs: 0,
          message: "Judge worker internal error.",
        };
      }
      try {
        await completeSubmission(result);
        processed += 1;
        log(
          `submission ${result.submissionId}: ${result.verdict} (${result.passedTests}/${result.totalTests}, ${result.runtimeMs}ms)`
        );
        await sendHeartbeat({ processedCount: processed });
      } catch (error) {
        log("complete error:", error instanceof Error ? error.message : String(error));
        if (args.once) {
          process.exitCode = 1;
          break;
        }
      }
    } else if (run) {
      await sendHeartbeat({ processedCount: processed, currentJob: `run:${run.id}`, quiet: true });
      const runResult = await judgeRun(run);
      try {
        await completeRun(runResult);
        processed += 1;
        log(`run ${runResult.runId}: ${runResult.verdict} (${runResult.runtimeMs}ms)`);
        await sendHeartbeat({ processedCount: processed });
      } catch (error) {
        log("run complete error:", error instanceof Error ? error.message : String(error));
        if (args.once) {
          process.exitCode = 1;
          break;
        }
      }
    } else if (agentCode) {
      await sendHeartbeat({ processedCount: processed, currentJob: `agent-code:${agentCode.id}`, quiet: true });
      let result;
      try {
        result = await judgeSubmission(agentCode);
      } catch (error) {
        log("agent code judge error:", error instanceof Error ? error.message : String(error));
        result = {
          submissionId: agentCode.id,
          verdict: "internal_error",
          passedTests: 0,
          totalTests: Array.isArray(agentCode.tests) ? agentCode.tests.length : 0,
          runtimeMs: 0,
          message: "Judge worker internal error.",
        };
      }
      try {
        await completeAgentCode(result);
        processed += 1;
        log(
          `agent-code ${result.submissionId}: ${result.verdict} (${result.passedTests}/${result.totalTests}, ${result.runtimeMs}ms)`
        );
        await sendHeartbeat({ processedCount: processed });
      } catch (error) {
        log("agent code complete error:", error instanceof Error ? error.message : String(error));
        if (args.once) {
          process.exitCode = 1;
          break;
        }
      }
    }
    if (args.once && processed >= 25) break;
  }
  await sendHeartbeat({ processedCount: processed, quiet: true });
  log(`finished; processed ${processed} submission(s) in ${Math.round((Date.now() - startedAt) / 1000)}s (idle rounds: ${idleRounds})`);
}

main().catch((error) => {
  console.error("judge-worker fatal:", error instanceof Error ? error.message : error);
  process.exit(1);
});
