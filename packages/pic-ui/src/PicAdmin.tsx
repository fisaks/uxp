import { Alert, Box, Button, CircularProgress, MenuItem, Paper, TextField, Typography } from "@mui/material";
import { FLASHBACK_CARD_TITLE_MAX, PIC_END_CARD_TRANSLATIONS } from "@pic/common";
import { USER_LOCALES } from "@uxp/common";
import { CenteredBox, UxpTheme, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useState } from "react";
import { useGetEndCardSettingsQuery, useResetEndCardSettingsMutation, useSetEndCardSettingsMutation } from "./features/admin/admin.api";

/** The end card that "Add chapter cards" puts last in a Flashback: one text for the whole install. */
const EndCardSettings: React.FC = () => {
    const { data, isError, isLoading } = useGetEndCardSettingsQuery();
    const [save, { isLoading: saving, isError: saveFailed }] = useSetEndCardSettingsMutation();
    const [reset, { isLoading: resetting }] = useResetEndCardSettingsMutation();
    // The menu of the language list is a portal: it must open inside the Shadow DOM of the app.
    const portalContainer = usePortalContainerRef();
    const [title, setTitle] = useState("");
    const [subline, setSubline] = useState("");
    // The language the fields were last filled in with; cleared when the text is edited by hand or saved.
    const [filledWith, setFilledWith] = useState("");

    useEffect(() => {
        if (data) {
            setTitle(data.title);
            setSubline(data.subline);
            setFilledWith("");
        }
    }, [data]);

    if (isLoading) return <CircularProgress size={24} />;
    if (isError || !data) return <Alert severity="error">The settings could not be loaded</Alert>;

    // Picking a language only fills in the default text in that language; nothing is saved until Save.
    const translate = (code: string) => {
        const text = PIC_END_CARD_TRANSLATIONS[code];
        if (!text) return;
        setTitle(text.title);
        setSubline(text.subline);
        setFilledWith(code);
    };
    const changed = title !== data.title || subline !== data.subline;
    return (
        <Paper sx={{ padding: 3, marginBottom: 2, bgcolor: "background.paper" }}>
            <Typography variant="h5" component="h2" sx={{ marginBottom: 1 }}>
                Flashback end card
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ marginBottom: 2 }}>
                The last card of a Flashback made with &quot;Add chapter cards&quot;, the same text for everyone. Write {"{name}"} for the name of the person who
                makes the Flashback and {"{date}"} for the month and year, in the language that person has chosen. In a Flashback the card can still be changed
                or taken out.
                {data.isDefault ? " No text is set yet: this neutral English text is used." : ""}
            </Typography>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <TextField
                    select
                    label="Fill in the default text in"
                    size="small"
                    value={filledWith}
                    onChange={(e) => translate(e.target.value)}
                    helperText="Only fills in the fields below. There is one text: change it as you like and press Save."
                    slotProps={{ select: { MenuProps: { container: () => portalContainer.current } } }}
                >
                    {USER_LOCALES.map((l) => (
                        <MenuItem key={l.code} value={l.code}>
                            {l.label}
                        </MenuItem>
                    ))}
                </TextField>
                <TextField label="Title" size="small" value={title} onChange={(e) => { setTitle(e.target.value); setFilledWith(""); }} slotProps={{ htmlInput: { maxLength: FLASHBACK_CARD_TITLE_MAX } }} />
                <TextField label="Subline" size="small" value={subline} onChange={(e) => { setSubline(e.target.value); setFilledWith(""); }} slotProps={{ htmlInput: { maxLength: FLASHBACK_CARD_TITLE_MAX } }} />
                <Box sx={{ display: "flex", gap: 1 }}>
                    <Button variant="contained" disabled={saving || !title.trim() || !(changed || data.isDefault)} onClick={() => save({ title, subline })}>
                        Save
                    </Button>
                    <Button color="inherit" disabled={resetting || data.isDefault} onClick={() => reset()}>
                        Back to the default text
                    </Button>
                </Box>
                {saveFailed && <Alert severity="error">The text could not be saved</Alert>}
            </Box>
        </Paper>
    );
};

/** The Photo page of the Control Panel: settings for the whole install (admins only). */
const PicAdmin: React.FC = () => (
    <UxpTheme>
        <CenteredBox maxWidth={600}>
            <EndCardSettings />
        </CenteredBox>
    </UxpTheme>
);

export default PicAdmin;
