package com.liketrek.trek;

/**
 * When the stored copy of the server's UI (TrekOfflineShell) takes over from
 * the server itself. With a network but the server out of reach (a home
 * server behind a VPN that is off), the connection to it hangs until the
 * system gives up, minutes later, and the app showed a white page all that
 * time. So with a copy to fall back on, the server's first page gets a short
 * deadline, and a failed load goes to the copy at once instead of trying
 * again first. Without a copy, nothing changes.
 */
final class OfflineTakeover {

    /**
     * How long the server's first page may take to answer while a copy waits.
     * The address screen gives a server as long (PROBE_TIMEOUT_MS in
     * native-shell/main.ts) before it calls it out of reach.
     */
    static final long START_DEADLINE_MS = 8000;

    /** What a failed load of the page itself leads to. */
    enum Next {
        /** Load the page once more: the network may only have been held back for a moment. */
        RETRY,
        /** The stored copy takes over, with the app's own offline data. */
        COPY,
        /** The address screen, which says why and offers another server. */
        ADDRESS_SCREEN,
    }

    private OfflineTakeover() {}

    /** Whether the server's first page runs against the deadline: only with a copy that is not already in front. */
    static boolean watchStart(boolean hasCopy, boolean copyActive) {
        return hasCopy && !copyActive;
    }

    static Next afterPageFailed(boolean networkError, boolean retried, boolean hasCopy, boolean copyActive) {
        if (!networkError) return Next.ADDRESS_SCREEN;
        // A retry would wait for the server a second time, with the copy right here.
        if (hasCopy && !copyActive) return Next.COPY;
        return retried ? Next.ADDRESS_SCREEN : Next.RETRY;
    }
}
