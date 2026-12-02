package com.bolsa.endirecto;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/** Puente web ↔ Android para las alertas en segundo plano. */
@CapacitorPlugin(name = "MrAlerts", permissions = { @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications") })
public class AlertsPlugin extends Plugin {

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(AlertWorker.PREFS, Context.MODE_PRIVATE);
    }

    private boolean granted() {
        return Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED;
    }

    /** La web envía las alertas activas y si el usuario quiere notificaciones. */
    @PluginMethod
    public void sync(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            JSArray incoming = call.getArray("alerts", new JSArray());
            SharedPreferences sp = prefs();
            // Las que el worker ya disparó y la web aún no ha recogido no se reactivan
            Set<String> fired = new HashSet<>();
            JSONArray f = new JSONArray(sp.getString(AlertWorker.K_FIRED, "[]"));
            for (int i = 0; i < f.length(); i++) fired.add(f.getJSONObject(i).optString("id"));
            JSONArray keep = new JSONArray();
            for (int i = 0; i < incoming.length(); i++) {
                JSONObject a = incoming.getJSONObject(i);
                if (!fired.contains(a.optString("id"))) keep.put(a);
            }
            JSArray plans = call.getArray("plans", new JSArray());
            sp.edit().putString(AlertWorker.K_ALERTS, keep.toString()).putString(AlertWorker.K_PLANS, plans.toString()).putBoolean(AlertWorker.K_ENABLED, enabled).apply();
            // La tarea solo corre si hay algo que vigilar: alertas activas o planes con aviso
            AlertWorker.schedule(getContext(), enabled && (keep.length() > 0 || plans.length() > 0));
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** Alertas disparadas en segundo plano desde la última vez que se abrió la app. */
    @PluginMethod
    public void popFired(PluginCall call) {
        try {
            SharedPreferences sp = prefs();
            JSArray out = new JSArray(sp.getString(AlertWorker.K_FIRED, "[]"));
            sp.edit().putString(AlertWorker.K_FIRED, "[]").apply();
            JSObject r = new JSObject();
            r.put("fired", out);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void requestNotifPermission(PluginCall call) {
        if (granted()) { status(call); return; }
        requestPermissionForAlias("notifications", call, "permResult");
    }

    @PermissionCallback
    private void permResult(PluginCall call) {
        status(call);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        status(call);
    }

    private void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted() && AlertWorker.canNotify(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void testNotification(PluginCall call) {
        AlertWorker.notify(getContext(), 9001, "🔔 Mr. Market", "Así te avisaremos cuando una alerta se cumpla.");
        status(call);
    }

    /** Abre los ajustes de optimización de batería (algunos móviles pausan las tareas en segundo plano). */
    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }
}
