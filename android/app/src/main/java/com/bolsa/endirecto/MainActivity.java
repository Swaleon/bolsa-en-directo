package com.bolsa.endirecto;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AlertsPlugin.class); // los plugins propios se registran antes de super.onCreate
        super.onCreate(savedInstanceState);
        // Botón "Atrás": la web decide (cerrar hoja abierta, volver a Mercados...); si no lo gestiona, se minimiza.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge == null || bridge.getWebView() == null) { moveTaskToBack(true); return; }
                bridge.getWebView().evaluateJavascript(
                    "(window.App && App.onBack) ? String(App.onBack()) : 'false'",
                    value -> { if (!"\"true\"".equals(value)) moveTaskToBack(true); });
            }
        });
    }
}
