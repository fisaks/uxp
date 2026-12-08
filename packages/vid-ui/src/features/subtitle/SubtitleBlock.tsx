import ClosedCaptionOutlinedIcon from "@mui/icons-material/ClosedCaptionOutlined";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import { canonicalLanguage, MovieItem } from "@vid/common";
import React, { useState } from "react";
import { useAppSelector } from "../../hooks";
import { SubtitleCandidatesDialog } from "./SubtitleCandidatesDialog";
import { missingLanguages } from "./subtitleLanguages";
import { selectSubtitleDownloads } from "./subtitleSelectors";

/** An icon button that opens the download of the wanted subtitles the film lacks, and the removal of the ones that were downloaded. Not shown when there is neither. */
export const SubtitleBlock: React.FC<{ item: MovieItem }> = ({ item }) => {
    const portalContainer = usePortalContainerRef();
    const state = useAppSelector(selectSubtitleDownloads);
    const [open, setOpen] = useState(false);
    const languages = state?.enabled ? missingLanguages([item], state.downloads) : [];
    const removable = item.subtitles.flatMap((s) => (s.downloadedFileId !== null && s.language ? [canonicalLanguage(s.language)] : []));
    if (languages.length === 0 && removable.length === 0) return null;

    return (
        <>
            <TooltipIconButton size="small" tooltip="Subtitles" tooltipPortal={portalContainer} onClick={() => setOpen(true)}>
                <ClosedCaptionOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} />
            </TooltipIconButton>
            {open && <SubtitleCandidatesDialog item={item} languages={languages} removable={removable} onClose={() => setOpen(false)} />}
        </>
    );
};
