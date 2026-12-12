import ClearIcon from "@mui/icons-material/Clear";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import {
    Box,
    Button,
    ButtonBase,
    Collapse,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    IconButton,
    InputAdornment,
    ListItemText,
    Menu,
    MenuItem,
    Stack,
    TextField,
    Typography,
    useMediaQuery,
    useTheme,
} from "@mui/material";
import { HomeVideoBookmark, HomeVideoClip } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { frameUrl } from "../../api/home-video-urls";
import { formatDuration } from "./clipFormat";
import { useDeleteBookmarkMutation, useRenameBookmarkMutation } from "./home-video.api";

const THUMB_SX = { width: 96, height: 54, objectFit: "cover", borderRadius: 0.5, bgcolor: "common.black", flexShrink: 0 };

/** Where the row menu was opened: the bookmark it is for. */
type Opened = { anchor: HTMLElement; bookmark: HomeVideoBookmark };

/**
 * The bookmarks of a clip, shared by everyone: a section under the player that is open on a desktop and closed on a phone. Tapping a row jumps the player there.
 */
export const ClipBookmarks: React.FC<{ clip: HomeVideoClip; onJump: (sec: number) => void }> = ({ clip, onJump }) => {
    const portalContainer = usePortalContainerRef();
    const desktop = useMediaQuery(useTheme().breakpoints.up("sm"));
    const [open, setOpen] = useState(desktop);
    const [opened, setOpened] = useState<Opened | null>(null);
    const [renaming, setRenaming] = useState<HomeVideoBookmark | null>(null);
    const [deleting, setDeleting] = useState<HomeVideoBookmark | null>(null);
    const [name, setName] = useState("");
    const [renameBookmark] = useRenameBookmarkMutation();
    const [deleteBookmark] = useDeleteBookmarkMutation();

    const startRename = (bookmark: HomeVideoBookmark) => {
        setOpened(null);
        setName(bookmark.name);
        setRenaming(bookmark);
    };
    const finishRename = () => {
        const trimmed = name.trim();
        if (renaming && trimmed && trimmed !== renaming.name) {
            void renameBookmark({ id: clip.id, bookmarkId: renaming.id, name: trimmed });
        }
        setRenaming(null);
    };

    return (
        <Box sx={{ mb: 1.5 }}>
            <Stack direction="row" alignItems="center" sx={{ gap: 1 }}>
                <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ flex: 1, justifyContent: "flex-start", gap: 0.5, py: 0.5, borderRadius: 1 }}>
                    {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                    <Typography variant="subtitle2">Bookmarks ({clip.bookmarks.length})</Typography>
                </ButtonBase>
            </Stack>
            <Collapse in={open} unmountOnExit>
                {clip.bookmarks.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                        Pause the video where you want a bookmark and press the bookmark button.
                    </Typography>
                ) : (
                    clip.bookmarks.map((bookmark) => (
                        <Stack key={bookmark.id} direction="row" alignItems="center" sx={{ gap: 1, py: 0.5 }}>
                            <ButtonBase onClick={() => onJump(bookmark.sec)} sx={{ flex: 1, minWidth: 0, justifyContent: "flex-start", gap: 1.5, textAlign: "left" }}>
                                <Box component="img" src={frameUrl(clip.id, bookmark.sec)} alt="" loading="lazy" sx={THUMB_SX} />
                                <Box sx={{ minWidth: 0 }}>
                                    <Typography variant="body2" noWrap>
                                        {bookmark.name}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {formatDuration(bookmark.sec)}
                                    </Typography>
                                </Box>
                            </ButtonBase>
                            <IconButton size="small" aria-label="Bookmark menu" onClick={(e) => setOpened({ anchor: e.currentTarget, bookmark })}>
                                <MoreVertIcon />
                            </IconButton>
                        </Stack>
                    ))
                )}
            </Collapse>
            <Menu anchorEl={opened?.anchor} open={opened !== null} onClose={() => setOpened(null)} container={() => portalContainer.current}>
                <MenuItem onClick={() => opened && startRename(opened.bookmark)}>
                    <ListItemText>Rename</ListItemText>
                </MenuItem>
                <MenuItem
                    onClick={() => {
                        setDeleting(opened?.bookmark ?? null);
                        setOpened(null);
                    }}
                >
                    <ListItemText>Delete</ListItemText>
                </MenuItem>
            </Menu>
            <Dialog open={deleting !== null} onClose={() => setDeleting(null)} container={() => portalContainer.current}>
                <DialogTitle>Delete bookmark?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {deleting?.name} ({deleting && formatDuration(deleting.sec)}) will be removed for everyone.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeleting(null)}>Cancel</Button>
                    <Button
                        color="error"
                        onClick={() => {
                            if (deleting) void deleteBookmark({ id: clip.id, bookmarkId: deleting.id });
                            setDeleting(null);
                        }}
                    >
                        Delete
                    </Button>
                </DialogActions>
            </Dialog>
            <Dialog open={renaming !== null} onClose={() => setRenaming(null)} fullWidth maxWidth="xs" container={() => portalContainer.current}>
                <DialogTitle>Rename bookmark</DialogTitle>
                <DialogContent>
                    <TextField
                        autoFocus
                        fullWidth
                        margin="dense"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && finishRename()}
                        slotProps={{
                            htmlInput: { maxLength: 100 },
                            input: {
                                endAdornment: name && (
                                    <InputAdornment position="end">
                                        <IconButton size="small" aria-label="Clear" edge="end" onClick={() => setName("")}>
                                            <ClearIcon fontSize="small" />
                                        </IconButton>
                                    </InputAdornment>
                                ),
                            },
                        }}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setRenaming(null)}>Cancel</Button>
                    <Button onClick={finishRename} disabled={!name.trim()}>
                        Save
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};
