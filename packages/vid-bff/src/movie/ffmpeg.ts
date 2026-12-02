import { execFile, spawn } from "child_process";
import { promisify } from "util";
import { ProbeResult, ProbeStream } from "@vid/common";

const execFileAsync = promisify(execFile);

export type { ProbeResult, ProbeStream };

export const probe = async (file: string): Promise<ProbeResult> => {
    const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", file], {
        maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(stdout) as ProbeResult;
};

/** Runs ffmpeg and tells how many seconds of the output are done from its `-progress` lines. Fails when ffmpeg ends with an error. */
export const runFfmpeg = (args: string[], onSeconds?: (seconds: number) => void): Promise<void> =>
    new Promise((resolve, reject) => {
        const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-nostats", "-progress", "pipe:1", "-y", ...args], {
            stdio: ["ignore", "pipe", "pipe"],
        });
        let pending = "";
        child.stdout.on("data", (data: Buffer) => {
            const lines = (pending + data.toString()).split("\n");
            pending = lines.pop() ?? "";
            for (const line of lines) {
                // out_time_us is in microseconds, it is "N/A" before the first frame.
                const match = /^out_time_us=(\d+)$/.exec(line);
                if (match) onSeconds?.(Number(match[1]) / 1_000_000);
            }
        });
        let errors = "";
        child.stderr.on("data", (data: Buffer) => (errors = (errors + data.toString()).slice(-4000)));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with ${code}: ${errors}`))));
    });
