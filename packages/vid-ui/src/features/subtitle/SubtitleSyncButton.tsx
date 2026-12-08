import MoreTimeIcon from "@mui/icons-material/MoreTime";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import { MovieItem } from "@vid/common";
import React, { useState } from "react";
import { SubtitleSyncDialog } from "./SubtitleSyncDialog";

/** An icon button that opens the fixing of the times of the subtitles of the film. Not shown when the film has no subtitle with a language. */
export const SubtitleSyncButton: React.FC<{ item: MovieItem }> = ({ item }) => {
    const portalContainer = usePortalContainerRef();
    const [open, setOpen] = useState(false);
    const languages = item.subtitles.flatMap((s) => (s.language ? [s.language] : []));
    if (languages.length === 0) return null;

    return (
        <>
            <TooltipIconButton size="small" tooltip="Sync & edit subtitles" tooltipPortal={portalContainer} onClick={() => setOpen(true)}>
                <MoreTimeIcon fontSize="small" sx={{ color: "text.secondary" }} />
            </TooltipIconButton>
            {open && <SubtitleSyncDialog item={item} languages={languages} onClose={() => setOpen(false)} />}
        </>
    );
};
