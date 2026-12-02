/**
 * FE-AI-SOURCES-001 to FE-AI-SOURCES-002
 *
 * The pages an answer cites from the provider's web search: a chip per page
 * with its site and title, opening in a new tab without telling the page who
 * sent the reader, and the block they form in an answer.
 */
import { describe, expect, it } from 'vitest';

import { fireEvent, render, screen } from '../../../tests/helpers/render';
import AssistantSources from './AssistantSources';
import { messageBlocks } from './assistantParts';

describe('AssistantSources', () => {
  it('FE-AI-SOURCES-001: names each page by its site and title, and opens it in a new tab', () => {
    render(
      <AssistantSources
        sources={[
          { url: 'https://www.rostock.de/hafen', title: 'Stadthafen Rostock' },
          { url: 'https://example.org/a', title: 'https://example.org/a' },
        ]}
      />
    );
    expect(screen.getByRole('navigation', { name: 'Sources' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /rostock\.de/ });
    expect(link).toHaveAttribute('href', 'https://www.rostock.de/hafen');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noreferrer');
    expect(screen.getByText('Stadthafen Rostock')).toBeInTheDocument();
    // A title that is only the address shows the site alone.
    expect(screen.getByRole('link', { name: 'example.org' })).toBeInTheDocument();
  });

  it('FE-AI-SOURCES-002: bundles citations from multiple steps below the changes and keeps links with JSON titles', () => {
    const exa = 'https://exa.ai/library/places?example=test';
    const blocks = messageBlocks(
      {
        id: 'm1',
        role: 'assistant',
        status: 'complete',
        createdAt: '2026-10-23T10:00:00.000Z',
        parts: [
          { type: 'tool-call', toolCallId: 'web-1', toolName: 'web_search', args: { query: 'x' }, result: 'searched' },
          {
            type: 'data-trek-sources',
            data: {
              sources: [
                { url: 'https://a.example', title: 'https://a.example' },
                { url: exa, title: '{"places":[{"id":"truncated' },
              ],
            },
          },
          { type: 'text', text: 'Eat at the harbour.' },
          { type: 'tool-call', toolCallId: 'w1', toolName: 'create_todo', args: {}, approval: { id: 'w1' } },
          { type: 'data-trek-sources', data: { sources: [{ url: 'https://a.example', title: 'Harbour guide' }] } },
        ],
      },
      false
    );
    expect(blocks.map((block) => block.kind)).toEqual(['steps', 'text', 'change', 'sources']);
    const sources = blocks.find((block) => block.kind === 'sources')?.sources;
    expect(sources).toEqual([
      { url: 'https://a.example', title: 'Harbour guide' },
      { url: exa, title: '' },
    ]);
    render(<AssistantSources sources={sources ?? []} />);
    expect(screen.getByRole('link', { name: 'exa.ai' })).toHaveAttribute('href', exa);
  });

  it('shows three links by default and lets the reader expand and collapse the list', () => {
    render(
      <AssistantSources
        sources={['One', 'Two', 'Three', 'Four'].map((title) => ({ title, url: `https://example.org/${title}` }))}
      />
    );
    expect(screen.getAllByRole('link')).toHaveLength(3);
    const more = screen.getByRole('button', { name: 'More sources' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(screen.getAllByRole('link')).toHaveLength(4);
    const less = screen.getByRole('button', { name: 'Show less' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(less);
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });
});
