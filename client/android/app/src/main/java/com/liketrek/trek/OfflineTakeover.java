package com.liketrek.trek;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.URISyntaxException;

/**
 * When the stored copy of the server's UI (TrekOfflineShell) takes over from
 * the server itself. With a network but the server out of reach (a home
 * server behind a VPN that is off), the connection to it hangs until the
 * system gives up, minutes later, and the app showed a white page all that
 * time. So with a copy to fall back on, the server's first page gets a short
 * deadline, and a failed load goes to the copy at once instead of trying
 * again first, unless a sign-in just came back from the browser: the server's
 * own page gets a second try then, as the code it brings works only once.
 * Without a copy, nothing changes. A server that took the
 * connection is there, only slow (a cold start, weak mobile data): its page
 * is waited for as before, the deadline does not hand it to the copy.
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

    /**
     * At the deadline: the copy takes over only from a server that has not even
     * taken the connection. One that took it answers in its own time.
     */
    static boolean takeOverAtDeadline(boolean serverConnected) {
        return !serverConnected;
    }

    /** The server's host and port, unresolved, to knock at. Null for an address without a host. */
    static InetSocketAddress serverAddress(String server) {
        if (server == null) return null;
        try {
            URI uri = new URI(server);
            String host = uri.getHost();
            if (host == null || host.isEmpty()) return null;
            if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
            int port = uri.getPort();
            if (port < 0) port = "http".equalsIgnoreCase(uri.getScheme()) ? 80 : 443;
            return InetSocketAddress.createUnresolved(host, port);
        } catch (URISyntaxException | IllegalArgumentException e) {
            return null;
        }
    }

    /**
     * Whether the server takes a connection within the time. Blocks, so it runs
     * off the main thread. A connection only, no request: a slow server takes
     * it at once, an address nothing answers (a home server while the VPN is
     * off) never does.
     */
    static boolean reaches(InetSocketAddress address, int timeoutMs) {
        if (address == null) return false;
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(address.getHostString(), address.getPort()), timeoutMs);
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    static Next afterPageFailed(boolean networkError, boolean retried, boolean hasCopy, boolean copyActive, boolean authReturnPending) {
        if (!networkError) return Next.ADDRESS_SCREEN;
        // A retry would wait for the server a second time, with the copy right here.
        // Worth it only for a sign-in to redeem, which the copy would spend on a
        // network that is still held back.
        if (hasCopy && !copyActive) return authReturnPending && !retried ? Next.RETRY : Next.COPY;
        return retried ? Next.ADDRESS_SCREEN : Next.RETRY;
    }
}
