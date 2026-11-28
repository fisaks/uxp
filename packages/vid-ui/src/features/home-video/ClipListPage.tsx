import UploadIcon from "@mui/icons-material/Upload";
import { Alert, Box, Button, Checkbox, Chip, CircularProgress, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { HomeVideoClip } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { UPLOAD_PATH } from "../../menu";
import { PlayAllButton } from "../cast/PlayAllButton";
import { SEARCH_PARAM } from "../search/SearchBox";
import { useClipSearch } from "../search/useClipSearch";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useRestoreScroll } from "../shared/useRestoreScroll";
import { ClipTile } from "./ClipTile";
import { NO_DATE_LABEL, NO_LABELS, isUnlabelled, yearOf } from "./clipFormat";
import { useGetClipsQuery, useGetLabelsQuery } from "./home-video.api";
import { YEAR_SCROLL_MARGIN, YearBar, yearAnchorId } from "./YearBar";

const HIGHLIGHT_MS = 2000;
const YEAR_PARAM = "year";
const PERSON_PARAM = "person";
const TAG_PARAM = "tag";
const UNLABELLED_PARAM = "unlabelled";

type Filter = { years: string[]; people: string[]; tags: string[]; unlabelled: boolean; found: Set<string> | undefined };

const matches = (clip: HomeVideoClip, f: Filter) =>
    (!f.found || f.found.has(clip.id)) &&
    (f.years.length === 0 || f.years.includes(yearOf(clip) ?? NO_DATE_LABEL)) &&
    f.people.every((person) => clip.people.includes(person)) &&
    f.tags.every((tag) => clip.tags.includes(tag)) &&
    (!f.unlabelled || isUnlabelled(clip));

/** The clips of the filtered timeline as one group for each year, and the clips without a date last. */
const groupByYear = (clips: HomeVideoClip[]) => {
    const groups = new Map<string, HomeVideoClip[]>();
    for (const clip of clips) {
        const year = yearOf(clip) ?? NO_DATE_LABEL;
        groups.set(year, [...(groups.get(year) ?? []), clip]);
    }
    return [...groups.entries()];
};

type MultiFilterSelectProps = { label: string; values: string[]; options: string[]; onChange: (values: string[]) => void };

/** Picks any number of the options. */
const MultiFilterSelect: React.FC<MultiFilterSelectProps> = ({ label, values, options, onChange }) => {
    const portalContainer = usePortalContainerRef();
    return (
        <TextField
            select
            size="small"
            label={label}
            value={values.filter((value) => options.includes(value))}
            onChange={(e) => onChange(e.target.value as unknown as string[])}
            sx={{ minWidth: 130, "& .MuiSelect-icon": { color: "primary.main" } }}
            slotProps={{
                select: {
                    multiple: true,
                    displayEmpty: true,
                    renderValue: (selected) => ((selected as string[]).length ? (selected as string[]).join(", ") : "Any"),
                    MenuProps: { container: portalContainer.current },
                },
                inputLabel: { shrink: true },
            }}
        >
            {options.map((option) => (
                <MenuItem key={option} value={option}>
                    <Checkbox size="small" checked={values.includes(option)} />
                    {option}
                </MenuItem>
            ))}
        </TextField>
    );
};

export const ClipListPage: React.FC = () => {
    const { data: clips, isError: loadError } = useGetClipsQuery();
    const labels = useGetLabelsQuery().data ?? NO_LABELS;
    // The filter is in the address, so it is still there when you come back from a clip.
    const [params, setParams] = useSearchParams();
    // The words come from the search box of the top bar, through the address.
    const query = params.get(SEARCH_PARAM) ?? "";
    const foundIds = useClipSearch(query.trim());
    const found = useMemo(() => (foundIds ? new Set(foundIds) : undefined), [foundIds]);
    const filter: Filter = {
        found,
        years: params.getAll(YEAR_PARAM),
        people: params.getAll(PERSON_PARAM),
        tags: params.getAll(TAG_PARAM),
        unlabelled: params.has(UNLABELLED_PARAM),
    };
    const setFilter = (name: string, value: string | boolean) =>
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (value) next.set(name, value === true ? "1" : value);
                else next.delete(name);
                return next;
            },
            { replace: true }
        );

    const setMultiFilter = (name: string, values: string[]) =>
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                next.delete(name);
                values.forEach((value) => next.append(name, value));
                return next;
            },
            { replace: true }
        );

    const clearLabels = () =>
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                next.delete(YEAR_PARAM);
                next.delete(PERSON_PARAM);
                next.delete(TAG_PARAM);
                return next;
            },
            { replace: true }
        );

    const years = useMemo(() => [...new Set((clips ?? []).map((c) => yearOf(c) ?? NO_DATE_LABEL))], [clips]);
    const shown = useMemo(
        () => (clips ?? []).filter((c) => matches(c, filter)),
        [clips, filter.found, filter.years.join("\n"), filter.people.join("\n"), filter.tags.join("\n"), filter.unlabelled]
    );
    const groups = useMemo(() => groupByYear(shown), [shown]);

    // The year that was jumped to is outlined for a moment, so it is clear where on the page it starts.
    const [jumpedTo, setJumpedTo] = useState<string>();
    useEffect(() => {
        if (jumpedTo === undefined) return;
        const timer = setTimeout(() => setJumpedTo(undefined), HIGHLIGHT_MS);
        return () => clearTimeout(timer);
    }, [jumpedTo]);

    useRestoreScroll(clips !== undefined);

    if (loadError) return <Alert severity="error">The clips could not be read.</Alert>;
    if (!clips) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Stack direction="row" flexWrap="wrap" alignItems="center" sx={{ gap: 1.5, mb: 2 }}>
                <MultiFilterSelect label="Years" values={filter.years} options={years} onChange={(v) => setMultiFilter(YEAR_PARAM, v)} />
                <MultiFilterSelect label="People" values={filter.people} options={labels.people} onChange={(v) => setMultiFilter(PERSON_PARAM, v)} />
                <MultiFilterSelect label="Tags" values={filter.tags} options={labels.tags} onChange={(v) => setMultiFilter(TAG_PARAM, v)} />
                {(filter.years.length > 0 || filter.people.length > 0 || filter.tags.length > 0) && (
                    <Button size="small" onClick={clearLabels}>
                        Clear
                    </Button>
                )}
                <Chip
                    size="small"
                    label="Unlabelled"
                    color="primary"
                    variant={filter.unlabelled ? "filled" : "outlined"}
                    onClick={() => setFilter(UNLABELLED_PARAM, !filter.unlabelled)}
                />
                <Typography variant="body2" color="text.secondary">
                    {shown.length} of {clips.length} clips
                </Typography>
                <PlayAllButton clipIds={shown.map((c) => c.id)} />
                <Button component={Link} to={UPLOAD_PATH} size="small" startIcon={<UploadIcon />}>
                    Upload
                </Button>
            </Stack>
            <YearBar years={groups.map(([year]) => year)} onJump={setJumpedTo} />
            {groups.length === 0 && <Typography color="text.secondary">No clip matches.</Typography>}
            {groups.map(([year, group]) => (
                <Box
                    key={year}
                    id={yearAnchorId(year)}
                    sx={{
                        mb: 3,
                        p: 1,
                        borderRadius: 1,
                        scrollMarginTop: `${YEAR_SCROLL_MARGIN}px`,
                        outline: jumpedTo === year ? 3 : 0,
                        outlineStyle: "solid",
                        outlineColor: "primary.main",
                    }}
                >
                    <Typography variant="h6" sx={{ mb: 1 }}>
                        {year}
                    </Typography>
                    <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
                        {group.map((clip) => (
                            <ClipTile key={clip.id} clip={clip} />
                        ))}
                    </Box>
                </Box>
            ))}
        </Box>
    );
};
