import { MergeTagRequest, MergeTagSchema, RenameTagRequest, RenameTagSchema, TagCount, TagIdParams, TagIdParamsSchema, TimelinePhoto, UntagPhotosRequest, UntagPhotosSchema } from "@pic/common";
import { Route, UseQueryRunner } from "@uxp/bff-common";
import { FastifyRequest } from "fastify";
import { tagService } from "../library/tag.service";

export class TagsController {
    /** Every tag in use, with the number of photos, by name. */
    @Route("get", "/tags", { authenticate: true })
    @UseQueryRunner()
    async getTags(): Promise<TagCount[]> {
        return tagService.getTags();
    }

    @Route("get", "/tags/:id/photos", { authenticate: true, schema: TagIdParamsSchema })
    @UseQueryRunner()
    async getTaggedPhotos(req: FastifyRequest<{ Params: TagIdParams }>): Promise<{ tag: { id: number; name: string }; photos: TimelinePhoto[] }> {
        return tagService.getTaggedPhotos(req.params.id);
    }

    /** Takes the tag off the given photos (the tag page's bulk "Untag"). */
    @Route("post", "/tags/:id/untag", { authenticate: true, schema: UntagPhotosSchema })
    @UseQueryRunner()
    async untagPhotos(req: FastifyRequest<{ Params: TagIdParams; Body: UntagPhotosRequest }>): Promise<void> {
        await tagService.removeTagFromPhotos(req.params.id, req.body.photoIds);
    }

    @Route("put", "/tags/:id", { authenticate: true, schema: RenameTagSchema })
    @UseQueryRunner()
    async renameTag(req: FastifyRequest<{ Params: TagIdParams; Body: RenameTagRequest }>): Promise<void> {
        await tagService.renameTag(req.params.id, req.body.name);
    }

    @Route("delete", "/tags/:id", { authenticate: true, schema: TagIdParamsSchema })
    @UseQueryRunner()
    async deleteTag(req: FastifyRequest<{ Params: TagIdParams }>): Promise<void> {
        await tagService.deleteTag(req.params.id);
    }

    /** Moves the photos of this tag to another tag and deletes this one. */
    @Route("post", "/tags/:id/merge", { authenticate: true, schema: MergeTagSchema })
    @UseQueryRunner({ transactional: true })
    async mergeTag(req: FastifyRequest<{ Params: TagIdParams; Body: MergeTagRequest }>): Promise<void> {
        await tagService.mergeTag(req.params.id, req.body.targetId);
    }
}
