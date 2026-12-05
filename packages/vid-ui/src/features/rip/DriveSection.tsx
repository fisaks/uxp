import { Alert, Box, Button, LinearProgress, Stack, Typography } from "@mui/material";
import { AgentDriveInfo, LastSeries } from "@vid/common";
import React from "react";
import { DiscIdentityBlock, DiscTitles } from "./DiscIdentityBlock";
import { DiscPlanBlock } from "./DiscPlanBlock";
import { DiscRipBlock } from "./DiscRipBlock";
import { sendCloseTray, sendEject, sendScan } from "./ripActions";

/** The title of a Blu-ray if it has one, else the label of the disc. */
const discText = ({ hasDisc, title, label }: AgentDriveInfo) => (hasDisc ? title || label || "Disc" : "No disc");

/** One line for a finished step: what was chosen, and a link to change it. */
const planSummary = ({ plan }: Required<Pick<AgentDriveInfo, "plan">>) =>
    [
        plan.match.year ? `${plan.match.title} (${plan.match.year})` : plan.match.title,
        plan.season === undefined ? undefined : plan.season === 0 ? "Specials" : `S${plan.season}`,
    ]
        .filter(Boolean)
        .join(" · ");

/** One drive of an agent, one step at a time: scan, who the disc is, the plan, the rip. A step that is done folds into one line. */
export const DriveSection: React.FC<{ agentId: string; drive: AgentDriveInfo; lastSeries?: LastSeries }> = ({
    agentId,
    drive,
    lastSeries,
}) => {
    const { scan, identity, plan, rip } = drive;
    const [changing, setChanging] = React.useState(false);
    const [titlesToggled, setTitlesToggled] = React.useState<boolean>();
    // A new choice makes a new plan: the list of candidates folds back into the line.
    React.useEffect(() => setChanging(false), [plan?.match.tmdbId, plan?.match.kind]);
    // Open after the scan, while the user decides who the disc is; folded once the plan is there, unless the user chose otherwise.
    const showTitles = titlesToggled ?? !plan;
    const ripping = rip?.state === "ripping";
    const ripStarted = ripping || rip?.state === "done";
    const scanned = scan?.state === "done" ? scan : undefined;
    // The agent ejects the disc when the rip is done, and the rip goes with the disc: this remembers that it was there.
    const [ripDone, setRipDone] = React.useState(false);
    React.useEffect(() => {
        if (rip?.state === "done") {
            setRipDone(true);
        } else if (drive.hasDisc) {
            setRipDone(false);
        }
    }, [rip?.state, drive.hasDisc]);
    return (
        <Stack spacing={0.5}>
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
                <Typography>
                    {drive.id} {discText(drive)}
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    {scanned && (
                        <Button size="small" variant="outlined" onClick={() => setTitlesToggled(!showTitles)}>
                            {showTitles ? "Hide disc titles" : "Disc titles"}
                        </Button>
                    )}
                    {drive.hasDisc && (
                        <Button
                            size="small"
                            variant="outlined"
                            disabled={scan?.state === "scanning" || ripping}
                            onClick={() => sendScan(agentId, drive.id)}
                        >
                            {scan?.state === "done" ? "Scan again" : "Scan"}
                        </Button>
                    )}
                    <Button size="small" variant="outlined" disabled={ripping} onClick={() => sendEject(agentId, drive.id)}>
                        Eject
                    </Button>
                    {/* A drive that shows no disc may have its tray open; closing one that is closed does nothing. */}
                    {!drive.hasDisc && (
                        <Button size="small" variant="outlined" onClick={() => sendCloseTray(agentId, drive.id)}>
                            Close tray
                        </Button>
                    )}
                </Stack>
            </Stack>
            {scan?.state === "scanning" && (
                <Box>
                    <LinearProgress variant={scan.percent === undefined ? "indeterminate" : "determinate"} value={scan.percent} />
                    <Typography variant="caption" color="text.secondary">
                        {[scan.percent === undefined ? undefined : `${scan.percent} %`, scan.stage ?? "Starting the scan"]
                            .filter(Boolean)
                            .join(" · ")}
                    </Typography>
                </Box>
            )}
            {ripDone && !drive.hasDisc && <Alert severity="info">Disc ejected. Insert the next disc.</Alert>}
            {scan?.state === "failed" && <Alert severity="error">{scan.error}</Alert>}
            {scanned && showTitles && <DiscTitles disc={scanned.disc} />}
            {scanned && identity && (!plan || changing) && (
                <DiscIdentityBlock
                    agentId={agentId}
                    drive={drive.id}
                    identity={identity}
                    chosen={plan?.match}
                    last={lastSeries}
                    onPicked={() => setChanging(false)}
                />
            )}
            {scanned && plan && (
                <Box>
                    <Typography variant="caption" color="text.secondary" display="block">
                        {plan.match.kind === "tv" ? "Series on this disc" : "Film on this disc"}
                    </Typography>
                    <Stack direction="row" spacing={1} alignItems="center">
                        <Typography variant="subtitle2">{planSummary({ plan })}</Typography>
                        {!ripStarted && (
                            <Button size="small" variant="outlined" onClick={() => setChanging(!changing)}>
                                {changing ? "Cancel" : "Change"}
                            </Button>
                        )}
                    </Stack>
                </Box>
            )}
            {scanned && plan && !ripStarted && !changing && (
                <DiscPlanBlock agentId={agentId} drive={drive.id} disc={scanned.disc} plan={plan} />
            )}
            {scanned && plan && ripStarted && (
                <Typography variant="body2" color="text.secondary">
                    {`${plan.titles.filter((title) => title.selected).length} titles`}
                </Typography>
            )}
            {scanned && plan && !changing && <DiscRipBlock agentId={agentId} drive={drive.id} plan={plan} rip={rip} />}
        </Stack>
    );
};
