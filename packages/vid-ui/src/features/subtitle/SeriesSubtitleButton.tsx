import ClosedCaptionOutlinedIcon from "@mui/icons-material/ClosedCaptionOutlined";
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    MenuItem,
    Select,
    Stack,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
} from "@mui/material";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import { MovieItem } from "@vid/common";
import React, { useState } from "react";
import { errorText } from "../../api/errorText";
import { useAppSelector } from "../../hooks";
import { languageText } from "../rip/PlanLanguages";
import { sendSubtitleQueue } from "./subtitleActions";
import { hasSubtitle, isSubtitleQueued, missingLanguages } from "./subtitleLanguages";
import { selectSubtitleDownloads } from "./subtitleSelectors";

type Scope = { label: string; episodes: MovieItem[] };

/** An icon button that opens the download of a subtitle for the episodes of a season or of the series that lack it. VID picks the subtitles. */
export const SeriesSubtitleButton: React.FC<{ scopes: Scope[]; initialScope: number }> = ({ scopes, initialScope }) => {
    const state = useAppSelector(selectSubtitleDownloads);
    const portalContainer = usePortalContainerRef();
    const [open, setOpen] = useState(false);
    const [language, setLanguage] = useState<string>();
    const [scopeIndex, setScopeIndex] = useState(initialScope);
    const [message, setMessage] = useState<string>();
    const [error, setError] = useState<string>();
    const all = scopes[scopes.length - 1].episodes;
    const languages = state?.enabled ? missingLanguages(all, state.downloads) : [];
    if (languages.length === 0) return null;

    const chosen = language && languages.includes(language) ? language : languages[0];
    const scope = scopes[Math.min(scopeIndex, scopes.length - 1)];
    const lacking = scope.episodes.filter(
        (e) => e.tmdbId !== null && !hasSubtitle(e, chosen) && !isSubtitleQueued(state?.downloads ?? [], e, chosen)
    );
    const close = () => {
        setOpen(false);
        setMessage(undefined);
        setError(undefined);
    };
    const queue = () =>
        sendSubtitleQueue(lacking.map((e) => ({ item: e.id, language: chosen }))).then(
            (response) => {
                const skipped = response.payload && "refused" in response.payload ? response.payload.refused.length : 0;
                if (skipped === 0) return close();
                const queued = response.payload && "queued" in response.payload ? response.payload.queued : 0;
                setMessage(`${queued} queued, ${skipped} left out (no TMDB match, or already there).`);
            },
            (rejected) => setError(errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected))
        );

    return (
        <>
            <TooltipIconButton
                size="small"
                tooltip="Download subtitles"
                tooltipPortal={portalContainer}
                onClick={() => {
                    setScopeIndex(initialScope);
                    setOpen(true);
                }}
            >
                <ClosedCaptionOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} />
            </TooltipIconButton>
            {open && (
                <Dialog open container={portalContainer.current} onClose={close} fullWidth maxWidth="xs">
                    <DialogTitle>Download subtitles</DialogTitle>
                    <DialogContent>
                        <Stack gap={2}>
                            {languages.length > 1 && (
                                <ToggleButtonGroup
                                    exclusive
                                    size="small"
                                    value={chosen}
                                    onChange={(_, value: string | null) => value && setLanguage(value)}
                                >
                                    {languages.map((l) => (
                                        <ToggleButton key={l} value={l}>
                                            {languageText(l)}
                                        </ToggleButton>
                                    ))}
                                </ToggleButtonGroup>
                            )}
                            {scopes.length > 1 && (
                                <Select
                                    size="small"
                                    value={scopeIndex}
                                    onChange={(e) => setScopeIndex(Number(e.target.value))}
                                    MenuProps={{ container: portalContainer.current }}
                                >
                                    {scopes.map((s, i) => (
                                        <MenuItem key={s.label} value={i}>
                                            {s.label}
                                        </MenuItem>
                                    ))}
                                </Select>
                            )}
                            {error && <Alert severity="error">{error}</Alert>}
                            <Typography>
                                {message ??
                                    (lacking.length === 0
                                        ? `Every episode of ${scope.label} has ${languageText(chosen)} subtitles or is waiting for them.`
                                        : `${languageText(chosen)} subtitles for ${lacking.length} ${lacking.length === 1 ? "episode" : "episodes"} of ${scope.label}. VID picks the subtitles. Downloads are limited per day, so the queue may take more than a day.`)}
                            </Typography>
                        </Stack>
                    </DialogContent>
                    <DialogActions>
                        {!message && (
                            <Button disabled={lacking.length === 0} onClick={() => void queue()}>
                                Queue
                            </Button>
                        )}
                        <Button onClick={close}>{message ? "Close" : "Cancel"}</Button>
                    </DialogActions>
                </Dialog>
            )}
        </>
    );
};
