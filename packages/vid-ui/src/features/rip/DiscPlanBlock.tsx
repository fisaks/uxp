import { Alert, Autocomplete, Box, Button, Checkbox, Chip, MenuItem, Select, TextField, Stack, Typography } from "@mui/material";
import { ClassifiedDisc, DiscPlan, EDITION_LABELS, PlanWarning, THEATRICAL, TitlePlan } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React from "react";
import { KeptAudioText, PlanLanguages } from "./PlanLanguages";
import { sendChoose, sendConfirm, sendPlan } from "./ripActions";
import { STATE_TEXT } from "./RipJobs";

const warningText = (warning: PlanWarning): string => {
    switch (warning.type) {
        case "noEpisode":
            return `Title #${warning.title} is selected but has no episode.`;
        case "unknownEpisode":
            return `Title #${warning.title}: TMDB has no episode ${warning.episode} in this season.`;
        case "duplicateEpisode":
            return `Episode ${warning.episode} is given to more than one title.`;
        case "runtime":
            return `Title #${warning.title} is ${warning.titleMinutes} min, episode ${warning.episode} is ${warning.episodeMinutes} min on TMDB.`;
        case "episodeTaken":
            return warning.by === "library"
                ? `Title #${warning.title}: episode ${warning.episode} is in the library already.`
                : `Title #${warning.title}: episode ${warning.episode} is claimed by another disc.`;
        case "noEdition":
            return `Title #${warning.title} needs an edition (choose Theatrical for the film's normal file).`;
        case "duplicateEdition":
            return `Edition "${warning.edition}" is given to more than one title.`;
        case "filmTaken":
            return warning.by === "library" ? "This film is in the library already." : "Another disc is ripping this film.";
        case "labelSeason":
            return `The disc label says season ${warning.label}, the plan is for season ${warning.chosen}.`;
    }
};

/** What will be ripped of the disc: the titles (a film's feature, a series' episodes) and, for a series, which episode each is. */
/** The season of the chosen series, of the seasons TMDB lists: choosing another one makes a new plan. */
const SeasonField: React.FC<{ agentId: string; drive: string; plan: DiscPlan; season: number }> = ({ agentId, drive, plan, season }) => {
    const portalContainer = usePortalContainerRef();
    // The season the plan is for stays in the list even when TMDB lists fewer (or says nothing).
    const seasons = Array.from({ length: Math.max(plan.match.seasons ?? 0, season) }, (_, index) => index + 1);
    return (
        <Select
            size="small"
            value={season}
            MenuProps={{ container: portalContainer.current }}
            onChange={(event) => sendChoose(agentId, drive, plan.match.tmdbId, plan.match.kind, Number(event.target.value))}
        >
            {season === 0 && <MenuItem value={0}>Specials</MenuItem>}
            {seasons.map((number) => (
                <MenuItem key={number} value={number}>{`Season ${number}`}</MenuItem>
            ))}
        </Select>
    );
};

/** The edition label of a film's title: typed or chosen from the usual ones; the plan is only changed when the text is final (a choice, or the field is left). */
const EditionField: React.FC<{ value: string | undefined; onCommit: (edition: string | undefined) => void }> = ({ value, onCommit }) => {
    const portalContainer = usePortalContainerRef();
    const [text, setText] = React.useState(value ?? "");
    const commit = (next: string) => {
        if ((next || undefined) !== value) {
            onCommit(next || undefined);
        }
    };
    return (
        <Autocomplete
            freeSolo
            size="small"
            options={[THEATRICAL, ...EDITION_LABELS]}
            inputValue={text}
            onInputChange={(_event, next) => setText(next)}
            onChange={(_event, next) => commit(next ?? "")}
            onBlur={() => commit(text)}
            slotProps={{ popper: { container: portalContainer.current } }}
            renderInput={(params) => <TextField {...params} label="Edition" />}
            sx={{ minWidth: 200 }}
        />
    );
};

export const DiscPlanBlock: React.FC<{ agentId: string; drive: string; disc: ClassifiedDisc; plan: DiscPlan }> = ({
    agentId,
    drive,
    disc,
    plan,
}) => {
    const portalContainer = usePortalContainerRef();
    const isSeries = plan.match.kind === "tv";
    const change = (index: number, change: Partial<TitlePlan>) =>
        sendPlan(agentId, drive, { titles: plan.titles.map((title) => (title.index === index ? { ...title, ...change } : title)) });
    const numbers = plan.episodes.map((episode) => episode.number);
    // A film rip of several titles: each one says which edition it is, "Theatrical" being the normal file.
    const severalTitles = plan.titles.filter((title) => title.selected).length > 1;
    const complete = plan.titles.filter((title) => title.selected).every((title) => title.episode !== undefined);
    return (
        <Stack spacing={1.5}>
            {isSeries && plan.season !== undefined && (
                <Stack direction="row" spacing={1} alignItems="center">
                    <SeasonField agentId={agentId} drive={drive} plan={plan} season={plan.season} />
                    {plan.confirmed && <Chip size="small" color="success" label="Confirmed" />}
                </Stack>
            )}
            <Typography variant="caption" color="text.secondary">
                {isSeries ? "Titles to rip" : "Titles to rip (select more than one for editions of the film)"}
            </Typography>
            {plan.titles.map((title) => {
                const info = disc.titles.find((candidate) => candidate.index === title.index);
                return (
                    <Box key={title.index}>
                        <Stack direction="row" spacing={1} alignItems="center">
                            <Checkbox
                                size="small"
                                disabled={title.existing !== undefined}
                                checked={title.selected}
                                onChange={(event) => change(title.index, { selected: event.target.checked })}
                            />
                            <Typography variant="body2" sx={{ flexGrow: 1 }}>
                                #{title.index} · {Math.round((info?.durationSeconds ?? 0) / 60)} min
                            </Typography>
                            {title.existing !== undefined && (
                                <>
                                    {title.episode !== undefined && <Typography variant="caption">{`Episode ${title.episode}`}</Typography>}
                                    <Chip size="small" variant="outlined" label={`This disc: ${STATE_TEXT[title.existing].toLowerCase()}`} />
                                </>
                            )}
                            {!isSeries && title.selected && severalTitles && (
                                <EditionField value={title.edition} onCommit={(edition) => change(title.index, { edition })} />
                            )}
                            {isSeries && title.selected && (
                                <Select
                                    size="small"
                                    displayEmpty
                                    MenuProps={{ container: portalContainer.current }}
                                    value={title.episode ?? ""}
                                    onChange={(event) =>
                                        change(title.index, { episode: event.target.value === "" ? undefined : Number(event.target.value) })
                                    }
                                    sx={{ minWidth: 200 }}
                                >
                                    <MenuItem value="">No episode</MenuItem>
                                    {plan.episodes.length === 0 && title.episode !== undefined && (
                                        <MenuItem value={title.episode}>{`Episode ${title.episode}`}</MenuItem>
                                    )}
                                    {plan.episodes.map((episode) => (
                                        <MenuItem key={episode.number} value={episode.number}>
                                            {`${episode.number}. ${episode.name}${episode.runtimeMinutes ? ` (${episode.runtimeMinutes} min)` : ""}`}
                                        </MenuItem>
                                    ))}
                                </Select>
                            )}
                        </Stack>
                        {title.selected && info && (
                            <Box sx={{ pl: 5 }}>
                                <KeptAudioText title={info} plan={plan} />
                            </Box>
                        )}
                    </Box>
                );
            })}
            <PlanLanguages agentId={agentId} drive={drive} disc={disc} plan={plan} />
            {isSeries && numbers.length === 0 && (
                <Alert severity="info">TMDB has no episodes for this season. Choose the season again if it is wrong.</Alert>
            )}
            {plan.warnings.map((warning, index) => (
                <Alert key={index} severity="warning">
                    {warningText(warning)}
                </Alert>
            ))}
            {isSeries && !plan.confirmed && (
                <Box>
                    <Button
                        variant="contained"
                        disabled={!complete || !plan.titles.some((title) => title.selected)}
                        onClick={() => sendConfirm(agentId, drive)}
                    >
                        Confirm
                    </Button>
                </Box>
            )}
        </Stack>
    );
};
