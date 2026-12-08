import {
    Alert,
    Button,
    Chip,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    List,
    ListItem,
    ListItemText,
    Stack,
    Tab,
    Tabs,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
} from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { MovieItem, SubtitleSearchResult } from "@vid/common";
import React, { useEffect, useState } from "react";
import { formatDuration } from "../home-video/clipFormat";
import { errorText } from "../../api/errorText";
import { languageText } from "../rip/PlanLanguages";
import { sendSubtitleQueue, sendSubtitleSearch } from "./subtitleActions";
import { SubtitleRemoveTab } from "./SubtitleRemoveTab";

type Props = {
    item: MovieItem;
    /** The languages that can be downloaded: the wanted ones the item lacks. Empty without an OpenSubtitles account. */
    languages: string[];
    /** The languages of subtitles that were downloaded and can be removed. */
    removable: string[];
    onClose: () => void;
};

const detailText = ({ release, fps, downloads, rating }: SubtitleSearchResult["candidates"][number]) =>
    [release, fps > 0 ? `${fps} fps` : undefined, `${downloads} downloads`, rating > 0 ? `rating ${rating}` : undefined]
        .filter(Boolean)
        .join(" · ");

const rejectionError = (rejected: unknown) =>
    errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected);

/** The subtitles of OpenSubtitles for a film or an episode: one button for the best match, and below it the list to pick from. Searching costs no download. */
export const SubtitleCandidatesDialog: React.FC<Props> = ({ item, languages, removable, onClose }) => {
    const portalContainer = usePortalContainerRef();
    // With several languages to pick from, nothing is searched until one is chosen.
    const [tab, setTab] = useState<"download" | "remove">(languages.length > 0 ? "download" : "remove");
    const [language, setLanguage] = useState<string | undefined>(languages.length === 1 ? languages[0] : undefined);
    const [result, setResult] = useState<SubtitleSearchResult>();
    const [error, setError] = useState<string>();

    useEffect(() => {
        setResult(undefined);
        setError(undefined);
        if (!language) return;
        sendSubtitleSearch(item.id, language).then(setResult, (rejected) => setError(rejectionError(rejected)));
    }, [item.id, language]);

    const queue = (fileId?: number) => {
        if (!language) return;
        sendSubtitleQueue([{ item: item.id, language, fileId }]).then(
            (response) => {
                const refused = response.payload && "refused" in response.payload ? response.payload.refused[0] : undefined;
                if (refused) return setError(errorText({ error: { code: "INVALID_STATE", params: { reason: refused.reason } } }));
                onClose();
            },
            (rejected) => setError(rejectionError(rejected))
        );
    };

    return (
        <Dialog open container={portalContainer.current} onClose={onClose} fullWidth maxWidth="sm">
            <DialogTitle>Subtitles</DialogTitle>
            <DialogContent>
                {languages.length > 0 && removable.length > 0 && (
                    <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 2 }}>
                        <Tab value="download" label="Download" />
                        <Tab value="remove" label="Remove" />
                    </Tabs>
                )}
                {tab === "remove" && (
                    <SubtitleRemoveTab
                        item={item}
                        languages={removable}
                        onRemoved={(removed) => {
                            setLanguage(removed);
                            setTab("download");
                        }}
                    />
                )}
                {tab === "download" && languages.length > 1 && (
                    <ToggleButtonGroup
                        exclusive
                        size="small"
                        value={language ?? null}
                        onChange={(_, value: string | null) => value && setLanguage(value)}
                        sx={{ mb: 2 }}
                    >
                        {languages.map((l) => (
                            <ToggleButton key={l} value={l}>
                                {languageText(l)}
                            </ToggleButton>
                        ))}
                    </ToggleButtonGroup>
                )}
                {tab === "download" && error && (
                    <Alert severity="error" sx={{ mb: 1 }}>
                        {error}
                    </Alert>
                )}
                {tab === "download" && !language && <Typography color="text.secondary">Pick a language to search for.</Typography>}
                {tab === "download" && language && !result && !error && <CircularProgress size={24} sx={{ display: "block", mx: "auto", my: 2 }} />}
                {tab === "download" && language && result?.candidates.length === 0 && (
                    <Typography color="text.secondary">Nothing found for {languageText(language)}.</Typography>
                )}
                {tab === "download" && result && result.bestFileId !== undefined && (
                    <Typography variant="subtitle2" color="text.secondary">
                        Pick one yourself
                    </Typography>
                )}
                <List disablePadding>
                    {tab === "download" && result?.candidates.map((c) => (
                        <ListItem
                            key={c.fileId}
                            disableGutters
                            divider
                            sx={{
                                flexDirection: "column",
                                alignItems: "stretch",
                                gap: 1,
                                bgcolor: c.fileId === result.bestFileId ? "action.selected" : undefined,
                                px: c.fileId === result.bestFileId ? 1 : 0,
                            }}
                        >
                            <ListItemText sx={{ m: 0, wordBreak: "break-word" }} primary={detailText(c)} />
                            <Stack direction="row" gap={0.5} alignItems="center" justifyContent="space-between">
                                <Stack direction="row" gap={0.5} alignItems="center" flexWrap="wrap">
                                    {c.fileId === result.bestFileId && <Chip size="small" color="primary" label="Best match" />}
                                    <Chip size="small" variant="outlined" label={`Score ${c.score.toFixed(1)}`} />
                                    {c.sameCut !== undefined && (
                                        <Chip
                                            size="small"
                                            color={c.sameCut ? "success" : "error"}
                                            label={c.sameCut ? "Same cut" : "Other cut"}
                                        />
                                    )}
                                    {c.runtime && (
                                        <Chip
                                            size="small"
                                            color={c.runtime.fits ? "success" : "error"}
                                            label={`Runtime ${formatDuration(c.runtime.seconds)}`}
                                        />
                                    )}
                                    {c.tried && (
                                        <Chip size="small" color="error" label={`Tried: fit ${c.tried.score.toFixed(2)}`} />
                                    )}
                                    {c.rejected && <Chip size="small" color="error" label="Removed" />}
                                    {c.trusted && <Chip size="small" color="success" label="Trusted" />}
                                    {c.machineTranslated && <Chip size="small" color="warning" label="Machine translated" />}
                                    {c.hearingImpaired && <Chip size="small" label="Hearing impaired" />}
                                    {c.discs > 1 && <Chip size="small" color="warning" label={`${c.discs} CDs: part of the film`} />}
                                </Stack>
                                <Button size="small" sx={{ flexShrink: 0, alignSelf: "flex-end" }} onClick={() => queue(c.fileId)}>
                                    Download
                                </Button>
                            </Stack>
                        </ListItem>
                    ))}
                </List>
            </DialogContent>
            <DialogActions>
                {tab === "download" && result?.bestFileId !== undefined && (
                    <Button variant="contained" onClick={() => queue(result.bestFileId)}>
                        Download best match
                    </Button>
                )}
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};
