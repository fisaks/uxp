import { Alert, Box, Button, CircularProgress, FormControlLabel, IconButton, MenuItem, Paper, Popover, Switch, TextField, Typography } from "@mui/material";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { PLAYBACK_LANGUAGES, PlaybackDefaults } from "@vid/common";
import { CenteredBox, UxpTheme, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useClearSeriesAutoplayMutation, useGetResumeStateQuery, useSetAutoplayNextMutation } from "./features/resume/resume.api";
import { useClearPlaybackChoicesMutation, useGetPlaybackDefaultsQuery, useSetPlaybackDefaultsMutation } from "./features/movie/movie.api";

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const NONE = "";

/** Title row of a card with an info icon that tells what the small button at the end does: it forgets what was chosen on single items. */
const CardTitle: React.FC<{ title: string; resetInfo: string; resetting: boolean; onReset: () => void }> = ({ title, resetInfo, resetting, onReset }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    return (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, marginBottom: 2 }}>
            <Typography variant="h5" component="h2" sx={{ flexGrow: 1 }}>
                {title}
            </Typography>
            <IconButton size="small" aria-label="What does clear my overrides do?" onClick={(e) => setAnchor(e.currentTarget)}>
                <InfoOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} />
            </IconButton>
            <Button size="small" color="inherit" disabled={resetting} onClick={onReset} sx={{ fontSize: "0.7rem", textTransform: "none", opacity: 0.7 }}>
                Clear my overrides
            </Button>
            <Popover
                open={anchor !== null}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                container={() => portalContainer.current}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
            >
                <Typography variant="body2" sx={{ padding: 1.5, maxWidth: 280 }}>
                    {resetInfo}
                </Typography>
            </Popover>
        </Box>
    );
};

type LanguageFieldProps = {
    label: string;
    helperText: string;
    noneLabel: string;
    value: string | null;
    disabled: boolean;
    onChange: (language: string | null) => void;
};

const LanguageField: React.FC<LanguageFieldProps> = ({ label, helperText, noneLabel, value, disabled, onChange }) => {
    const portalContainer = usePortalContainerRef();
    return (
        <TextField
            select
            fullWidth
            size="small"
            label={label}
            helperText={helperText}
            value={value ?? NONE}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value === NONE ? null : e.target.value)}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, MenuProps: { container: () => portalContainer.current } } }}
        >
            <MenuItem value={NONE}>{noneLabel}</MenuItem>
            {PLAYBACK_LANGUAGES.map((code) => (
                <MenuItem key={code} value={code}>
                    {languageNames.of(code) ?? code}
                </MenuItem>
            ))}
        </TextField>
    );
};

const Episodes: React.FC = () => {
    const { data } = useGetResumeStateQuery();
    const [save, { isLoading: saving, isError: saveFailed }] = useSetAutoplayNextMutation();
    const [clear, { isLoading: clearing }] = useClearSeriesAutoplayMutation();
    return (
        <Paper sx={{ padding: 3, marginBottom: 2, bgcolor: "background.paper" }}>
            <CardTitle title="Episodes" resetInfo="Clear removes the autoplay you set on single series, so this setting applies to all." resetting={clearing} onReset={() => void clear()} />
            <FormControlLabel
                control={<Switch checked={data?.autoplayNext ?? true} disabled={!data || saving} onChange={(_, autoplay) => void save({ autoplay })} />}
                label="Autoplay next episode"
            />
            <Typography variant="body2" color="text.secondary">
                An episode goes on with the next one when it ends. A series can have its own choice in its menu.
            </Typography>
            {saveFailed && <Alert severity="error">The setting could not be saved</Alert>}
        </Paper>
    );
};

const Defaults: React.FC = () => {
    const { data, isLoading, isError } = useGetPlaybackDefaultsQuery();
    const [save, { isLoading: saving, isError: saveFailed }] = useSetPlaybackDefaultsMutation();
    const [clear, { isLoading: clearing }] = useClearPlaybackChoicesMutation();
    const change = (part: Partial<PlaybackDefaults>) => data && void save({ ...data, ...part });

    if (isLoading) {
        return <CircularProgress size={24} />;
    }
    if (!data) {
        return isError ? <Alert severity="error">The settings could not be loaded</Alert> : null;
    }
    return (
        <>
            <Paper sx={{ padding: 3, marginBottom: 2, bgcolor: "background.paper" }}>
                <CardTitle title="Audio" resetInfo="Clear removes the audio you picked on single films, episodes and series, so this language applies to all." resetting={clearing} onReset={() => void clear("audio")} />
                <LanguageField
                    label="Preferred language"
                    helperText="Films and episodes start in this language when you have not picked an audio track yourself. If a film does not have it, the first track of the film plays."
                    noneLabel="Movie default (first track)"
                    value={data.audioLanguage}
                    disabled={saving}
                    onChange={(audioLanguage) => change({ audioLanguage })}
                />
            </Paper>
            <Paper sx={{ padding: 3, marginBottom: 2, bgcolor: "background.paper" }}>
                <CardTitle title="Subtitles" resetInfo="Clear removes the subtitles you picked on single films, episodes and series, so this language applies to all." resetting={clearing} onReset={() => void clear("subtitle")} />
                <LanguageField
                    label="Preferred language"
                    helperText="Films and episodes show subtitles in this language, if they have them, when you have not picked a subtitle yourself."
                    noneLabel="No subtitles"
                    value={data.subtitleLanguage}
                    disabled={saving}
                    onChange={(subtitleLanguage) => change({ subtitleLanguage })}
                />
            </Paper>
            {saveFailed && <Alert severity="error">The setting could not be saved</Alert>}
        </>
    );
};

/** The Video entry of My Settings: the languages the logged in user starts every film and episode with. */
const VidSettings: React.FC = () => (
    <UxpTheme>
        <CenteredBox maxWidth={600}>
            <Typography variant="h4" component="h1" sx={{ marginBottom: 3 }}>
                Video
            </Typography>
            <Defaults />
            <Episodes />
        </CenteredBox>
    </UxpTheme>
);

export default VidSettings;
