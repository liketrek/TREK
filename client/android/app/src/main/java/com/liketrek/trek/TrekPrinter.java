package com.liketrek.trek;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.ClientCertRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.PluginCall;
import org.json.JSONException;
import org.json.JSONTokener;

/** Renders just the print document, without the app's controls, scripts or bridge. */
final class TrekPrinter extends WebViewClient {
    // Keep only the empty template as the UI's one-job lock while the print sheet is open.
    private static final String READ_DOCUMENT = "(() => { const content = document.getElementById('trek-print-document').content;"
            + " const html = content.textContent; content.textContent = ''; return html; })()";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::cancel;
    private WebView document;
    private PluginCall pending;

    void print(Activity activity, WebView page, PluginCall call) {
        if (pending != null || activity == null || activity.isFinishing() || activity.isDestroyed() || page == null) {
            call.reject("Cannot start printing");
            return;
        }
        pending = call;
        handler.postDelayed(timeout, 60_000);
        try {
            page.evaluateJavascript(READ_DOCUMENT, value -> {
                if (pending == call) load(activity, value);
            });
        } catch (RuntimeException error) {
            cancel();
        }
    }

    private void load(Activity activity, String value) {
        try {
            Object html = value == null ? null : new JSONTokener(value).nextValue();
            if (!(html instanceof String) || ((String) html).isEmpty() || activity.isFinishing() || activity.isDestroyed()) {
                cancel();
                return;
            }
            document = new WebView(activity);
            document.getSettings().setAllowFileAccess(false);
            document.getSettings().setAllowContentAccess(false);
            document.setWebViewClient(this);
            document.loadDataWithBaseURL(TrekServerStore.getUrl(activity), (String) html, "text/html", "UTF-8", null);
        } catch (JSONException | RuntimeException error) {
            cancel();
        }
    }

    @Override
    public void onReceivedClientCertRequest(WebView view, ClientCertRequest request) {
        TrekWebViewClient.answerClientCertRequest(view, request);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return true;
    }

    @Override
    public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (view == document && request.isForMainFrame()) cancel();
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        if (view != document || pending == null) return;
        PrintManager manager = view.getContext().getSystemService(PrintManager.class);
        try {
            if (manager == null || manager.print("TREK", view.createPrintDocumentAdapter("TREK"),
                    new PrintAttributes.Builder().build()) == null) {
                cancel();
                return;
            }
            // The print adapter owns the WebView now. Destroying it here would blank the pages.
            handler.removeCallbacks(timeout);
            document = null;
            pending.resolve();
            pending = null;
        } catch (RuntimeException error) {
            cancel();
        }
    }

    void cancel() {
        handler.removeCallbacks(timeout);
        if (document != null) {
            document.destroy();
            document = null;
        }
        if (pending != null) {
            pending.reject("Printing failed");
            pending = null;
        }
    }
}
