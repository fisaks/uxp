import { keyframes } from "@mui/material/styles";

export const EFFECTS = [
    { id: "fade", label: "Fade" },
    { id: "slide", label: "Slide" },
    { id: "kenburns", label: "Ken Burns (slow zoom)" },
    { id: "none", label: "None" },
] as const;

export type SlideEffect = (typeof EFFECTS)[number]["id"];

const FADE_MS = 700;
const SLIDE_MS = 500;
/** How far a Ken Burns photo zooms in and drifts (percent of its size): small, so the edges of the photo stay in view. */
const ZOOM = 1.08;
const DRIFT = 2.5;

const fadeIn = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const inFromRight = keyframes`from { transform: translateX(100%); } to { transform: translateX(0); }`;
const inFromLeft = keyframes`from { transform: translateX(-100%); } to { transform: translateX(0); }`;
const outToLeft = keyframes`from { transform: translateX(0); } to { transform: translateX(-100%); }`;
const outToRight = keyframes`from { transform: translateX(0); } to { transform: translateX(100%); }`;
const zoom = keyframes`from { transform: scale(1); } to { transform: scale(${ZOOM}) translate(var(--kb-x), var(--kb-y)); }`;

/** Where a Ken Burns photo drifts to: a direction taken from the photo's id, so the same photo always moves the same way (also while it leaves). */
export const kenBurnsVars = (photoId: number) => {
    const angle = (photoId * 137.5 * Math.PI) / 180;
    return { "--kb-x": `${(Math.cos(angle) * DRIFT).toFixed(2)}%`, "--kb-y": `${(Math.sin(angle) * DRIFT).toFixed(2)}%` };
};

/**
 * CSS animation of one of the two photos on screen: the `incoming` one that has just changed and the `outgoing` one it replaces.
 * `direction` is 1 when going forward. Both start only once `loaded` (the new photo is there), and Ken Burns stops while paused.
 */
export const layerAnimation = (effect: SlideEffect, role: "incoming" | "outgoing", direction: 1 | -1, seconds: number, loaded: boolean, playing: boolean, hasPrevious: boolean) => {
    const run = loaded ? "running" : "paused";
    if (effect === "none") return { animation: "none" };
    // The first photo has nothing to slide over.
    if (effect === "fade" || (effect === "slide" && !hasPrevious && role === "incoming")) {
        return role === "incoming" ? { animation: `${fadeIn} ${FADE_MS}ms ease-in both`, animationPlayState: run } : { animation: "none" };
    }
    if (effect === "slide") {
        const keys = role === "incoming" ? (direction > 0 ? inFromRight : inFromLeft) : direction > 0 ? outToLeft : outToRight;
        return { animation: `${keys} ${SLIDE_MS}ms ease-out both`, animationPlayState: run };
    }
    // Ken Burns: the leaving photo is held where its zoom ended. A fixed transform, not a 1 ms animation: a new element draws its first
    // frame at the start of an animation (scale 1) before the end state applies, which showed as a flash at every change.
    if (role === "outgoing") return { animation: "none", transform: `scale(${ZOOM}) translate(var(--kb-x), var(--kb-y))` };
    return {
        animation: `${fadeIn} ${FADE_MS}ms ease-in both, ${zoom} ${seconds}s linear both`,
        animationPlayState: `${run}, ${loaded && playing ? "running" : "paused"}`,
    };
};
