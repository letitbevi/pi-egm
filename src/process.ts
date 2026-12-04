// Bound reviewer process lifetime and output while retaining partial assistant text.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { StringDecoder } from "node:string_decoder";

export interface ReviewLimits {
  timeoutMs: number;
  stopGraceMs: number;
  outputBytes: number;
  lineBytes: number;
  reportBytes: number;
  taskBytes: number;
}
export const DEFAULT_LIMITS: ReviewLimits = {
  timeoutMs: 10 * 60 * 1000, stopGraceMs: 5000,
  outputBytes: 16 * 1024 * 1024, lineBytes: 2 * 1024 * 1024,
  reportBytes: 1024 * 1024, taskBytes: 1024 * 1024,
};
export type ProcessResult =
  | { status: "completed"; text: string; pid: number | undefined }
  | { status: "failed" | "aborted"; error: string; text?: string; pid?: number };

/** Reuse Pi's runtime for npm installs and standalone binaries. */
export function piInvocation(args: string[]): { command: string; args: string[] } {
  const script = process.argv[1];
  const virtual = script !== undefined && (script.startsWith("/$bunfs/root/") || /^[A-Za-z]:[\\/]~BUN[\\/]root[\\/]/.test(script));
  if (script && !virtual && existsSync(script)) return { command: process.execPath, args: [script, ...args] };
  if (!/^(node|bun)(\.exe)?$/.test(basename(process.execPath).toLowerCase())) return { command: process.execPath, args };
  return { command: "pi", args };
}

/** Run one child with bounded output, deadline, process-tree termination and retained evidence. */
export function runProcess(args: string[], task: string, cwd: string, scratch: string, signal: AbortSignal | undefined, limits: ReviewLimits): Promise<ProcessResult> {
  if (signal?.aborted) return Promise.resolve({ status: "aborted", error: "Aborted before start" });
  const invocation = piInvocation(args);
  return new Promise(resolveResult => {
    // External ripgrep configuration must not enable preprocessors or alter confined searches.
    const env: NodeJS.ProcessEnv = { ...process.env, PI_EGM_SCRATCH: scratch };
    delete env.RIPGREP_CONFIG_PATH;
    const child = spawn(invocation.command, invocation.args, { cwd, env, shell: false, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "pipe"] });
    const decoder = new StringDecoder("utf8");
    let pending = "";
    let text = "";
    let previousText = "";
    let stderr = "";
    let bytes = 0;
    let normalStop = false;
    let lastStop = "no final message";
    let failure: { status: "failed" | "aborted"; error: string } | undefined;
    let done = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    let drainTimer: ReturnType<typeof setTimeout> | undefined;

    function kill(signal: NodeJS.Signals) {
      if (!child.pid) return;
      try {
        if (process.platform !== "win32") process.kill(-child.pid, signal);
        else if (signal === "SIGKILL") {
          const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { shell: false, stdio: "ignore" });
          killer.on("error", () => child.kill("SIGKILL"));
        } else child.kill(signal);
      } catch (error) {
        // OS process boundary: ESRCH means the process group has already disappeared.
        if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) {
          stderr = `${stderr}\nTermination: ${String(error)}`.slice(-16000);
        }
      }
    }
    function stop(error: string, status: "failed" | "aborted" = "failed") {
      if (failure || done) return;
      failure = { status, error };
      kill("SIGTERM");
      killTimer = setTimeout(() => {
        kill("SIGKILL");
        drainTimer = setTimeout(() => finish(null, "SIGKILL"), 1000);
      }, limits.stopGraceMs);
    }
    function keep(value: string) {
      if (Buffer.byteLength(value) > limits.reportBytes) {
        text = new StringDecoder("utf8").write(Buffer.from(value).subarray(0, limits.reportBytes));
        stop("Reviewer report-size limit exceeded; saved text is incomplete");
      } else text = value;
    }
    function consume(line: string) {
      let event: unknown;
      try { event = JSON.parse(line); } catch { return; }
      // JSON process events are a wire boundary, not trusted TypeScript values.
      if (!record(event)) return;
      if (event.type === "message_start" && record(event.message) && event.message.role === "assistant") {
        if (text) previousText = text;
        text = "";
        normalStop = false;
      }
      if (event.type === "message_update" && record(event.assistantMessageEvent)) {
        const update = event.assistantMessageEvent;
        if (update.type === "text_delta" && typeof update.delta === "string") keep(text + update.delta);
        if (update.type === "text_start" && text) keep(text + "\n");
      }
      if (event.type === "message_end" && record(event.message) && event.message.role === "assistant") {
        const message = event.message;
        if (!Array.isArray(message.content)) { stop("Malformed reviewer message"); return; }
        const parts: string[] = [];
        for (const part of message.content) {
          if (record(part) && part.type === "text" && typeof part.text === "string") parts.push(part.text);
        }
        if (parts.some(part => part.length > 0)) keep(parts.join("\n"));
        normalStop = message.stopReason === "stop" && parts.some(part => part.trim());
        lastStop = String(message.stopReason);
        if (message.stopReason !== "stop" && message.stopReason !== "toolUse") {
          stop(typeof message.errorMessage === "string" ? message.errorMessage : `Reviewer incomplete (${String(message.stopReason)})`);
        }
      }
    }
    function receive(data: Buffer, channel: "stdout" | "stderr") {
      if (done || failure) return;
      const remaining = Math.max(0, limits.outputBytes - bytes);
      bytes += data.length;
      const accepted = data.subarray(0, remaining);
      if (channel === "stderr") stderr = (stderr + accepted.toString()).slice(-16000);
      else {
        pending += decoder.write(accepted);
        let newline: number;
        while (!failure && (newline = pending.indexOf("\n")) !== -1) {
          const line = pending.slice(0, newline);
          pending = pending.slice(newline + 1);
          if (Buffer.byteLength(line) > limits.lineBytes) stop("Reviewer event-size limit exceeded");
          else consume(line);
        }
        if (Buffer.byteLength(pending) > limits.lineBytes) stop("Reviewer event-size limit exceeded");
      }
      if (bytes > limits.outputBytes) stop("Reviewer output limit exceeded; saved text is incomplete");
    }
    function finish(code: number | null, terminationSignal: NodeJS.Signals | null) {
      if (done) return;
      if (!failure && pending.trim()) consume(pending + decoder.end());
      done = true;
      clearTimeout(deadline);
      if (killTimer) clearTimeout(killTimer);
      if (drainTimer) clearTimeout(drainTimer);
      // A descendant may retain pipes after Pi exits; never leave the process group running.
      if (failure) kill("SIGKILL");
      signal?.removeEventListener("abort", abort);
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
      const pid = child.pid;
      const evidence = text || previousText;
      if (failure) resolveResult({ ...failure, text: evidence, pid });
      else if (code !== 0 || terminationSignal) resolveResult({ status: "failed", error: `Pi exited with ${terminationSignal ?? code}\n${stderr}`, text: evidence, pid });
      else if (!normalStop || !text.trim()) resolveResult({ status: "failed", error: `Pi did not finish a nonempty reviewer report (${lastStop})`, text: evidence, pid });
      else resolveResult({ status: "completed", text, pid });
    }
    const deadline = setTimeout(() => stop("Reviewer deadline exceeded; saved text is incomplete"), limits.timeoutMs);
    const abort = () => stop("Reviewer aborted", "aborted");
    child.stdout.on("data", (data: Buffer) => receive(data, "stdout"));
    child.stderr.on("data", (data: Buffer) => receive(data, "stderr"));
    child.on("error", error => stop(`Reviewer process: ${error.message}`));
    child.on("close", finish);
    child.stdin.on("error", error => stop(`Task input: ${error.message}`));
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    child.stdin.end(task);
  });
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
