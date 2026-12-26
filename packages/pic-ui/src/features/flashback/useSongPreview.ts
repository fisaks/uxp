import { FlashbackMusicTrack } from "@pic/common";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";

/** After this long without sound the picker says the song is still being fetched (a first play of a YouTube song downloads it first). */
const SLOW_MS = 4000;
/** After this long without sound the fetch is given up (the server stops its own download after 3 minutes). */
const TIMEOUT_MS = 180_000;

export type PreviewStatus = "idle" | "loading" | "playing" | "paused" | "error";

/** Listening to a song of a music source (any source: the BFF fetches it) before it is added. One song at a time; stops when the component goes away. */
export const useSongPreview = () => {
    const audioRef = useRef<HTMLAudioElement>(null as unknown as HTMLAudioElement);
    const [song, setSong] = useState<FlashbackMusicTrack>();
    const [status, setStatus] = useState<PreviewStatus>("idle");
    const [position, setPosition] = useState(0);
    const [length, setLength] = useState(0);
    const [slow, setSlow] = useState(false);
    const [timedOut, setTimedOut] = useState(false);
    const statusRef = useRef(status);
    statusRef.current = status;
    const songRef = useRef(song);
    songRef.current = song;

    useEffect(() => {
        const audio = new Audio();
        audioRef.current = audio;
        audio.addEventListener("playing", () => setStatus("playing"));
        audio.addEventListener("waiting", () => setStatus("loading"));
        // Switching songs pauses the old one after the new one is already "loading": only a playing song becomes paused.
        audio.addEventListener("pause", () => setStatus((s) => (s === "playing" ? "paused" : s)));
        audio.addEventListener("ended", () => setStatus("paused"));
        audio.addEventListener("error", () => setStatus("error"));
        audio.addEventListener("timeupdate", () => setPosition(audio.currentTime));
        audio.addEventListener("durationchange", () => setLength(Number.isFinite(audio.duration) ? audio.duration : 0));
        return () => {
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
        };
    }, []);

    // Waiting for the first sound: after a few seconds say so, and after a few minutes stop waiting (the request is dropped, Play tries again).
    const waiting = status === "loading" && position === 0;
    useEffect(() => {
        if (!waiting) {
            setSlow(false);
            return;
        }
        const slowTimer = window.setTimeout(() => setSlow(true), SLOW_MS);
        const giveUp = window.setTimeout(() => {
            const audio = audioRef.current;
            audio.removeAttribute("src");
            audio.load();
            setTimedOut(true);
            setStatus("error");
        }, TIMEOUT_MS);
        return () => {
            window.clearTimeout(slowTimer);
            window.clearTimeout(giveUp);
        };
    }, [waiting, song]);

    const load = useCallback((track: FlashbackMusicTrack) => {
        const audio = audioRef.current;
        setTimedOut(false);
        audio.src = apiUrl(`flashback/music/audio?source=${encodeURIComponent(track.source)}&id=${encodeURIComponent(track.id)}`);
        setSong(track);
        setPosition(0);
        setLength(0);
        setStatus("loading");
        audio.play().catch(() => undefined); // a failure comes as the audio's error event
    }, []);

    /** Play or pause the loaded song (from the start when it had ended). */
    const toggle = useCallback(() => {
        // After an error (or giving up) Play starts the song over.
        if (statusRef.current === "error" && songRef.current) return load(songRef.current);
        const audio = audioRef.current;
        if (audio.paused) {
            if (audio.ended) audio.currentTime = 0;
            audio.play().catch(() => undefined);
        } else {
            audio.pause();
        }
    }, [load]);

    const seek = useCallback((sec: number) => {
        audioRef.current.currentTime = sec;
        setPosition(sec);
    }, []);

    return { song, status, slow, timedOut, position, length: length || song?.durationSec || 0, load, toggle, seek };
};
