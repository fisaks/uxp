import { Checkbox, Chip, FormControlLabel, Menu, MenuItem, Stack, Typography } from "@mui/material";
import { canonicalLanguage, ClassifiedDisc, DiscPlan, DiscStream, DiscTitle, isTextSubtitleCodec, selectAudio } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React from "react";
import { sendPlan } from "./ripActions";

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "code" });

/** The name of a three-letter language code; the code itself when the browser does not know it. */
export const languageText = (code: string) => {
    try {
        return languageNames.of(code) ?? code;
    } catch {
        return code;
    }
};

const channelsText = (channels?: number) => {
    switch (channels) {
        case undefined:
            return undefined;
        case 1:
            return "1.0";
        case 2:
            return "2.0";
        default:
            return `${channels - 1}.1`;
    }
};

const isTextSubtitle = (stream: DiscStream) => isTextSubtitleCodec(stream.codec);

/** The titles the plan rips; all of them while none is chosen yet. */
const plannedTitles = (disc: ClassifiedDisc, plan: DiscPlan): DiscTitle[] => {
    const selected = disc.titles.filter((title) => plan.titles.some((planned) => planned.index === title.index && planned.selected));
    return selected.length > 0 ? selected : disc.titles;
};

const streamsOf = (titles: DiscTitle[], type: DiscStream["type"]) =>
    titles.flatMap((title) => title.streams.filter((stream) => stream.type === type));

const unique = (codes: (string | undefined)[]) => [
    ...new Set(codes.filter((code): code is string => !!code && code !== "und").map(canonicalLanguage)),
];

const toggled = (list: string[], language: string, on: boolean) => {
    const rest = list.filter((code) => canonicalLanguage(code) !== language);
    return on ? [...rest, language] : rest;
};

/** The three-letter language of the original of the film, and which track of a title it keeps. */
const keptAudio = (title: DiscTitle, plan: DiscPlan) =>
    selectAudio(
        title.streams.filter((stream) => stream.type === "audio"),
        { originalLanguage: plan.defaultAudioLanguage ?? plan.match.originalLanguage, wanted: plan.audioLanguages }
    );

const trackText = (track: DiscStream) =>
    [
        track.language && track.language !== "und" ? languageText(canonicalLanguage(track.language)) : "Unknown language",
        channelsText(track.channels),
        track.codec,
    ]
        .filter(Boolean)
        .join(" ");

/** Which audio and subtitle languages are kept, and for a film whether it is a kids' film. Only the languages the disc has can be chosen for audio. */
export const PlanLanguages: React.FC<{ agentId: string; drive: string; disc: ClassifiedDisc; plan: DiscPlan }> = ({
    agentId,
    drive,
    disc,
    plan,
}) => {
    const portalContainer = usePortalContainerRef();
    const [menu, setMenu] = React.useState<{ anchor: HTMLElement; language: string }>();
    const titles = plannedTitles(disc, plan);
    const audio = streamsOf(titles, "audio");
    const subtitles = streamsOf(titles, "subtitles");
    // The track the conversion takes for the original: the one of the film's language, else the first track of the disc.
    const original =
        audio.length > 0 ? selectAudio(audio, { originalLanguage: plan.defaultAudioLanguage ?? plan.match.originalLanguage, wanted: [] })[0] : undefined;
    const originalLanguage = original?.language && original.language !== "und" ? canonicalLanguage(original.language) : undefined;
    const wanted = new Set(plan.audioLanguages.map(canonicalLanguage));
    const wantedSubtitles = new Set(plan.subtitleLanguages.map(canonicalLanguage));
    const audioLanguages = unique(audio.map((stream) => stream.language));
    // Only what the disc has: a language it lacks has no source until subtitles can be fetched.
    const subtitleLanguages = unique(subtitles.map((stream) => stream.language));

    const subtitleKind = (language: string) => {
        const found = subtitles.filter((stream) => stream.language && canonicalLanguage(stream.language) === language);
        return found.some(isTextSubtitle) ? "text" : "pictures";
    };

    return (
        <Stack spacing={1.5}>
            <Stack spacing={0.5}>
                <Typography variant="caption" color="text.secondary">
                    Audio
                </Typography>
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    {audioLanguages.map((language) => {
                        const isOriginal = language === originalLanguage;
                        return (
                            <Chip
                                key={language}
                                size="small"
                                color={isOriginal || wanted.has(language) ? "primary" : "default"}
                                variant={isOriginal || wanted.has(language) ? "filled" : "outlined"}
                                label={isOriginal ? `${languageText(language)} · default` : languageText(language)}
                                onClick={isOriginal ? undefined : (event) => setMenu({ anchor: event.currentTarget, language })}
                            />
                        );
                    })}
                    <Menu
                        open={!!menu}
                        anchorEl={menu?.anchor}
                        onClose={() => setMenu(undefined)}
                        container={portalContainer.current}
                    >
                        {menu && (
                            <MenuItem
                                onClick={() => {
                                    sendPlan(agentId, drive, { audioLanguages: toggled(plan.audioLanguages, menu.language, !wanted.has(menu.language)) });
                                    setMenu(undefined);
                                }}
                            >
                                {wanted.has(menu.language) ? "Remove" : "Keep"}
                            </MenuItem>
                        )}
                        {menu && (
                            <MenuItem
                                onClick={() => {
                                    sendPlan(agentId, drive, {
                                        defaultAudioLanguage: menu.language,
                                        audioLanguages: toggled(plan.audioLanguages, menu.language, true),
                                    });
                                    setMenu(undefined);
                                }}
                            >
                                Make default
                            </MenuItem>
                        )}
                    </Menu>
                </Stack>
            </Stack>
            <Stack spacing={0.5}>
                <Typography variant="caption" color="text.secondary">
                    Subtitles
                </Typography>
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    {subtitleLanguages.length === 0 && (
                        <Typography variant="caption" color="text.secondary">
                            No subtitles on this disc.
                        </Typography>
                    )}
                    {subtitleLanguages.map((language) => {
                        const on = wantedSubtitles.has(language);
                        const kind = subtitleKind(language);
                        return (
                            <Chip
                                key={language}
                                size="small"
                                color={on ? "primary" : "default"}
                                variant={on ? "filled" : "outlined"}
                                label={`${languageText(language)} · ${kind}`}
                                onClick={() =>
                                    sendPlan(agentId, drive, { subtitleLanguages: toggled(plan.subtitleLanguages, language, !on) })
                                }
                            />
                        );
                    })}
                </Stack>
                {subtitles.some((stream) => !isTextSubtitle(stream)) && (
                    <Typography variant="caption" color="text.secondary">
                        Picture subtitles are read into text, for English, Swedish and Finnish: about 20 seconds per language on a DVD and about 2 minutes per language on a Blu-ray. Other languages are not converted yet.
                    </Typography>
                )}
            </Stack>
            {plan.match.kind === "movie" && (
                <FormControlLabel
                    control={
                        <Checkbox
                            size="small"
                            checked={plan.kids ?? false}
                            onChange={(event) => sendPlan(agentId, drive, { kids: event.target.checked })}
                        />
                    }
                    label="Kids' film"
                />
            )}
        </Stack>
    );
};

/** The audio tracks the conversion keeps of one title, e.g. "English 5.1 DTS-HD MA, Swedish 2.0 AC3". */
export const KeptAudioText: React.FC<{ title: DiscTitle; plan: DiscPlan }> = ({ title, plan }) => {
    const kept = keptAudio(title, plan);
    return (
        <Typography variant="caption" color="text.secondary">
            {kept.length === 0 ? "No audio" : kept.map(trackText).join(", ")}
        </Typography>
    );
};
