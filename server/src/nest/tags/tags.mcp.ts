import {
  McpController,
  Tool,
  type McpContext,
  TOOL_ANNOTATIONS_READONLY,
  TOOL_ANNOTATIONS_WRITE,
  TOOL_ANNOTATIONS_DELETE,
  TOOL_ANNOTATIONS_NON_IDEMPOTENT,
  errorResult,
  ok,
} from '../../nest-mcp';
import { TagWritesService } from './tag-writes.service';
import { TagsService } from './tags.service';
import { idSchema } from '@trek/shared';

import { z } from 'zod';

/**
 * Tags MCP tools — pilot for the decorator-driven registry. Ported 1:1 from
 * the legacy src/mcp/tools/tags.ts registrar: identical names, descriptions,
 * schemas, annotations, scope gating (places read/write via the declarative
 * access markers + trekMcpAccessPolicy) and error/payload shapes.
 */
@McpController()
export class TagsMcp {
  // The writes go through TagWritesService with no socket to leave out: every tab of the caller reads its tags again.
  constructor(
    private readonly tags: TagsService,
    private readonly writes: TagWritesService,
  ) {}

  @Tool({
    name: 'list_tags',
    description: 'List all tags belonging to the current user.',
    inputSchema: {},
    annotations: TOOL_ANNOTATIONS_READONLY,
    access: { group: 'places', mode: 'read' },
  })
  async listTags(_args: Record<string, never>, ctx: McpContext) {
    const tags = await this.tags.list(ctx.userId);
    return ok({ tags });
  }

  @Tool({
    name: 'create_tag',
    description:
      'Create a personal tag (user-scoped label for places). A name stands once per person, whatever its case: when you have a tag of that name already, that tag is returned as it is (its color unchanged) and nothing new is made.',
    inputSchema: {
      name: z.string().min(1).max(100),
      color: z.string().optional().describe('Hex color string e.g. #6366f1'),
    },
    annotations: TOOL_ANNOTATIONS_NON_IDEMPOTENT,
    access: { group: 'places', mode: 'write' },
  })
  async createTag({ name, color }: { name: string; color?: string }, ctx: McpContext) {
    const tag = await this.writes.create(ctx.userId, name, color, undefined);
    return ok({ tag });
  }

  @Tool({
    name: 'update_tag',
    description: 'Update the name or color of an existing tag.',
    inputSchema: {
      tagId: idSchema,
      name: z.string().optional(),
      color: z.string().optional(),
    },
    annotations: TOOL_ANNOTATIONS_WRITE,
    access: { group: 'places', mode: 'write' },
  })
  async updateTag({ tagId, name, color }: { tagId: number; name?: string; color?: string }, ctx: McpContext) {
    if (!(await this.tags.getByIdAndUser(tagId, ctx.userId))) return errorResult('Tag not found.');
    const tag = await this.writes.update(ctx.userId, tagId, { name, color }, undefined);
    if (!tag) return errorResult('Tag not found.');
    return ok({ tag });
  }

  @Tool({
    name: 'delete_tag',
    description: 'Delete a tag (removes it from all places it was attached to).',
    inputSchema: {
      tagId: idSchema,
    },
    annotations: TOOL_ANNOTATIONS_DELETE,
    access: { group: 'places', mode: 'write' },
  })
  async deleteTag({ tagId }: { tagId: number }, ctx: McpContext) {
    if (!(await this.tags.getByIdAndUser(tagId, ctx.userId))) return errorResult('Tag not found.');
    await this.writes.remove(ctx.userId, tagId, undefined);
    return ok({ success: true });
  }
}
