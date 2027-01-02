package com.qibianci.app;

import android.os.Bundle;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SystemTtsPlugin.class);
        registerPlugin(LocalLlmPlugin.class);
        registerPlugin(ModelManagerPlugin.class);
        registerPlugin(WebDavPlugin.class);
        registerPlugin(AppIconPlugin.class);
        registerPlugin(ReminderPlugin.class);
        super.onCreate(savedInstanceState);

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    Log.w("QibianciMain", "WebView render process gone, recovering gracefully");
                    runOnUiThread(() -> {
                        if (!isFinishing() && !isDestroyed()) {
                            recreate();
                        }
                    });
                    return true;
                }
            });
        }
    }
}
