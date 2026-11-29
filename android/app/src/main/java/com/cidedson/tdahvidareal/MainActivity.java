package com.cidedson.tdahvidareal;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DocBackupPlugin.class);
        registerPlugin(AlertaPlugin.class);
        super.onCreate(savedInstanceState);
        if (savedInstanceState == null) {
            Compartilhado.guardar(this, getIntent());
            Widgets.guardarAcao(getIntent());
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        Compartilhado.guardar(this, intent); // antes do Capacitor, que só olha links
        Widgets.guardarAcao(intent);
        super.onNewIntent(intent);
    }
}
