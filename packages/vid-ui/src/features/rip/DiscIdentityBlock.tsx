import { Alert, Box, Button, Chip, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { ClassifiedDisc, ClassifiedTitle, DiscIdentity, DiscMatch, LastSeries, RipSpeed, TitleRole } from "@vid/common";
import React from "react";
import { sendChoose, sendIdentify } from "./ripActions";
import { tmdbPosterUrl } from "../movie/movieUrls";

const ROLE_TEXT: Record<TitleRole, string> = {
    main: "Feature",
    episode: "Episode",
    extra: "Extra",
    playAll: "Play all",
    duplicate: "Repeat",
};
const KIND_TEXT: Record<ClassifiedDisc["kind"], string> = {
    movie: "Looks like a film",
    series: "Looks like episodes",
    unknown: "Could not tell what the disc is",
};

const durationText = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    const s = String(seconds % 60).padStart(2, "0");
    return h > 0 ? `${h}:${m}:${s}` : `${Number(m)}:${s}`;
};

export const sizeText = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

const timeLeftText = (seconds: number) => {
    const minutes = Math.ceil(seconds / 60);
    return minutes < 60 ? `${Math.max(1, minutes)} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
};

/** How fast a rip reads and how long it takes to finish, e.g. `34 MB/s · 12 min left`. */
export const speedText = ({ bytesPerSecond, remainingSeconds }: RipSpeed) =>
    `${Math.round(bytesPerSecond / 1024 ** 2)} MB/s · ${timeLeftText(remainingSeconds)}`;

const titleText = (title: ClassifiedTitle) =>
    [
        `#${title.index}`,
        durationText(title.durationSeconds),
        sizeText(title.sizeBytes),
        `${title.chapters} ch`,
        title.role === "duplicate" ? `same as #${title.duplicateOf}` : undefined,
    ]
        .filter(Boolean)
        .join(" · ");

/** The titles MakeMKV found: the plan is what the user works with, this is for checking it. */
export const DiscTitles: React.FC<{ disc: ClassifiedDisc }> = ({ disc }) => (
    <Stack spacing={0.5}>
        <Typography variant="body2" color="text.secondary">
            {[disc.discType, disc.name].filter(Boolean).join(" · ")} · {KIND_TEXT[disc.kind]}
        </Typography>
        {disc.titles.map((title) => (
            <Stack key={title.index} direction="row" spacing={1} alignItems="center">
                <Chip
                    size="small"
                    variant={title.role === "main" || title.role === "episode" ? "filled" : "outlined"}
                    label={ROLE_TEXT[title.role]}
                    sx={{ minWidth: 72 }}
                />
                <Typography variant="body2">{titleText(title)}</Typography>
            </Stack>
        ))}
    </Stack>
);

const MatchRow: React.FC<{ match: DiscMatch; chosen: boolean; onChoose: () => void }> = ({ match, chosen, onChoose }) => (
    <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box sx={{ width: 46, aspectRatio: "2 / 3", flexShrink: 0, bgcolor: "action.hover", borderRadius: 0.5, overflow: "hidden" }}>
            {match.posterPath && (
                <Box
                    component="img"
                    src={tmdbPosterUrl(match.posterPath)}
                    alt=""
                    sx={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
            )}
        </Box>
        <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2">
                {match.year ? `${match.title} (${match.year})` : match.title}
                {match.kind === "tv" && " · Series"}
            </Typography>
            <Typography variant="caption" color="text.secondary">
                {match.runtimeMinutes === null ? "No runtime" : `${match.runtimeMinutes} min`}
            </Typography>
            {match.runtimeFits && <Chip size="small" color="success" variant="outlined" label="Runtime fits" sx={{ ml: 1 }} />}
        </Box>
        <Button size="small" variant={chosen ? "contained" : "outlined"} sx={{ ml: "auto" }} onClick={onChoose}>
            {chosen ? "Chosen" : "Use"}
        </Button>
    </Stack>
);

/** Who the disc is on TMDB: the candidates, and a box for a title or a TMDB address when none is right. */
export const DiscIdentityBlock: React.FC<{
    agentId: string;
    drive: string;
    identity: DiscIdentity;
    chosen?: DiscMatch;
    last?: LastSeries;
    /** Called when the user picks a candidate, also the one that is chosen already. */
    onPicked?: () => void;
}> = ({ agentId, drive, identity, chosen, last, onPicked }) => {
    const [query, setQuery] = React.useState("");
    const isChosen = (match: DiscMatch) => chosen?.tmdbId === match.tmdbId && chosen.kind === match.kind;
    const search = () => query.trim() && sendIdentify(agentId, drive, query.trim());
    return (
        <Stack spacing={1}>
            <Stack direction="row" spacing={1}>
                <TextField
                    size="small"
                    fullWidth
                    placeholder="Title or TMDB address"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => event.key === "Enter" && search()}
                />
                <Button variant="outlined" disabled={!query.trim() || identity.state === "searching"} onClick={search}>
                    Search
                </Button>
                {identity.state === "done" && identity.manual && (
                    <Button
                        variant="outlined"
                        onClick={() => {
                            setQuery("");
                            sendIdentify(agentId, drive);
                        }}
                    >
                        Automatic
                    </Button>
                )}
            </Stack>
            {identity.state === "searching" && <LinearProgress />}
            {identity.state === "failed" && <Alert severity="warning">{identity.error}</Alert>}
            {identity.state === "done" && (
                <>
                    <Typography variant="body2" color="text.secondary">
                        {identity.matches.length === 0 ? `Nothing found for "${identity.query}".` : `Found for "${identity.query}"`}
                        {identity.season !== undefined && ` · season ${identity.season}`}
                        {identity.disc !== undefined && ` · disc ${identity.disc}`}
                    </Typography>
                    {identity.sure && <Chip size="small" color="success" label="Sure" sx={{ alignSelf: "flex-start" }} />}
                    {last && (
                        <Box>
                            <Button
                                size="small"
                                variant="outlined"
                                onClick={() => {
                                    sendChoose(agentId, drive, last.tmdbId, "tv", last.season);
                                    onPicked?.();
                                }}
                            >
                                {`Continue ${last.title} · season ${last.season}`}
                            </Button>
                        </Box>
                    )}
                    {identity.matches.map((match) => (
                        <MatchRow
                            key={`${match.kind}-${match.tmdbId}`}
                            match={match}
                            chosen={isChosen(match)}
                            onChoose={() => {
                                // Choosing again would make a new plan: the one that is there is kept.
                                if (!isChosen(match)) {
                                    sendChoose(agentId, drive, match.tmdbId, match.kind, undefined);
                                }
                                onPicked?.();
                            }}
                        />
                    ))}
                </>
            )}
        </Stack>
    );
};
