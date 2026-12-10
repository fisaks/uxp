import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import { Box, Button, Chip, IconButton, Link, Stack, SxProps, Theme, Typography } from "@mui/material";
import { MovieDetails } from "@vid/common";
import React, { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { SEARCH_PATH } from "../../menu";
import { GENRE_PARAM, PERSON_PARAM } from "../search/SearchPage";

const CAST_SHOWN = 10;

const searchTo = (param: string, value: string) => `${SEARCH_PATH}?${new URLSearchParams({ [param]: value })}`;

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
    <Box sx={{ mb: 1.5 }}>
        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>
            {label}
        </Typography>
        {children}
    </Box>
);

/** Opens the person's page on TMDB. Nothing when the id is not known. */
const TmdbPersonLink: React.FC<{ name: string; id: number | undefined }> = ({ name, id }) =>
    id === undefined ? null : (
        <IconButton
            size="small"
            component="a"
            href={`https://www.themoviedb.org/person/${id}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${name} on TMDB`}
            sx={{ p: 0.5, my: -0.5, ml: 0.25, verticalAlign: "middle" }}
        >
            <OpenInNewIcon sx={{ fontSize: 16, color: "text.secondary" }} />
        </IconButton>
    );

const PersonLinks: React.FC<{ names: string[]; personIds: Record<string, number> | undefined }> = ({ names, personIds }) => (
    <Typography>
        {names.map((name, i) => (
            <React.Fragment key={name}>
                {i > 0 && ", "}
                <Link component={RouterLink} to={searchTo(PERSON_PARAM, name)}>
                    {name}
                </Link>
                <TmdbPersonLink name={name} id={personIds?.[name]} />
            </React.Fragment>
        ))}
    </Typography>
);

/** What TMDB says beyond the overview: the genres, the director or creators, the cast and the trailer. Names and genres open a search. */
export const MovieDetailsBlock: React.FC<{ details: MovieDetails }> = ({ details }) => {
    const [allCast, setAllCast] = useState(false);
    const { genres, directors, creators, cast, trailerKey, personIds } = details;
    const shownCast = allCast ? cast : cast.slice(0, CAST_SHOWN);

    return (
        <Box sx={{ mb: 2 }}>
            {genres.length > 0 && (
                <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ mb: 1.5 }}>
                    {genres.map((genre) => (
                        <Chip key={genre} size="small" label={genre} component={RouterLink} to={searchTo(GENRE_PARAM, genre)} clickable />
                    ))}
                </Stack>
            )}
            {directors.length > 0 && (
                <Row label={directors.length === 1 ? "Director" : "Directors"}>
                    <PersonLinks names={directors} personIds={personIds} />
                </Row>
            )}
            {creators.length > 0 && (
                <Row label="Created by">
                    <PersonLinks names={creators} personIds={personIds} />
                </Row>
            )}
            {cast.length > 0 && (
                <Row label="Cast">
                    <Stack gap={0.25}>
                        {shownCast.map(({ name, character }) => (
                            <Typography key={name} variant="body2">
                                <Link component={RouterLink} to={searchTo(PERSON_PARAM, name)}>
                                    {name}
                                </Link>
                                <TmdbPersonLink name={name} id={personIds?.[name]} />
                                {character && <Typography component="span" variant="body2" color="text.secondary">{` as ${character}`}</Typography>}
                            </Typography>
                        ))}
                    </Stack>
                    {cast.length > CAST_SHOWN && (
                        <Button size="small" onClick={() => setAllCast(!allCast)} sx={{ mt: 0.5 }}>
                            {allCast ? "Show fewer" : `Show all ${cast.length}`}
                        </Button>
                    )}
                </Row>
            )}
            {trailerKey && (
                <Link href={`https://www.youtube.com/watch?v=${trailerKey}`} target="_blank" rel="noopener noreferrer">
                    Trailer
                </Link>
            )}
        </Box>
    );
};

/** The tagline of the details. Nothing when TMDB has none. */
export const Tagline: React.FC<{ details: MovieDetails | null; sx?: SxProps<Theme> }> = ({ details, sx }) =>
    details?.tagline ? (
        <Typography color="text.secondary" sx={[{ fontStyle: "italic", mb: 1 }, ...(Array.isArray(sx) ? sx : [sx])]}>
            {details.tagline}
        </Typography>
    ) : null;

/** The facts of the details for the line under the title, such as `FI 12 · 1 h 52 min`. Series add the network and the first year. */
export const detailFacts = ({ certification, network, firstAirDate }: MovieDetails) =>
    [certification, network, firstAirDate?.slice(0, 4)].filter(Boolean) as string[];
