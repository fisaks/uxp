import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import { Alert, Button, List, ListItem, ListItemText, Typography } from "@mui/material";
import { MovieItem } from "@vid/common";
import React, { useState } from "react";
import { errorText } from "../../api/errorText";
import { languageText } from "../rip/PlanLanguages";
import { sendSubtitleRemove } from "./subtitleActions";

type Props = { item: MovieItem; languages: string[]; onRemoved: (language: string) => void };

/** The downloaded subtitles of an item, each with a button that removes it. A removed file is not picked again for the item. */
export const SubtitleRemoveTab: React.FC<Props> = ({ item, languages, onRemoved }) => {
    const [busy, setBusy] = useState<string>();
    const [error, setError] = useState<string>();

    const remove = (language: string) => {
        setBusy(language);
        setError(undefined);
        sendSubtitleRemove(item.id, language)
            .then(() => onRemoved(language))
            .catch((rejected) =>
                setError(errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected))
            )
            .finally(() => setBusy(undefined));
    };

    return (
        <>
            {error && (
                <Alert severity="error" sx={{ mb: 1 }}>
                    {error}
                </Alert>
            )}
            {languages.length === 0 && <Typography color="text.secondary">Nothing was downloaded for this video.</Typography>}
            <List disablePadding>
                {languages.map((language) => (
                    <ListItem
                        key={language}
                        disableGutters
                        divider
                        secondaryAction={
                            <Button
                                size="small"
                                color="error"
                                startIcon={<DeleteOutlineIcon />}
                                disabled={busy !== undefined}
                                onClick={() => remove(language)}
                            >
                                Remove
                            </Button>
                        }
                    >
                        <ListItemText primary={languageText(language)} sx={{ pr: 12 }} />
                    </ListItem>
                ))}
            </List>
            {languages.length > 0 && (
                <Typography variant="caption" color="text.secondary">
                    Only subtitles downloaded by VID can be removed. Then download another one for the language.
                </Typography>
            )}
        </>
    );
};
