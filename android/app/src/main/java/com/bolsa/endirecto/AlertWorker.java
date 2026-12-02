package com.bolsa.endirecto;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/** Comprueba las alertas de precio cada ~15 min (mínimo de Android) aunque la app esté cerrada. */
public class AlertWorker extends Worker {
    static final String PREFS = "mr_alerts", K_ALERTS = "alerts", K_ENABLED = "enabled", K_FIRED = "fired", K_PLANS = "plans", K_PLANS_DONE = "plans_done";
    static final String WORK = "mr-alerts", CHANNEL = "mr_alerts";
    // Yahoo rechaza (429) los User-Agent de Android: nos identificamos como navegador de escritorio
    static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

    public AlertWorker(@NonNull Context ctx, @NonNull WorkerParameters params) { super(ctx, params); }

    static void schedule(Context c, boolean on) {
        WorkManager wm = WorkManager.getInstance(c);
        if (!on) { wm.cancelUniqueWork(WORK); return; }
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(AlertWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build();
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, req);
    }

    static boolean canNotify(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    static void notify(Context c, int id, String title, String text) {
        if (!canNotify(c)) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Alertas de precio", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Avisos cuando un valor cruza el precio que has indicado");
            ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).createNotificationChannel(ch);
        }
        Intent launch = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        PendingIntent pi = launch == null ? null : PendingIntent.getActivity(c, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_mr).setContentTitle(title).setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setContentIntent(pi);
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException ignored) { }
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!sp.getBoolean(K_ENABLED, false)) return Result.success();
        checkPlans(c, sp);
        try {
            JSONArray alerts = new JSONArray(sp.getString(K_ALERTS, "[]"));
            List<String> syms = new ArrayList<>();
            for (int i = 0; i < alerts.length(); i++) {
                String s = alerts.getJSONObject(i).optString("s");
                if (!s.isEmpty() && !syms.contains(s)) syms.add(s);
            }
            if (syms.isEmpty()) return Result.success();
            Map<String, Double> prev = new HashMap<>();
            Map<String, Double> prices = fetch(syms, prev);
            if (prices.isEmpty()) return Result.success(); // sin datos: se reintenta en el próximo ciclo

            // Se relee justo antes de escribir por si la app sincronizó alertas durante la consulta
            JSONArray current = new JSONArray(sp.getString(K_ALERTS, "[]"));
            JSONArray keep = new JSONArray(), fired = new JSONArray(sp.getString(K_FIRED, "[]"));
            Locale es = new Locale("es", "ES");
            for (int i = 0; i < current.length(); i++) {
                JSONObject a = current.getJSONObject(i);
                Double p = prices.get(a.optString("s"));
                boolean up = ">".equals(a.optString("op")), day = "day".equals(a.optString("kind"));
                String name = a.optString("name", a.optString("s")), title;
                boolean hit;
                if (day) { // % de variación del día respecto al cierre anterior
                    Double pc = prev.get(a.optString("s")); double pct = a.optDouble("pct", Double.NaN);
                    double now = p != null && pc != null && pc > 0 ? (p - pc) / pc * 100 : Double.NaN;
                    hit = !Double.isNaN(now) && !Double.isNaN(pct) && (up ? now >= pct : now <= -pct);
                    title = "🔔 " + name + (up ? " sube un " : " baja un ") + String.format(es, "%.2f", Math.abs(now)) + " % hoy";
                } else {
                    double target = a.optDouble("price", Double.NaN);
                    hit = p != null && !Double.isNaN(target) && (up ? p >= target : p <= target);
                    title = "🔔 " + name + (up ? " ha superado " : " ha caído por debajo de ") + String.format(es, "%.2f", target);
                }
                if (!hit) { keep.put(a); continue; }
                notify(c, Math.abs(a.optString("id").hashCode()), title, "Ahora " + String.format(es, "%.2f", p) + " · toca para abrir Mr. Market");
                JSONObject f = new JSONObject();
                f.put("id", a.optString("id")); f.put("price", p); f.put("t", System.currentTimeMillis());
                fired.put(f);
            }
            sp.edit().putString(K_ALERTS, keep.toString()).putString(K_FIRED, fired.toString()).apply();
        } catch (Exception e) {
            return Result.success();
        }
        return Result.success();
    }

    /** Último precio de cada símbolo con la consulta por lotes (spark), de 20 en 20. */
    private Map<String, Double> fetch(List<String> syms, Map<String, Double> prev) {
        Map<String, Double> out = new HashMap<>();
        for (int i = 0; i < syms.size(); i += 20) {
            List<String> chunk = syms.subList(i, Math.min(i + 20, syms.size()));
            StringBuilder q = new StringBuilder();
            try {
                for (String s : chunk) { if (q.length() > 0) q.append(','); q.append(URLEncoder.encode(s, "UTF-8")); }
            } catch (Exception e) { continue; }
            for (String host : new String[]{"query1", "query2"}) {
                try {
                    JSONObject j = new JSONObject(get("https://" + host + ".finance.yahoo.com/v8/finance/spark?symbols=" + q + "&range=1d&interval=5m"));
                    for (String s : chunk) {
                        JSONObject d = j.optJSONObject(s);
                        if (d == null) continue;
                        double pc = d.optDouble("previousClose", d.optDouble("chartPreviousClose", Double.NaN));
                        if (!Double.isNaN(pc)) prev.put(s, pc);
                        JSONArray close = d.optJSONArray("close");
                        if (close == null) continue;
                        for (int k = close.length() - 1; k >= 0; k--) {
                            if (!close.isNull(k)) { out.put(s, close.getDouble(k)); break; }
                        }
                    }
                    break;
                } catch (Exception ignored) { }
            }
        }
        return out;
    }

    /** Recordatorio el día de cada inversión periódica (una vez por fecha). La compra la anota la app al abrirse. */
    private void checkPlans(Context c, SharedPreferences sp) {
        try {
            JSONArray plans = new JSONArray(sp.getString(K_PLANS, "[]"));
            if (plans.length() == 0) return;
            JSONObject done = new JSONObject(sp.getString(K_PLANS_DONE, "{}"));
            String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
            boolean changed = false;
            for (int i = 0; i < plans.length(); i++) {
                JSONObject p = plans.getJSONObject(i);
                String id = p.optString("id"), next = p.optString("next");
                if (next.isEmpty() || today.compareTo(next) < 0 || next.equals(done.optString(id))) continue;
                notify(c, Math.abs(("plan" + id).hashCode()), p.optString("title"), p.optString("text"));
                done.put(id, next); changed = true;
            }
            if (changed) sp.edit().putString(K_PLANS_DONE, done.toString()).apply();
        } catch (Exception ignored) { }
    }

    private String get(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(15000);
        con.setRequestProperty("User-Agent", UA);
        con.setRequestProperty("Accept", "application/json");
        if (con.getResponseCode() != 200) throw new Exception("HTTP " + con.getResponseCode());
        try (BufferedReader r = new BufferedReader(new InputStreamReader(con.getInputStream()))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
            return sb.toString();
        } finally {
            con.disconnect();
        }
    }
}
