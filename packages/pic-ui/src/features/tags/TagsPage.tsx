import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Alert, Box, Card, CardActionArea, CardContent, CardMedia, CircularProgress, IconButton, Menu, MenuItem, Typography } from "@mui/material";
import { TagCount } from "@pic/common";
import { ConfirmDialog, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { PromptDialog } from "../../common/PromptDialog";
import { useDeleteTagMutation, useGetTagsQuery, useMergeTagMutation, useRenameTagMutation } from "../timeline/timeline.api";

/** Every tag in use as a tile with a cover photo and the photo count; a tile opens the photos that carry the tag, its ⋯ menu renames, merges or deletes it. */
export const TagsPage = () => {
    const { data, isLoading, isError } = useGetTagsQuery();
    const [renameTag] = useRenameTagMutation();
    const [deleteTag] = useDeleteTagMutation();
    const [mergeTag] = useMergeTagMutation();
    const portalContainer = usePortalContainerRef();
    // The tag whose menu is open, and the button it hangs from.
    const [menu, setMenu] = useState<{ tag: TagCount; anchor: HTMLElement; merging: boolean } | null>(null);
    const close = () => setMenu(null);
    // The dialog that is open; it replaces the menu (which closes when an item is picked).
    const [dialog, setDialog] = useState<{ kind: "rename" | "delete"; tag: TagCount } | { kind: "merge"; tag: TagCount; target: TagCount } | null>(null);
    const endDialog = () => setDialog(null);

    const rename = async (tag: TagCount, name: string) => {
        endDialog();
        if (name === tag.name) return;
        // Another tag already has the name (case does not matter): offer to merge into it.
        const same = data?.find((t) => t.id !== tag.id && t.name.toLowerCase() === name.toLowerCase());
        if (same) setDialog({ kind: "merge", tag, target: same });
        else await renameTag({ id: tag.id, name });
    };

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The tags could not be loaded</Alert>}
            {data && !data.length && <Alert severity="info">No tags yet. Add one when you view a photo.</Alert>}
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 1, mt: 1 }}>
                {data?.map((t) => (
                    <Card key={t.id} sx={{ position: "relative" }}>
                        <CardActionArea component={Link} to={`/tags/${t.id}`}>
                            <CardMedia
                                component="img"
                                sx={{ aspectRatio: "1 / 1", height: "auto" }}
                                image={apiUrl(`photos/${t.cover.id}/image/thumb?v=${t.cover.sha256}`)}
                                alt=""
                            />
                            <CardContent sx={{ p: 1 }}>
                                <Typography noWrap>{t.name}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {t.count} photos
                                </Typography>
                            </CardContent>
                        </CardActionArea>
                        <IconButton
                            aria-label={`Menu for ${t.name}`}
                            size="small"
                            onClick={(e) => setMenu({ tag: t, anchor: e.currentTarget, merging: false })}
                            sx={{ position: "absolute", top: 4, right: 4, color: "common.white", bgcolor: "rgba(0,0,0,0.5)", "&:hover": { bgcolor: "rgba(0,0,0,0.7)" } }}
                        >
                            <MoreVertIcon fontSize="small" />
                        </IconButton>
                    </Card>
                ))}
            </Box>
            <Menu anchorEl={menu?.anchor} open={!!menu && !menu.merging} onClose={close} container={portalContainer.current}>
                <MenuItem onClick={() => menu && (close(), setDialog({ kind: "rename", tag: menu.tag }))}>Rename</MenuItem>
                <MenuItem disabled={(data?.length ?? 0) < 2} onClick={() => menu && setMenu({ ...menu, merging: true })}>
                    Merge into…
                </MenuItem>
                <MenuItem sx={{ color: "error.main" }} onClick={() => menu && (close(), setDialog({ kind: "delete", tag: menu.tag }))}>
                    Delete
                </MenuItem>
            </Menu>
            <Menu anchorEl={menu?.anchor} open={!!menu?.merging} onClose={close} container={portalContainer.current}>
                {data
                    ?.filter((t) => t.id !== menu?.tag.id)
                    .map((t) => (
                        <MenuItem key={t.id} onClick={() => menu && (close(), setDialog({ kind: "merge", tag: menu.tag, target: t }))}>
                            {t.name} ({t.count})
                        </MenuItem>
                    ))}
            </Menu>
            {dialog?.kind === "rename" && (
                <PromptDialog
                    title="Rename tag"
                    label="Name of the tag"
                    initial={dialog.tag.name}
                    btnConfirm="Rename"
                    onSubmit={(name) => void rename(dialog.tag, name)}
                    onCancel={endDialog}
                />
            )}
            <ConfirmDialog
                open={dialog?.kind === "delete"}
                title="Delete tag"
                confirmText={`Delete the tag "${dialog?.tag.name}"? It is taken off its photos; the photos stay in the library.`}
                btnConfirm="Delete"
                onCancel={endDialog}
                onConfirm={() => {
                    const tag = dialog!.tag;
                    endDialog();
                    void deleteTag(tag.id);
                }}
            />
            <ConfirmDialog
                open={dialog?.kind === "merge"}
                title="Merge tags"
                confirmText={
                    dialog?.kind === "merge"
                        ? `Merge "${dialog.tag.name}" into "${dialog.target.name}"? The photos get the tag "${dialog.target.name}" and "${dialog.tag.name}" is deleted.`
                        : ""
                }
                btnConfirm="Merge"
                onCancel={endDialog}
                onConfirm={() => {
                    if (dialog?.kind !== "merge") return;
                    const { tag, target } = dialog;
                    endDialog();
                    void mergeTag({ id: tag.id, targetId: target.id });
                }}
            />
        </Box>
    );
};
