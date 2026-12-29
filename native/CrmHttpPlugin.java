package ir.baridsoft.urgentcases;

import android.net.Uri;
import android.net.http.SslError;
import android.os.Handler;
import android.os.Looper;
import android.webkit.HttpAuthHandler;
import android.webkit.JavascriptInterface;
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

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * درخواست‌های CRM (GET / POST / PATCH) با موتور مرورگر خود اندروید.
 * یک WebView پنهان یک بار وارد CRM می‌شود (NTLM/Basic را خود Chromium انجام می‌دهد)
 * و بعد درخواست‌ها با fetch هم‌مبدأ داخل همان صفحه اجرا می‌شوند.
 */
@CapacitorPlugin(name = "CrmHttp")
public class CrmHttpPlugin extends Plugin {

    private static class Job {
        final PluginCall call;
        final Runnable run;
        Job(PluginCall call, Runnable run) { this.call = call; this.run = run; }
    }

    private WebView wv;
    private String credKey = "";
    private boolean ready = false, loading = false, allowBadSsl = false;
    private String user = "", pass = "", host = "";
    private int authTries = 0, warmStatus = 200, seq = 0;
    private final Map<String, PluginCall> pending = new HashMap<>();
    private final List<Job> waiting = new ArrayList<>();
    private final Handler h = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void request(final PluginCall call) {
        final String warmUrl = call.getString("warmUrl");
        final String url = call.getString("url");
        if (warmUrl == null || url == null) {
            call.reject("url missing");
            return;
        }
        final String method = call.getString("method", "GET");
        final String body = call.getString("body");
        JSObject hd = call.getObject("headers");
        final String headersJson = hd == null ? "{}" : hd.toString();
        final String u = call.getString("user", "");
        final String p = call.getString("pass", "");
        final boolean bad = Boolean.TRUE.equals(call.getBoolean("allowBadSsl", false));
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                ensureWebView();
                String key = warmUrl + "|" + u + "|" + p + "|" + bad;
                if (!key.equals(credKey)) {
                    credKey = key;
                    user = u;
                    pass = p;
                    allowBadSsl = bad;
                    ready = false;
                    loading = false;
                }
                Runnable r = new Runnable() {
                    @Override
                    public void run() {
                        exec(call, method, url, body, headersJson);
                    }
                };
                if (ready) {
                    r.run();
                    return;
                }
                waiting.add(new Job(call, r));
                if (!loading) {
                    loading = true;
                    authTries = 0;
                    warmStatus = 200;
                    host = Uri.parse(warmUrl).getHost();
                    wv.loadUrl(warmUrl);
                }
            }
        });
    }

    private void ensureWebView() {
        if (wv != null) return;
        wv = new WebView(getContext());
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        wv.addJavascriptInterface(new Bridge(), "NativeBridge");
        wv.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String hst, String realm) {
                if (authTries++ < 1 && user != null && !user.isEmpty()) {
                    handler.proceed(user, pass);
                } else {
                    handler.cancel();
                    failWarm(401, "Unauthorized");
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request.isForMainFrame()) warmStatus = errorResponse.getStatusCode();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) failWarm(0, String.valueOf(error.getDescription()));
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                try {
                    String errHost = Uri.parse(error.getUrl()).getHost();
                    if (allowBadSsl && host != null && host.equalsIgnoreCase(errHost)) {
                        handler.proceed();
                        return;
                    }
                } catch (Exception ignored) {
                }
                String[] types = {"NOTYET_VALID", "EXPIRED", "IDMISMATCH", "UNTRUSTED", "DATE_INVALID", "INVALID"};
                int t = error.getPrimaryError();
                handler.cancel();
                failWarm(0, "SSL certificate error (" + (t >= 0 && t < types.length ? types[t] : String.valueOf(t)) + ")");
            }

            @Override
            public void onPageFinished(WebView view, String finishedUrl) {
                if (!loading) return;
                loading = false;
                if (warmStatus == 401) {
                    failWarm(401, "Unauthorized");
                    return;
                }
                ready = true;
                List<Job> jobs = new ArrayList<>(waiting);
                waiting.clear();
                for (Job j : jobs) j.run.run();
            }
        });
    }

    private void failWarm(int status, String msg) {
        loading = false;
        ready = false;
        credKey = "";
        List<Job> jobs = new ArrayList<>(waiting);
        waiting.clear();
        for (Job j : jobs) {
            JSObject o = new JSObject();
            o.put("status", status);
            o.put("body", msg);
            o.put("entity", "");
            j.call.resolve(o);
        }
    }

    private void exec(PluginCall call, String method, String url, String body, String headersJson) {
        final String id = "r" + (seq++);
        synchronized (pending) {
            pending.put(id, call);
        }
        String q = JSONObject.quote(id);
        String js = "(function(){var o={method:" + JSONObject.quote(method) + ",headers:" + headersJson + ",credentials:'include'};"
                + (body != null ? "o.body=" + JSONObject.quote(body) + ";" : "")
                + "fetch(" + JSONObject.quote(url) + ",o).then(function(r){var e=r.headers.get('OData-EntityId')||'';"
                + "return r.text().then(function(t){NativeBridge.done(" + q + ",r.status,t,e);});})"
                + ".catch(function(e){NativeBridge.done(" + q + ",0,String(e),'');});})();";
        wv.evaluateJavascript(js, null);
        h.postDelayed(new Runnable() {
            @Override
            public void run() {
                finish(id, 0, "timeout", "");
            }
        }, 60000);
    }

    private void finish(String id, int status, String text, String entity) {
        PluginCall c;
        synchronized (pending) {
            c = pending.remove(id);
        }
        if (c == null) return;
        JSObject o = new JSObject();
        o.put("status", status);
        o.put("body", text);
        o.put("entity", entity);
        c.resolve(o);
    }

    public class Bridge {
        @JavascriptInterface
        public void done(String id, int status, String text, String entity) {
            finish(id, status, text, entity);
        }
    }
}
