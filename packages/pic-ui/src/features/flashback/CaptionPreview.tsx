import { Box } from "@mui/material";
import { FlashbackCaptionPosition } from "@pic/common";
import React, { useLayoutEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";

/** The video's 16:9 frame as fractions of the shown photo (it can reach outside the photo). */
export type FrameRect = { left: number; top: number; width: number; height: number };

type Visible = { wx: number; wy: number; ww: number; wh: number };

/** Room kept at the edges of the screen, in pixels. */
const EDGE = 8;

const round = (x: number): string => String(Math.round(x * 1000) / 1000);

const previewUrl = (text: string, position: FlashbackCaptionPosition, style: string, visible: Visible | null): string => {
    const query = new URLSearchParams({ text, position, v: style });
    if (visible) for (const [key, value] of Object.entries(visible)) query.set(key, round(value));
    return apiUrl(`flashback/workbench/caption-preview?${query.toString()}`);
};

/**
 * The text over a photo as the server draws it, laid over the video's frame (the viewer puts this in the box of the photo). A portrait photo
 * or a whole photo is narrower than the frame, so on a phone part of the frame is off the screen: the server then draws the text inside the part
 * that can be seen (the video itself always has it in the frame, so this is only the preview).
 */
export const CaptionPreview = ({ frame, text, position, style }: { frame: FrameRect; text: string; position: FlashbackCaptionPosition; style: string }) => {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState<Visible | null>(null);

    useLayoutEffect(() => {
        const measure = () => {
            const box = ref.current?.getBoundingClientRect();
            if (!box || !box.width || !box.height) return setVisible(null);
            const left = box.left + frame.left * box.width;
            const top = box.top + frame.top * box.height;
            const width = frame.width * box.width;
            const height = frame.height * box.height;
            const x0 = Math.max(left, EDGE);
            const x1 = Math.min(left + width, window.innerWidth - EDGE);
            const y0 = Math.max(top, EDGE);
            const y1 = Math.min(top + height, window.innerHeight - EDGE);
            const next = { wx: (x0 - left) / width, wy: (y0 - top) / height, ww: (x1 - x0) / width, wh: (y1 - y0) / height };
            const all = next.wx < 0.002 && next.wy < 0.002 && next.ww > 0.996 && next.wh > 0.996;
            setVisible(all || next.ww < 0.05 || next.wh < 0.05 ? null : next);
        };
        measure();
        window.addEventListener("resize", measure);
        return () => window.removeEventListener("resize", measure);
    }, [frame.left, frame.top, frame.width, frame.height]);

    return (
        <Box ref={ref} sx={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <Box
                component="img"
                src={previewUrl(text, position, style, visible)}
                alt=""
                draggable={false}
                sx={{ position: "absolute", left: `${frame.left * 100}%`, top: `${frame.top * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%` }}
            />
        </Box>
    );
};
