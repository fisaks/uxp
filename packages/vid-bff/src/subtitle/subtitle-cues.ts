/** One subtitle: when it is shown, in seconds, and its lines. */
export type Cue = { start: number; end: number; text: string };

const TIMING = /(?:(\d+):)?(\d+):(\d+)[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d+):(\d+)[.,](\d{1,3})/;

const seconds = (hours: string | undefined, minutes: string, secs: string, fraction: string): number =>
    Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(secs) + Number(`0.${fraction}`);

/** Text of a subtitle file. UTF-8 when it is valid UTF-8, else Windows-1252, which is what the old Finnish and Swedish files are. */
export const decodeSubtitle = (data: Buffer): string => {
    let text: string;
    try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
        text = new TextDecoder("windows-1252").decode(data);
    }
    return text.replace(/^﻿/, "");
};

/** The cues of an SRT or WebVTT text, in time order. Blocks without a timing line (the WEBVTT header, notes) are skipped. */
export const parseCues = (text: string): Cue[] => {
    const cues: Cue[] = [];
    for (const block of text.replace(/\r/g, "").split(/\n{2,}/)) {
        const lines = block.split("\n");
        const index = lines.findIndex((line) => TIMING.test(line));
        if (index < 0) {
            continue;
        }
        const m = TIMING.exec(lines[index])!;
        const body = lines.slice(index + 1).join("\n").trim();
        cues.push({ start: seconds(m[1], m[2], m[3], m[4]), end: seconds(m[5], m[6], m[7], m[8]), text: body });
    }
    return cues.sort((a, b) => a.start - b.start);
};

const timestamp = (value: number): string => {
    const ms = Math.max(0, Math.round(value * 1000));
    const pad = (n: number, width = 2) => String(n).padStart(width, "0");
    return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
};

const ORIGIN = /^WEBVTT[^\n]*\nNOTE opensubtitles (\d+)[ \t]*(?:\n|$)/;
/** The note is the first thing in the file, so no more than this is looked at. */
const HEADER_LENGTH = 256;

/** The OpenSubtitles file id a WebVTT text was downloaded as, from the note in its header. Undefined for any other subtitle. */
export const originOf = (text: string): number | undefined => {
    const match = ORIGIN.exec(text.slice(0, HEADER_LENGTH).replace(/\r/g, ""));
    return match ? Number(match[1]) : undefined;
};

/** A WebVTT text. With `origin` the header notes the OpenSubtitles file it came from, which marks it as removable. */
export const toWebVtt = (cues: Cue[], origin?: number): string =>
    `WEBVTT\n${origin === undefined ? "" : `NOTE opensubtitles ${origin}\n`}\n${cues.map((cue) => `${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text}`).join("\n\n")}\n`;

/** Credit and advertising cues that the subtitle sites add at the start and end. */
const ADVERTISING = /opensubtitles|osdb|subtitles? by|advertise your product|become a vip|synced (and|&) corrected|\bsubscene\b|\byts\b/i;

/** The sound descriptions for the hearing impaired, `[door slams]` and `(sighs)`, and the speaker labels, `JOHN:`. */
const cleanText = (text: string): string =>
    text
        .replace(/\{\\[^}]*\}/g, "")
        .replace(/<(?!\/?[ibu]>)[^>]*>/gi, "")
        .replace(/\[[^\]]*\]|\([^)]*\)/g, "")
        .replace(/^[-\s]*\p{Lu}[\p{Lu}\s.'0-9]{1,20}:\s*/gmu, "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "" && line !== "-" && line !== "♪")
        .join("\n");

/** The cues without advertising, sound descriptions and speaker labels. A cue that has no text left is dropped. */
export const cleanCues = (cues: Cue[]): Cue[] =>
    cues
        .filter((cue) => !ADVERTISING.test(cue.text))
        .map((cue) => ({ ...cue, text: cleanText(cue.text) }))
        .filter((cue) => cue.text !== "");
