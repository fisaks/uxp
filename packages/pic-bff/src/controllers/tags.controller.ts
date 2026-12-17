import { TagCount, TagIdParams, TagIdParamsSchema, TimelinePhoto, UntagPhotosRequest, UntagPhotosSchema } from "@pic/common";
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
}
