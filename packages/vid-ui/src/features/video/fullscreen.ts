/** The frame of the player goes full screen, not the video, so that what is drawn over the video stays and the frame stays when the video is replaced. */
export const toggleFullscreen = (frame: HTMLElement | null) => {
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => undefined);
    return frame?.requestFullscreen().catch(() => undefined);
};

/** Styles of a player frame that is full screen: it fills the screen, whatever its aspect ratio is otherwise. */
export const fullscreenFrameSx = {
    "&:fullscreen": { aspectRatio: "auto", borderRadius: 0, width: "100vw", height: "100vh" },
} as const;
