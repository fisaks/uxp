import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Button, Popover } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { useState } from "react";

const monthName = (month: string, style: "long" | "short") =>
    new Date(`${month}-15T12:00:00`).toLocaleDateString(undefined, { month: style });

const buttonSx = (selected: boolean) =>
    selected
        ? { bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.dark" } }
        : { color: "text.primary", "&.Mui-disabled": { color: "text.secondary", opacity: 0.45 } };

/** Chip showing the month in view ("December 2015"); a tap opens a year row and a 12-month grid, months without photos are disabled. */
export const MonthPicker = ({ months, current, onPick }: { months: string[]; current: string; onPick: (month: string) => void }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const [year, setYear] = useState(current.slice(0, 4));
    const years = Array.from(new Set(months.map((m) => m.slice(0, 4))));
    const available = new Set(months);
    if (!current) return null;
    return (
        <>
            <Button
                size="small"
                color="inherit"
                endIcon={<ExpandMoreIcon />}
                sx={{ textTransform: "none", whiteSpace: "nowrap", flexShrink: 0 }}
                onClick={(e) => {
                    setYear(current.slice(0, 4));
                    setAnchor(e.currentTarget);
                }}
            >
                {monthName(current, "long")} {current.slice(0, 4)}
            </Button>
            <Popover
                open={!!anchor}
                anchorEl={anchor}
                container={portalContainer.current}
                onClose={() => setAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
            >
                <Box sx={{ p: 1.5, maxWidth: 300 }}>
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.5, mb: 1.5 }}>
                        {years.map((y) => (
                            <Button key={y} size="small" color="inherit" sx={buttonSx(y === year)} onClick={() => setYear(y)}>
                                {y}
                            </Button>
                        ))}
                    </Box>
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.5 }}>
                        {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).map((m) => (
                            <Button
                                key={m}
                                size="small"
                                disabled={!available.has(m)}
                                color="inherit"
                                sx={buttonSx(m === current)}
                                onClick={() => {
                                    setAnchor(null);
                                    onPick(m);
                                }}
                            >
                                {monthName(m, "short")}
                            </Button>
                        ))}
                    </Box>
                </Box>
            </Popover>
        </>
    );
};
