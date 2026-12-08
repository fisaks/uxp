import {
    Alert,
    Box,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Stack,
    Switch,
    Tab,
    Tabs,
    FormControlLabel,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
} from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { MovieItem, SubtitleLine } from "@vid/common";
import React, { useEffect, useRef, useState } from "react";
import { errorText } from "../../api/errorText";
import { useAppDispatch } from "../../hooks";
import { FilmPlayer } from "../movie/FilmPlayer";
import { languageText } from "../rip/PlanLanguages";
import { sendSubtitleLines, sendSubtitleRetime } from "./subtitleActions";
import { SubtitleEditTab } from "./SubtitleEditTab";
import { subtitleRetimed } from "./subtitleSlice";

/** A film made for 23.976 fps cinema runs this much shorter as a 25 fps PAL rip, and a subtitle made for the cinema film is this much too long. */
const PAL_FACTOR = 23.976 / 25;

/** "Go to" lands this many seconds before the line, so that the line is heard in context: 3 s. */
const LEAD_IN_SECONDS = 3;

/** How far the buttons next to "Go to" move the film: 5 s. */
const SEEK_STEP_SECONDS = 5;

const clock = (seconds: number): string => {
    const total = Math.max(0, seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = (total % 60).toFixed(1).padStart(4, "0");
    return `${h}:${String(m).padStart(2, "0")}:${s}`;
};

/** The lines on offer at one end of the subtitle, the one that is picked, and where the film says it is spoken, seconds; undefined until it is marked. */
type Mark = { lines: SubtitleLine[]; index: number; to?: number };

type LineBlockProps = {
    title: string;
    mark: Mark;
    video: React.RefObject<HTMLVideoElement | null>;
    onMark: (to: number) => void;
    /** Picks another of the lines on offer, which is not marked yet. */
    onStep: (index: number) => void;
};

/** One line of the subtitle: its text, a way to find it in the film, and a button that says the film has it right now. */
const LineBlock: React.FC<LineBlockProps> = ({ title, mark, video, onMark, onStep }) => {
    const line = mark.lines[mark.index];
    const seek = (to: number) => {
        if (video.current) video.current.currentTime = Math.max(0, to);
    };
    return (
        <Stack gap={1} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
            <Typography variant="subtitle2">{title}</Typography>
            <Stack direction="row" alignItems="center" gap={1}>
                <Button size="small" disabled={mark.index === 0} onClick={() => onStep(mark.index - 1)}>
                    Previous line
                </Button>
                <Button size="small" disabled={mark.index === mark.lines.length - 1} onClick={() => onStep(mark.index + 1)}>
                    Next line
                </Button>
            </Stack>
            <Typography sx={{ whiteSpace: "pre-line", fontStyle: "italic" }}>{line.text}</Typography>
            <Typography variant="caption" color="text.secondary">
                In the file: {clock(line.start)}. In the film: {mark.to === undefined ? "not marked" : clock(mark.to)}.
            </Typography>
            <Stack direction="row" gap={1} flexWrap="wrap">
                <Button size="small" variant="outlined" onClick={() => seek((mark.to ?? line.start) - LEAD_IN_SECONDS)}>
                    Go to
                </Button>
                <Button size="small" variant="outlined" onClick={() => seek((video.current?.currentTime ?? 0) - SEEK_STEP_SECONDS)}>
                    -5 s
                </Button>
                <Button size="small" variant="outlined" onClick={() => seek((video.current?.currentTime ?? 0) + SEEK_STEP_SECONDS)}>
                    +5 s
                </Button>
                <Button size="small" variant="contained" onClick={() => video.current && onMark(video.current.currentTime)}>
                    This line is spoken here
                </Button>
            </Stack>
        </Stack>
    );
};

/**
 * Fixes the times of a subtitle by what the viewer hears: the first line is marked where it is spoken, which moves the subtitle, and
 * a last line marked too also stretches it. The file is rewritten and the film shows it at once. It can be done again.
 */
export const SubtitleSyncDialog: React.FC<{ item: MovieItem; languages: string[]; onClose: () => void }> = ({
    item,
    languages,
    onClose,
}) => {
    const portalContainer = usePortalContainerRef();
    const dispatch = useAppDispatch();
    const [tab, setTab] = useState<"sync" | "edit">("sync");
    const video = useRef<HTMLVideoElement>(null);
    const [language, setLanguage] = useState(languages[0]);
    const [first, setFirst] = useState<Mark>();
    const [last, setLast] = useState<Mark>();
    const [fixEnd, setFixEnd] = useState(false);
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    const [error, setError] = useState<string>();

    const load = () => {
        setFirst(undefined);
        setLast(undefined);
        sendSubtitleLines(item.id, language).then(
            (lines) => {
                setFirst({ lines: lines.first, index: 0 });
                setLast({ lines: lines.last, index: lines.last.length - 1 });
            },
            (rejected) => setError(errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected))
        );
    };
    useEffect(() => {
        setError(undefined);
        setDone(false);
        load();
    }, [language]);

    const ready = first?.to !== undefined && (!fixEnd || last?.to !== undefined);

    const palFix = () => {
        if (!first || first.to === undefined || !last) return;
        setFixEnd(true);
        setLast({ ...last, to: first.to + (last.lines[last.index].start - first.lines[first.index].start) * PAL_FACTOR });
    };

    const apply = () => {
        if (!first || first.to === undefined || !last) return;
        setBusy(true);
        setError(undefined);
        sendSubtitleRetime({
            item: item.id,
            language,
            firstFrom: first.lines[first.index].start,
            firstTo: first.to,
            ...(fixEnd && last.to !== undefined ? { lastFrom: last.lines[last.index].start, lastTo: last.to } : {}),
        })
            .then(
                () => {
                    dispatch(subtitleRetimed(item.id));
                    setDone(true);
                    load();
                },
                (rejected) => setError(errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected))
            )
            .finally(() => setBusy(false));
    };

    return (
        <Dialog open container={portalContainer.current} onClose={onClose} fullWidth maxWidth="md">
            <DialogTitle>Subtitles</DialogTitle>
            <DialogContent>
                <Stack gap={2}>
                    {languages.length > 1 && (
                        <ToggleButtonGroup
                            exclusive
                            size="small"
                            value={language}
                            onChange={(_, value: string | null) => value && setLanguage(value)}
                        >
                            {languages.map((l) => (
                                <ToggleButton key={l} value={l}>
                                    {languageText(l)}
                                </ToggleButton>
                            ))}
                        </ToggleButtonGroup>
                    )}
                    <Tabs value={tab} onChange={(_, value: "sync" | "edit") => setTab(value)}>
                        <Tab value="sync" label="Sync" />
                        <Tab value="edit" label="Edit" />
                    </Tabs>
                    {tab === "edit" && (
                        <SubtitleEditTab item={item.id} language={language} onEdited={() => dispatch(subtitleRetimed(item.id))} />
                    )}
                    {tab === "sync" && (
                        <>
                            <Box>
                                <FilmPlayer ref={video} item={item} resume={false} />
                            </Box>
                            <Typography variant="body2" color="text.secondary">
                                Find the first line in the film, pause where it is spoken and press "This line is spoken here". Turn on the
                                subtitles in the player to see how they fit.
                            </Typography>
                            {error && <Alert severity="error">{error}</Alert>}
                            {done && !error && (
                                <Alert severity="success">The subtitles are changed. Mark the lines again to change them more.</Alert>
                            )}
                            {first && (
                                <LineBlock
                                    title="First line"
                                    mark={first}
                                    video={video}
                                    onMark={(to) => setFirst({ ...first, to })}
                                    onStep={(index) => {
                                        setFirst({ ...first, index, to: undefined });
                                        setLast(last && { ...last, to: undefined });
                                    }}
                                />
                            )}
                            <FormControlLabel
                                control={<Switch checked={fixEnd} onChange={(_, checked) => setFixEnd(checked)} />}
                                label="The end is off too (the speed is wrong)"
                            />
                            {fixEnd && last && (
                                <>
                                    <LineBlock
                                        title="Last line"
                                        mark={last}
                                        video={video}
                                        onMark={(to) => setLast({ ...last, to })}
                                        onStep={(index) => setLast({ ...last, index, to: undefined })}
                                    />
                                    <Box>
                                        <Button size="small" variant="outlined" disabled={first?.to === undefined} onClick={palFix}>
                                            Fix PAL speed
                                        </Button>
                                        <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                                            For a film that is 4 % shorter than the subtitle. Mark the first line, then use this to find the
                                            last.
                                        </Typography>
                                    </Box>
                                </>
                            )}
                        </>
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                {tab === "sync" && (
                    <Button disabled={!ready || busy} onClick={apply}>
                        Apply
                    </Button>
                )}
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};
