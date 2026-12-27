package com.liketrek.trek;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;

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
     * off) never does. A host with several addresses is knocked at on all of
     * them, as the web view tries them too: a dead IPv6 address says nothing
     * about the IPv4 one.
     */
    static boolean reaches(InetSocketAddress address, int timeoutMs) {
        if (address == null) return false;
        try {
            return reachesAny(InetAddress.getAllByName(address.getHostString()), address.getPort(), timeoutMs);
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    /**
     * Whether any of the addresses takes a connection within the time, each
     * tried on a thread of its own. The first that does answers for all; the
     * others end by themselves once their time is up.
     */
    static boolean reachesAny(InetAddress[] addresses, int port, int timeoutMs) {
        BlockingQueue<Boolean> answers = new LinkedBlockingQueue<>();
        for (InetAddress address : addresses) {
            Thread knock = new Thread(() -> answers.add(connects(address, port, timeoutMs)), "TrekStartKnock");
            knock.setDaemon(true);
            knock.start();
        }
        try {
            for (int i = 0; i < addresses.length; i++) {
                if (answers.take()) return true;
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return false;
    }

    private static boolean connects(InetAddress address, int port, int timeoutMs) {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(address, port), timeoutMs);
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
