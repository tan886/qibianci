package com.qibianci.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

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
    }
}
