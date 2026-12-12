import SkipNextIcon from "@mui/icons-material/SkipNext";
import SkipPreviousIcon from "@mui/icons-material/SkipPrevious";
import { IconButton } from "@mui/material";
import { HomeVideoClip } from "@vid/common";
import React, { useEffect } from "react";

/** Pressing previous this soon after a chapter starts goes to the chapter before it, as a player does. */
const RESTART_WINDOW_SECONDS = 3;

/** Where the next chapter starts after `position`, undefined when there is none. */
const nextChapter = (chapters: number[], position: number) => chapters.find((sec) => sec > position + 0.5);

/** Where the chapter before the one the player is in starts; the start of the chapter if it was entered more than a moment ago. */
const previousChapter = (chapters: number[], position: number) =>
    [...chapters].reverse().find((sec) => sec < position - RESTART_WINDOW_SECONDS) ?? 0;

/**
 * Buttons that skip to the previous and next chapter of the clip, which also work from the keyboard (P and N) so they can be used in fullscreen,
 * where only the buttons of the browser are shown. Nothing is shown for a clip without chapters.
 */
export const ClipChapterSkip: React.FC<{ clip: HomeVideoClip; getPosition: () => number; onJump: (sec: number) => void }> = ({ clip, getPosition, onJump }) => {
    const { chapters } = clip;
    const next = () => {
        const sec = nextChapter(chapters, getPosition());
        if (sec !== undefined) onJump(sec);
    };
    const previous = () => onJump(previousChapter(chapters, getPosition()));

    useEffect(() => {
        if (chapters.length === 0) return;
        const onKey = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            if (event.ctrlKey || event.metaKey || event.altKey || target?.closest("input, textarea, [contenteditable]")) return;
            if (event.key === "n") next();
            else if (event.key === "p") previous();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    });

    if (chapters.length === 0) {
        return null;
    }
    return (
        <>
            <IconButton size="small" aria-label="Previous chapter" title="Previous chapter (P)" onClick={previous}>
                <SkipPreviousIcon />
            </IconButton>
            <IconButton size="small" aria-label="Next chapter" title="Next chapter (N)" onClick={next}>
                <SkipNextIcon />
            </IconButton>
        </>
    );
};
