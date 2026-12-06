import ClosedCaptionOutlinedIcon from "@mui/icons-material/ClosedCaptionOutlined";
import { Button, IconButton } from "@mui/material";
import { MovieItem } from "@vid/common";
import React, { useState } from "react";
import { useAppSelector } from "../../hooks";
import { SubtitleCandidatesDialog } from "./SubtitleCandidatesDialog";
import { missingLanguages } from "./subtitleLanguages";
import { selectSubtitleDownloads } from "./subtitleSelectors";

/** A button that opens the download of the wanted subtitles the film lacks. Not shown without a TMDB entry, an OpenSubtitles account or a missing language. As an icon it fits an episode row. */
export const SubtitleBlock: React.FC<{ item: MovieItem; icon?: boolean }> = ({ item, icon }) => {
    const state = useAppSelector(selectSubtitleDownloads);
    const [open, setOpen] = useState(false);
    const languages = state?.enabled ? missingLanguages([item], state.downloads) : [];
    if (languages.length === 0) return null;

    return (
        <>
            {icon ? (
                <IconButton aria-label="Download subtitles" onClick={() => setOpen(true)}>
                    <ClosedCaptionOutlinedIcon />
                </IconButton>
            ) : (
                <Button variant="outlined" startIcon={<ClosedCaptionOutlinedIcon />} onClick={() => setOpen(true)}>
                    Subtitles
                </Button>
            )}
            {open && <SubtitleCandidatesDialog item={item} languages={languages} onClose={() => setOpen(false)} />}
        </>
    );
};
