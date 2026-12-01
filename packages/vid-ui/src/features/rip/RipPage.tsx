import { Alert, Box, Button, Card, CardContent, Chip, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { selectCurrentUser } from "@uxp/ui-lib";
import { AgentDriveInfo, AgentInfo, ClassifiedDisc, ClassifiedTitle, DiscIdentity, DiscMatch, LastSeries, TitleRole } from "@vid/common";
import React from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { DiscPlanBlock } from "./DiscPlanBlock";
import { DiscRipBlock } from "./DiscRipBlock";
import { sendAgentAction, sendChoose, sendEject, sendIdentify, sendScan } from "./ripActions";
import { tmdbPosterUrl } from "../movie/movieUrls";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { agentSelected } from "./ripSlice";
import { selectAgents, selectSelectedAgent } from "./ripSelectors";

const ROLE_TEXT: Record<TitleRole, string> = {
    main: "Feature",
    episode: "Episode",
    extra: "Extra",
    playAll: "Play all",
    duplicate: "Repeat",
};
const KIND_TEXT: Record<ClassifiedDisc["kind"], string> = {
    movie: "Looks like a film",
    series: "Looks like episodes",
    unknown: "Could not tell what the disc is",
};

const durationText = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    const s = String(seconds % 60).padStart(2, "0");
    return h > 0 ? `${h}:${m}:${s}` : `${Number(m)}:${s}`;
};

const sizeText = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

const titleText = (title: ClassifiedTitle) =>
    [
        `#${title.index}`,
        durationText(title.durationSeconds),
        sizeText(title.sizeBytes),
        `${title.chapters} ch`,
        title.role === "duplicate" ? `same as #${title.duplicateOf}` : undefined,
    ]
        .filter(Boolean)
        .join(" · ");

const DiscTitles: React.FC<{ disc: ClassifiedDisc }> = ({ disc }) => (
    <Stack spacing={0.5}>
        <Typography variant="body2" color="text.secondary">
            {[disc.discType, disc.name].filter(Boolean).join(" · ")} · {KIND_TEXT[disc.kind]}
        </Typography>
        {disc.titles.map((title) => (
            <Stack key={title.index} direction="row" spacing={1} alignItems="center">
                <Chip
                    size="small"
                    variant={title.role === "main" || title.role === "episode" ? "filled" : "outlined"}
                    label={ROLE_TEXT[title.role]}
                    sx={{ minWidth: 72 }}
                />
                <Typography variant="body2">{titleText(title)}</Typography>
            </Stack>
        ))}
    </Stack>
);

const MatchRow: React.FC<{ match: DiscMatch; chosen: boolean; onChoose: () => void }> = ({ match, chosen, onChoose }) => (
    <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box sx={{ width: 46, aspectRatio: "2 / 3", flexShrink: 0, bgcolor: "action.hover", borderRadius: 0.5, overflow: "hidden" }}>
            {match.posterPath && (
                <Box
                    component="img"
                    src={tmdbPosterUrl(match.posterPath)}
                    alt=""
                    sx={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
            )}
        </Box>
        <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2">
                {match.year ? `${match.title} (${match.year})` : match.title}
                {match.kind === "tv" && " · Series"}
            </Typography>
            <Typography variant="caption" color="text.secondary">
                {match.runtimeMinutes === null ? "No runtime" : `${match.runtimeMinutes} min`}
            </Typography>
            {match.runtimeFits && <Chip size="small" color="success" variant="outlined" label="Runtime fits" sx={{ ml: 1 }} />}
        </Box>
        <Button size="small" variant={chosen ? "contained" : "outlined"} sx={{ ml: "auto" }} onClick={onChoose}>
            {chosen ? "Chosen" : "Use"}
        </Button>
    </Stack>
);

/** Who the disc is on TMDB: the candidates, and a box for a title or a TMDB address when none is right. */
const DiscIdentityBlock: React.FC<{
    agentId: string;
    drive: string;
    identity: DiscIdentity;
    chosen?: DiscMatch;
    last?: LastSeries;
}> = ({ agentId, drive, identity, chosen, last }) => {
    const [query, setQuery] = React.useState("");
    const search = () => query.trim() && sendIdentify(agentId, drive, query.trim());
    return (
        <Stack spacing={1}>
            <Stack direction="row" spacing={1}>
                <TextField
                    size="small"
                    fullWidth
                    placeholder="Title or TMDB address"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => event.key === "Enter" && search()}
                />
                <Button disabled={!query.trim() || identity.state === "searching"} onClick={search}>
                    Search
                </Button>
                {identity.state === "done" && identity.manual && (
                    <Button
                        onClick={() => {
                            setQuery("");
                            sendIdentify(agentId, drive);
                        }}
                    >
                        Automatic
                    </Button>
                )}
            </Stack>
            {identity.state === "searching" && <LinearProgress />}
            {identity.state === "failed" && <Alert severity="warning">{identity.error}</Alert>}
            {identity.state === "done" && (
                <>
                    <Typography variant="body2" color="text.secondary">
                        {identity.matches.length === 0 ? `Nothing found for "${identity.query}".` : `Found for "${identity.query}"`}
                        {identity.season !== undefined && ` · season ${identity.season}`}
                        {identity.disc !== undefined && ` · disc ${identity.disc}`}
                    </Typography>
                    {identity.sure && <Chip size="small" color="success" label="Sure" sx={{ alignSelf: "flex-start" }} />}
                    {last && (
                        <Box>
                            <Button size="small" onClick={() => sendChoose(agentId, drive, last.tmdbId, "tv", last.season)}>
                                {`Continue ${last.title} · season ${last.season}`}
                            </Button>
                        </Box>
                    )}
                    {identity.matches.map((match) => (
                        <MatchRow
                            key={`${match.kind}-${match.tmdbId}`}
                            match={match}
                            chosen={chosen?.tmdbId === match.tmdbId && chosen.kind === match.kind}
                            onChoose={() => sendChoose(agentId, drive, match.tmdbId, match.kind, undefined)}
                        />
                    ))}
                </>
            )}
        </Stack>
    );
};

/** The title of a Blu-ray if it has one, else the label of the disc. */
const discText = ({ hasDisc, title, label }: AgentDriveInfo) => (hasDisc ? title || label || "Disc" : "No disc");

/** The first 20 digits of the fingerprint in upper case, in groups of four: what the agent shows on its own computer (Short in the agent's identity.go, keep them the same). */
const fingerprintText = (fingerprint: string) => fingerprint.slice(0, 20).toUpperCase().match(/.{4}/g)?.join(" ") ?? fingerprint;

const lastSeenText = (lastSeen: number) => new Date(lastSeen).toLocaleString();

const AgentCard: React.FC<{ agent: AgentInfo; selected: boolean; isAdmin: boolean }> = ({ agent, selected, isAdmin }) => {
    const dispatch = useAppDispatch();
    const { id, name, fingerprint, status, version, online, lastSeen, drives, lastSeries } = agent;
    return (
        <Card variant="outlined" sx={selected ? { borderColor: "primary.main", borderWidth: 2 } : undefined}>
            <CardContent>
                <Stack spacing={1}>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                        <Typography variant="h6">{name}</Typography>
                        {status === "accepted" && (
                            <Chip size="small" color={online ? "success" : "default"} label={online ? "Online" : "Offline"} />
                        )}
                        {status === "pending" && <Chip size="small" color="warning" label="Waiting for you" />}
                        {status === "revoked" && <Chip size="small" color="error" label="Revoked" />}
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                        Version {version} · last seen {lastSeenText(lastSeen)}
                    </Typography>
                    <Box>
                        <Typography variant="caption" color="text.secondary">
                            Fingerprint
                        </Typography>
                        <Typography sx={{ fontFamily: "monospace", wordBreak: "break-all" }}>{fingerprintText(fingerprint)}</Typography>
                    </Box>
                    {online &&
                        drives.map((drive) => (
                            <Stack key={drive.id} spacing={0.5}>
                                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                                    <Typography>
                                        {drive.id} {discText(drive)}
                                    </Typography>
                                    <Stack direction="row" spacing={1} alignItems="center">
                                        {drive.hasDisc && (
                                            <Button
                                                size="small"
                                                disabled={drive.scan?.state === "scanning" || drive.rip?.state === "ripping"}
                                                onClick={() => sendScan(id, drive.id)}
                                            >
                                                {drive.scan?.state === "done" ? "Scan again" : "Scan"}
                                            </Button>
                                        )}
                                        <Button size="small" disabled={drive.rip?.state === "ripping"} onClick={() => sendEject(id, drive.id)}>
                                            Eject
                                        </Button>
                                    </Stack>
                                </Stack>
                                {drive.scan?.state === "scanning" && (
                                    <Box>
                                        <LinearProgress
                                            variant={drive.scan.percent === undefined ? "indeterminate" : "determinate"}
                                            value={drive.scan.percent}
                                        />
                                        <Typography variant="caption" color="text.secondary">
                                            {[
                                                drive.scan.percent === undefined ? undefined : `${drive.scan.percent} %`,
                                                drive.scan.stage ?? "Starting the scan",
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </Typography>
                                    </Box>
                                )}
                                {drive.scan?.state === "failed" && <Alert severity="error">{drive.scan.error}</Alert>}
                                {drive.scan?.state === "done" && <DiscTitles disc={drive.scan.disc} />}
                                {drive.scan?.state === "done" && drive.identity && (
                                    <DiscIdentityBlock
                                        agentId={id}
                                        drive={drive.id}
                                        identity={drive.identity}
                                        chosen={drive.plan?.match}
                                        last={lastSeries}
                                    />
                                )}
                                {drive.scan?.state === "done" && drive.plan && (
                                    <DiscPlanBlock agentId={id} drive={drive.id} disc={drive.scan.disc} plan={drive.plan} />
                                )}
                                {drive.scan?.state === "done" && drive.plan && (
                                    <DiscRipBlock agentId={id} drive={drive.id} plan={drive.plan} rip={drive.rip} />
                                )}
                            </Stack>
                        ))}
                    {status === "pending" && (
                        <Typography variant="body2">Accept only if this is the fingerprint the agent shows on its own computer.</Typography>
                    )}
                    <Stack direction="row" spacing={1}>
                        {status === "accepted" && (
                            <Button
                                variant={selected ? "contained" : "outlined"}
                                disabled={selected}
                                onClick={() => dispatch(agentSelected(id))}
                            >
                                {selected ? "Selected" : "Select"}
                            </Button>
                        )}
                        {status === "pending" && isAdmin && (
                            <Button variant="contained" onClick={() => sendAgentAction("agent_accept", id)}>
                                Accept
                            </Button>
                        )}
                        {status !== "revoked" && isAdmin && (
                            <Button color="error" onClick={() => sendAgentAction("agent_revoke", id)}>
                                {status === "pending" ? "Reject" : "Revoke"}
                            </Button>
                        )}
                    </Stack>
                </Stack>
            </CardContent>
        </Card>
    );
};

/** The computers that rip discs for VID: link a new one, pick the one to work with. */
export const RipPage: React.FC = () => {
    const agents = useAppSelector(selectAgents);
    const selected = useAppSelector(selectSelectedAgent);
    const isAdmin = useAppSelector(selectCurrentUser)?.roles.includes("admin") ?? false;
    // A pending agent is the first thing to see, then the ones that are linked.
    const order = { pending: 0, accepted: 1, revoked: 2 };
    const sorted = agents && [...agents].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Stack spacing={1.5}>
                {sorted && sorted.length === 0 && (
                    <Typography color="text.secondary">
                        No computer has linked yet. Start the rip agent on a computer: it shows up here and waits for you to accept it.
                    </Typography>
                )}
                {sorted?.map((agent) => <AgentCard key={agent.id} agent={agent} selected={agent.id === selected?.id} isAdmin={isAdmin} />)}
            </Stack>
        </Box>
    );
};
