package ir.baridsoft.urgentcases;

import android.net.http.SslError;
import android.os.Handler;
import android.os.Looper;
import android.webkit.HttpAuthHandler;
import android.webkit.SslErrorHandler;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONTokener;

import java.util.HashMap;
import java.util.Map;

/**
 * درخواست GET به CRM با موتور مرورگر خود اندروید (WebView / Chromium).
 * همین موتور ورود ویندوزی NTLM و Basic را خودش انجام می‌دهد، مثل Chrome.
 */
@CapacitorPlugin(name = "CrmHttp")
public class CrmHttpPlugin extends Plugin {

    @PluginMethod
    public void get(final PluginCall call) {
        final String url = call.getString("url");
        final String user = call.getString("user", "");
        final String pass = call.getString("pass", "");
        final boolean allowBadSsl = Boolean.TRUE.equals(call.getBoolean("allowBadSsl", false));
        if (url == null || url.isEmpty()) {
            call.reject("url missing");
            return;
        }
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                new Req(call, url, user, pass, allowBadSsl).start();
            }
        });
    }

    private class Req extends WebViewClient {
        final PluginCall call;
        final String url, user, pass;
        final boolean allowBadSsl;
        final WebView wv;
        final Handler h = new Handler(Looper.getMainLooper());
        final Runnable timeout = new Runnable() {
            @Override
            public void run() {
                fail("timeout", 0);
            }
        };
        boolean done = false;
        int status = 200;
        int authTries = 0;

        Req(PluginCall call, String url, String user, String pass, boolean allowBadSsl) {
            this.allowBadSsl = allowBadSsl;
            this.call = call;
            this.url = url;
            this.user = user;
            this.pass = pass;
            this.wv = new WebView(getContext());
        }

        void start() {
            WebSettings s = wv.getSettings();
            s.setJavaScriptEnabled(true);
            s.setCacheMode(WebSettings.LOAD_NO_CACHE);
            wv.setWebViewClient(this);
            Map<String, String> hd = new HashMap<>();
            hd.put("Accept", "application/json");
            hd.put("OData-MaxVersion", "4.0");
            hd.put("OData-Version", "4.0");
            hd.put("Prefer", "odata.include-annotations=\"OData.Community.Display.V1.FormattedValue\"");
            h.postDelayed(timeout, 40000);
            wv.loadUrl(url, hd);
        }

        void cleanup() {
            try {
                wv.stopLoading();
                wv.destroy();
            } catch (Exception ignored) {
            }
        }

        void fail(String msg, int st) {
            if (done) return;
            done = true;
            h.removeCallbacks(timeout);
            cleanup();
            JSObject o = new JSObject();
            o.put("status", st);
            o.put("body", msg);
            call.resolve(o);
        }

        @Override
        public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {
            if (authTries++ < 1 && user != null && !user.isEmpty()) {
                handler.proceed(user, pass);
            } else {
                handler.cancel();
                fail("Unauthorized", 401);
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
            if (request.isForMainFrame()) status = errorResponse.getStatusCode();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fail(String.valueOf(error.getDescription()), 0);
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            try {
                String reqHost = android.net.Uri.parse(url).getHost();
                String errHost = android.net.Uri.parse(error.getUrl()).getHost();
                if (allowBadSsl && reqHost != null && reqHost.equalsIgnoreCase(errHost)) {
                    handler.proceed();
                    return;
                }
            } catch (Exception ignored) {
            }
            String[] types = {"NOTYET_VALID", "EXPIRED", "IDMISMATCH", "UNTRUSTED", "DATE_INVALID", "INVALID"};
            int t = error.getPrimaryError();
            handler.cancel();
            fail("SSL certificate error (" + (t >= 0 && t < types.length ? types[t] : String.valueOf(t)) + ")", 0);
        }

        @Override
        public void onPageFinished(WebView view, String finishedUrl) {
            if (done) return;
            view.evaluateJavascript("(document.body ? document.body.innerText : '')", new android.webkit.ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (done) return;
                    String body = "";
                    try {
                        if (value != null && !value.equals("null")) {
                            Object o = new JSONTokener(value).nextValue();
                            body = String.valueOf(o);
                        }
                    } catch (Exception e) {
                        body = value == null ? "" : value;
                    }
                    done = true;
                    h.removeCallbacks(timeout);
                    cleanup();
                    JSObject out = new JSObject();
                    out.put("status", status);
                    out.put("body", body);
                    call.resolve(out);
                }
            });
        }
    }
}
