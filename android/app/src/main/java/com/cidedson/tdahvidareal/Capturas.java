package com.cidedson.tdahvidareal;

import android.app.ActivityOptions;
import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * "Só o que importa": notificações dos outros apps, guardadas só no aparelho.
 *
 * - Ficam em getNoBackupFilesDir(), fora do backup automático do Android e fora do backup do app.
 * - Uma entrada por notificação (chave do Android). Quando o app de origem atualiza a mesma
 *   notificação (nova mensagem na mesma conversa do WhatsApp), a entrada é atualizada no lugar.
 * - No máximo 72 h e 400 entradas. Nada sai do celular. Quem classifica e expira é o app (JS).
 * - Ignora o próprio app, notificações em andamento (música, download), resumos de grupo e chamadas tocando.
 */
final class Capturas {
    private static final String ARQUIVO = "capturas.json";
    private static final long VALIDADE = 72L * 3600 * 1000;
    private static final int MAX = 400;

    /** Gravação fora da thread principal (a mesma da tela do app). */
    static final ExecutorService fila = Executors.newSingleThreadExecutor();

    /** Para abrir a conversa certa ao tocar no item. Só vale enquanto o app estiver na memória. */
    private static final Map<String, PendingIntent> abrir = new LinkedHashMap<String, PendingIntent>(64, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, PendingIntent> e) {
            return size() > 120;
        }
    };

    private Capturas() {}

    private static File arquivo(Context ctx) {
        return new File(ctx.getNoBackupFilesDir(), ARQUIVO);
    }

    private static JSONArray ler(Context ctx) {
        File f = arquivo(ctx);
        if (!f.exists()) return new JSONArray();
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] b = new byte[(int) f.length()];
            int lido = 0;
            while (lido < b.length) {
                int n = in.read(b, lido, b.length - lido);
                if (n < 0) break;
                lido += n;
            }
            return new JSONArray(new String(b, 0, lido, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void gravar(Context ctx, JSONArray a) {
        File f = arquivo(ctx);
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(a.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return;
        }
        if (!tmp.renameTo(f)) {
            f.delete();
            tmp.renameTo(f);
        }
    }

    /** Guarda (ou atualiza) uma notificação. Devolve true se algo mudou. */
    static synchronized boolean guardar(Context ctx, StatusBarNotification sbn) {
        try {
            JSONObject x = extrair(ctx, sbn);
            if (x == null) return false;
            long agora = System.currentTimeMillis();
            String k = x.getString("k");
            long primeiro = x.getLong("quando");
            JSONArray velho = ler(ctx);
            JSONArray novo = new JSONArray();
            for (int i = 0; i < velho.length(); i++) {
                JSONObject y = velho.optJSONObject(i);
                if (y == null || y.optLong("quando") < agora - VALIDADE) continue;
                if (k.equals(y.optString("k"))) {
                    // Mesma notificação postada de novo sem mudar nada: não mexe.
                    if (y.optString("x").equals(x.optString("x")) && y.optString("t").equals(x.optString("t"))) return false;
                    primeiro = Math.min(primeiro, y.optLong("primeiro", y.optLong("quando")));
                    continue;
                }
                novo.put(y);
            }
            x.put("primeiro", primeiro);
            x.put("id", k + "@" + primeiro);
            novo.put(x);
            JSONArray fim = novo;
            if (novo.length() > MAX) {
                fim = new JSONArray();
                for (int i = novo.length() - MAX; i < novo.length(); i++) fim.put(novo.get(i));
            }
            gravar(ctx, fim);
            PendingIntent pi = sbn.getNotification().contentIntent;
            if (pi != null) abrir.put(k, pi);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** As capturas das últimas 72 h com "quando" a partir de "desde" (ms). */
    static synchronized JSONArray listar(Context ctx, long desde) {
        long limite = Math.max(desde, System.currentTimeMillis() - VALIDADE);
        JSONArray todas = ler(ctx);
        JSONArray r = new JSONArray();
        for (int i = 0; i < todas.length(); i++) {
            JSONObject y = todas.optJSONObject(i);
            if (y != null && y.optLong("quando") >= limite) r.put(y);
        }
        return r;
    }

    static synchronized void apagar(Context ctx) {
        File f = arquivo(ctx);
        if (f.exists()) f.delete();
        abrir.clear();
    }

    /** Abre a conversa ou o e-mail de origem pelo próprio toque da notificação, se ainda valer. */
    static boolean abrirConversa(Context ctx, String k) {
        PendingIntent pi;
        synchronized (Capturas.class) {
            pi = abrir.get(k);
        }
        if (pi == null) return false;
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                ActivityOptions o = ActivityOptions.makeBasic();
                o.setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
                pi.send(ctx, 0, null, null, null, null, o.toBundle());
            } else {
                pi.send();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String txt(CharSequence c) {
        return c == null ? "" : c.toString().trim();
    }

    private static String corta(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static JSONObject extrair(Context ctx, StatusBarNotification sbn) throws Exception {
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.equals(ctx.getPackageName())) return null;
        Notification n = sbn.getNotification();
        if (n == null) return null;
        if (sbn.isOngoing()) return null;
        if ((n.flags & Notification.FLAG_FOREGROUND_SERVICE) != 0) return null;
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return null;
        String cat = n.category == null ? "" : n.category;
        // progresso, música, serviço, chamada tocando, navegação: não é aviso pontual
        if (cat.equals("progress") || cat.equals("transport") || cat.equals("service") || cat.equals("call") || cat.equals("navigation") || cat.equals("sys")) return null;

        Bundle ex = n.extras != null ? n.extras : new Bundle();
        String titulo = txt(ex.getCharSequence(Notification.EXTRA_TITLE));
        String texto = txt(ex.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (texto.isEmpty()) texto = txt(ex.getCharSequence(Notification.EXTRA_TEXT));
        boolean grupo = ex.getBoolean("android.isGroupConversation", false);
        boolean conversa = false;
        int qtd = 1;
        Parcelable[] msgs = ex.getParcelableArray("android.messages");
        if (msgs != null && msgs.length > 0) {
            conversa = true;
            qtd = msgs.length;
            Object ult = msgs[msgs.length - 1];
            if (ult instanceof Bundle) {
                Bundle b = (Bundle) ult;
                String t = txt(b.getCharSequence("text"));
                String quem = txt(b.getCharSequence("sender"));
                if (!t.isEmpty()) texto = grupo && !quem.isEmpty() ? quem + ": " + t : t;
            }
            String conv = txt(ex.getCharSequence("android.conversationTitle"));
            if (!conv.isEmpty()) titulo = conv;
        }
        if (titulo.isEmpty() && texto.isEmpty()) return null;

        String app = pkg;
        try {
            PackageManager pm = ctx.getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            app = String.valueOf(pm.getApplicationLabel(ai));
        } catch (Exception ignored) {
            // app sem nome visível: fica o pacote
        }

        JSONObject x = new JSONObject();
        x.put("k", sbn.getKey());
        x.put("pkg", pkg);
        x.put("app", app);
        x.put("t", corta(titulo, 120));
        x.put("x", corta(texto, 500));
        x.put("quando", sbn.getPostTime());
        x.put("conv", conversa);
        x.put("grupo", grupo);
        x.put("n", qtd);
        x.put("cat", cat);
        return x;
    }
}
