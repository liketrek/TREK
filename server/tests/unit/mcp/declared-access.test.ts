/**
 * Who may see each built-in MCP entry is stated on the entry itself. The
 * registry the application boots denies an entry that states nothing to every
 * scoped session (an OAuth token, the in-app assistant), so a forgotten marker
 * hides the entry instead of handing it to any token; this suite holds every
 * built-in to an explicit marker and the application to that default.
 */
import { McpController, Tool, type McpContext, type McpRegistry } from '../../../src/nest-mcp';
import { withRequestContext } from '../../../src/nest/database/request-context';
import { createMcpTestRegistry } from '../../helpers/mcp-test-controllers';
import { bootTestApp } from '../../helpers/test-app';
import { MikroORM } from '@mikro-orm/core';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp';

import { describe, it, expect, beforeAll } from 'vitest';

@McpController()
class UndeclaredMcp {
  @Tool({ name: 'undeclared_probe', inputSchema: {} })
  async probe() {
    return { content: [{ type: 'text' as const, text: 'reached' }] };
  }
}

let registry: McpRegistry;
let orm: MikroORM;

beforeAll(async () => {
  registry = await createMcpTestRegistry();
  orm = (await bootTestApp()).get(MikroORM);
});

/** The tool names a session with this context gets, without serving them. */
async function toolNames(ctx: McpContext): Promise<string[]> {
  const names: string[] = [];
  const server = {
    registerTool: (name: string) => names.push(name),
    registerResource: () => undefined,
    registerPrompt: () => undefined,
  } as unknown as McpServer;
  await withRequestContext(orm, () => registry.attach(server, ctx));
  return names;
}

describe('MCP entry access', () => {
  it('every built-in tool, resource and prompt declares who may see it', () => {
    const undeclared = registry
      .list()
      .filter((entry) => entry.access === undefined)
      .map((entry) => `${entry.kind} ${entry.name} (${entry.className}.${entry.methodName})`);
    expect(undeclared).toEqual([]);
  });

  it('an entry without a marker reaches only the sessions without scopes', async () => {
    registry.register(new UndeclaredMcp());
    expect(await toolNames({ userId: 1, scopes: null, isStaticToken: true })).toContain('undeclared_probe');
    expect(await toolNames({ userId: 1, scopes: null, isStaticToken: false })).toContain('undeclared_probe');
    expect(await toolNames({ userId: 1, scopes: ['weather:read'], isStaticToken: false })).not.toContain(
      'undeclared_probe',
    );
    expect(await toolNames({ userId: 1, scopes: ['trips:read', 'trips:write'], isStaticToken: false })).not.toContain(
      'undeclared_probe',
    );
  });
});
