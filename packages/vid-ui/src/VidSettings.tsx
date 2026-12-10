import { Alert, CircularProgress, MenuItem, Paper, TextField, Typography } from "@mui/material";
import { PLAYBACK_LANGUAGES, PlaybackDefaults } from "@vid/common";
import { CenteredBox, UxpTheme, usePortalContainerRef } from "@uxp/ui-lib";
import React from "react";
import { useGetPlaybackDefaultsQuery, useSetPlaybackDefaultsMutation } from "./features/movie/movie.api";

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const NONE = "";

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

const Defaults: React.FC = () => {
    const { data, isLoading, isError } = useGetPlaybackDefaultsQuery();
    const [save, { isLoading: saving, isError: saveFailed }] = useSetPlaybackDefaultsMutation();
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
                <Typography variant="h5" component="h2" sx={{ marginBottom: 2 }}>
                    Audio
                </Typography>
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
                <Typography variant="h5" component="h2" sx={{ marginBottom: 2 }}>
                    Subtitles
                </Typography>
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
        </CenteredBox>
    </UxpTheme>
);

export default VidSettings;
