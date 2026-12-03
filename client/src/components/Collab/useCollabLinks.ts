import type { CollabLink } from '@trek/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import { collabLinkRepo, type LinkFields } from '../../repo/collabLinkRepo';
import { offlineOr } from '../../utils/needsConnection';
import { useToast } from '../shared/Toast';

type LinksState = { tripId: number; links: CollabLink[]; status: 'loading' | 'ready' | 'error' };

const EMPTY_LINKS: CollabLink[] = [];

export function collabLinkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function insertLink(links: CollabLink[], link: CollabLink): CollabLink[] {
  return links.some((row) => row.id === link.id) ? links : [link, ...links];
}

function updateLink(links: CollabLink[], link: CollabLink): CollabLink[] {
  return links
    .map((row) => (row.id === link.id ? { ...row, ...link } : row))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
}

export function useCollabLinks(tripId: number) {
  const { t } = useTranslation();
  const toast = useToast();
  const [state, setState] = useState<LinksState>({ tripId, links: EMPTY_LINKS, status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const reportLoadError = useRef(() => toast.error(t('common.error')));
  reportLoadError.current = () => toast.error(t('common.error'));

  useEffect(() => {
    let cancelled = false;
    const changes: Array<(links: CollabLink[]) => CollabLink[]> = [];
    let reading = true;
    setState((current) => ({
      tripId,
      links: current.tripId === tripId ? current.links : EMPTY_LINKS,
      status: 'loading',
    }));

    const handler = (msg: { type?: string; tripId?: number | string; link?: CollabLink; linkId?: number }) => {
      if (String(msg.tripId) !== String(tripId)) return;
      const { link, linkId } = msg;
      const change =
        msg.type === 'collab:link:created' && link
          ? (links: CollabLink[]) => insertLink(links, link)
          : msg.type === 'collab:link:updated' && link
            ? (links: CollabLink[]) => updateLink(links, link)
            : msg.type === 'collab:link:deleted' && linkId
              ? (links: CollabLink[]) => links.filter((row) => row.id !== linkId)
              : null;
      if (!change) return;
      if (reading) changes.push(change);
      setState((current) => (current.tripId === tripId ? { ...current, links: change(current.links) } : current));
    };

    const unsubscribe = collabLinkRepo.subscribe(handler);
    void collabLinkRepo.list(tripId).then(
      (data) => {
        if (cancelled) return;
        reading = false;
        const links = changes.reduce((rows, change) => change(rows), data.links || []);
        setState({ tripId, links, status: 'ready' });
      },
      () => {
        if (cancelled) return;
        reading = false;
        setState((current) => ({ ...current, status: 'error' }));
        reportLoadError.current();
      }
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [tripId, attempt]);

  const changeLinks = (update: (links: CollabLink[]) => CollabLink[]) =>
    setState((current) => (current.tripId === tripId ? { ...current, links: update(current.links) } : current));
  const reportWriteError = () => toast.error(offlineOr(t, t('common.error')));

  const save = async (data: LinkFields, id?: number) => {
    try {
      const { link } =
        id == null ? await collabLinkRepo.create(tripId, data) : await collabLinkRepo.update(tripId, id, data);
      changeLinks((links) => (id == null ? insertLink(links, link) : updateLink(links, link)));
    } catch (error) {
      reportWriteError();
      throw error;
    }
  };

  const toggle = async (link: CollabLink) => {
    try {
      const { link: saved } = await collabLinkRepo.update(tripId, link.id, { pinned: !link.pinned });
      changeLinks((links) => updateLink(links, saved));
    } catch {
      reportWriteError();
    }
  };

  const remove = async (id: number) => {
    try {
      await collabLinkRepo.remove(tripId, id);
      changeLinks((links) => links.filter((link) => link.id !== id));
    } catch {
      reportWriteError();
    }
  };

  return {
    links: state.tripId === tripId ? state.links : EMPTY_LINKS,
    status: state.tripId === tripId ? state.status : 'loading',
    retry: () => setAttempt((value) => value + 1),
    save,
    toggle,
    remove,
  };
}
