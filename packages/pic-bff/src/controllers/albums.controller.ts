import {
    AddAlbumPhotosRequest,
    AddAlbumPhotosSchema,
    AlbumDetail,
    AlbumIdParams,
    AlbumIdParamsSchema,
    AlbumNameRequest,
    AlbumPhotoParams,
    AlbumPhotoParamsSchema,
    AlbumSummary,
    CreateAlbumSchema,
    PhotoTag,
    RenameAlbumSchema,
    SetAlbumCoverRequest,
    SetAlbumCoverSchema,
} from "@pic/common";
import { Route, UseQueryRunner } from "@uxp/bff-common";
import { FastifyRequest } from "fastify";
import { albumService } from "../library/album.service";

export class AlbumsController {
    @Route("get", "/albums", { authenticate: true })
    @UseQueryRunner()
    async getAlbums(): Promise<AlbumSummary[]> {
        return albumService.getAlbums();
    }

    @Route("get", "/albums/names", { authenticate: true })
    @UseQueryRunner()
    async getAlbumNames(): Promise<PhotoTag[]> {
        return albumService.getAlbumNames();
    }

    @Route("post", "/albums", { authenticate: true, schema: CreateAlbumSchema })
    @UseQueryRunner()
    async createAlbum(req: FastifyRequest<{ Body: AlbumNameRequest }>): Promise<AlbumSummary> {
        return albumService.createAlbum(req.body.name);
    }

    @Route("get", "/albums/:id", { authenticate: true, schema: AlbumIdParamsSchema })
    @UseQueryRunner()
    async getAlbum(req: FastifyRequest<{ Params: AlbumIdParams }>): Promise<AlbumDetail> {
        return albumService.getAlbum(req.params.id);
    }

    @Route("put", "/albums/:id", { authenticate: true, schema: RenameAlbumSchema })
    @UseQueryRunner()
    async renameAlbum(req: FastifyRequest<{ Params: AlbumIdParams; Body: AlbumNameRequest }>): Promise<void> {
        await albumService.renameAlbum(req.params.id, req.body.name);
    }

    @Route("delete", "/albums/:id", { authenticate: true, schema: AlbumIdParamsSchema })
    @UseQueryRunner()
    async deleteAlbum(req: FastifyRequest<{ Params: AlbumIdParams }>): Promise<void> {
        await albumService.deleteAlbum(req.params.id);
    }

    @Route("post", "/albums/:id/photos", { authenticate: true, schema: AddAlbumPhotosSchema })
    @UseQueryRunner()
    async addPhotos(req: FastifyRequest<{ Params: AlbumIdParams; Body: AddAlbumPhotosRequest }>): Promise<void> {
        await albumService.addPhotos(req.params.id, req.body.photoIds);
    }

    @Route("delete", "/albums/:id/photos/:photoId", { authenticate: true, schema: AlbumPhotoParamsSchema })
    @UseQueryRunner()
    async removePhoto(req: FastifyRequest<{ Params: AlbumPhotoParams }>): Promise<void> {
        await albumService.removePhoto(req.params.id, req.params.photoId);
    }

    @Route("put", "/albums/:id/cover", { authenticate: true, schema: SetAlbumCoverSchema })
    @UseQueryRunner()
    async setCover(req: FastifyRequest<{ Params: AlbumIdParams; Body: SetAlbumCoverRequest }>): Promise<void> {
        await albumService.setCover(req.params.id, req.body.photoId);
    }
}
