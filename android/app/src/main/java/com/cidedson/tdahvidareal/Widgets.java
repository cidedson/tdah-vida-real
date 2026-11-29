package com.cidedson.tdahvidareal;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Date;
import java.util.Locale;

/**
 * Widgets da tela inicial. O app manda um resumo do dia (JSON) a cada mudança; aqui ele vira os 4 widgets.
 * Os botões abrem o app com uma ação ("tomei:...", "agua+", "anotar"...), que o app executa ao abrir.
 */
final class Widgets {
    static final String ACAO = "com.cidedson.tdahvidareal.WIDGET";
    static final String VIRADA = "com.cidedson.tdahvidareal.WIDGET_VIRADA";
    private static final String PREFS = "widgets";
    private static final Locale BR = new Locale("pt", "BR");
    private static String acaoPendente;

    private Widgets() {}

    static void salvar(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("estado", json).apply();
        atualizarTodos(ctx);
    }

    static void atualizarTodos(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        atualizar(ctx, m, WidgetHoje.class);
        atualizar(ctx, m, WidgetAtalhos.class);
        atualizar(ctx, m, WidgetRemedio.class);
        atualizar(ctx, m, WidgetAgua.class);
        agendarVirada(ctx);
    }

    /** Redesenha os widgets logo depois da meia-noite, para não ficar mostrando o dia anterior. */
    private static void agendarVirada(Context ctx) {
        try {
            Calendar c = Calendar.getInstance();
            c.add(Calendar.DAY_OF_MONTH, 1);
            c.set(Calendar.HOUR_OF_DAY, 0);
            c.set(Calendar.MINUTE, 1);
            c.set(Calendar.SECOND, 0);
            Intent i = new Intent(ctx, WidgetHoje.class).setAction(VIRADA);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, 7410, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.set(AlarmManager.RTC, c.getTimeInMillis(), pi);
        } catch (Exception ignored) {
        }
    }

    private static void atualizar(Context ctx, AppWidgetManager m, Class<?> c) {
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, c));
        if (ids == null || ids.length == 0) return;
        m.updateAppWidget(ids, montar(ctx, c));
    }

    static RemoteViews montar(Context ctx, Class<?> c) {
        if (c == WidgetAtalhos.class) return atalhos(ctx);
        if (c == WidgetRemedio.class) return remedio(ctx);
        if (c == WidgetAgua.class) return agua(ctx);
        return hoje(ctx);
    }

    static synchronized void guardarAcao(Intent it) {
        if (it == null || !ACAO.equals(it.getAction())) return;
        acaoPendente = it.getStringExtra("acao");
        it.setAction(Intent.ACTION_MAIN); // não repete se a tela for recriada
    }

    static synchronized String pegarAcao() {
        String a = acaoPendente;
        acaoPendente = null;
        return a;
    }

    private static PendingIntent abrir(Context ctx, String acao) {
        Intent i = new Intent(ctx, MainActivity.class).setAction(ACAO).putExtra("acao", acao)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, acao.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ---------- estado ----------
    private static JSONObject estado(Context ctx) {
        try { return new JSONObject(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("estado", "{}")); }
        catch (Exception e) { return new JSONObject(); }
    }

    private static String hojeKey() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()); }

    private static int agoraMin() {
        Calendar c = Calendar.getInstance();
        return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
    }

    private static int min(String hhmm) {
        try {
            String[] p = hhmm.split(":");
            return Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]);
        } catch (Exception e) {
            return -1;
        }
    }

    // O resumo é de outro dia (o app não abriu hoje): nada marcado ainda.
    private static boolean mesmoDia(JSONObject e) { return hojeKey().equals(e.optString("dia")); }

    /** O próximo remédio ou água não marcado. Água atrasada há mais de 1 hora fica de fora. */
    private static JSONObject proximaDose(JSONObject e, boolean soRemedio) {
        JSONArray d = e.optJSONArray("doses");
        if (d == null) return null;
        boolean dia = mesmoDia(e);
        int agora = agoraMin();
        for (int i = 0; i < d.length(); i++) {
            JSONObject x = d.optJSONObject(i);
            if (x == null || (!dia && x.optBoolean("u"))) continue;
            boolean agua = x.optBoolean("a");
            // Widget de remédio: só itens do tipo Remédio (água e "Outro" ficam no widget Hoje).
            boolean remedio = x.has("r") ? x.optBoolean("r") : !agua;
            if ((dia && x.optBoolean("t")) || (soRemedio && !remedio)) continue;
            if (agua && min(x.optString("h")) < agora - 60) continue;
            return x;
        }
        return null;
    }

    /** Tudo que ainda falta hoje, em ordem de horário: remédios (até os atrasados), água (até 1 h de atraso) e compromissos. */
    private static List<JSONObject> fila(JSONObject e) {
        List<JSONObject> out = new ArrayList<>();
        boolean dia = mesmoDia(e);
        int agora = agoraMin();
        JSONArray d = e.optJSONArray("doses");
        if (d != null) for (int i = 0; i < d.length(); i++) {
            JSONObject x = d.optJSONObject(i);
            if (x == null || (dia && x.optBoolean("t")) || (!dia && x.optBoolean("u"))) continue;
            if (x.optBoolean("a") && min(x.optString("h")) < agora - 60) continue;
            out.add(x);
        }
        JSONArray it = dia ? e.optJSONArray("itens") : null;
        if (it != null) for (int i = 0; i < it.length(); i++) {
            JSONObject x = it.optJSONObject(i);
            if (x != null && min(x.optString("h")) >= agora) out.add(x);
        }
        Collections.sort(out, (a, b) -> Integer.compare(min(a.optString("h")), min(b.optString("h"))));
        return out;
    }

    /** "Atrasado · 08:00", "Agora · 15:20" (até 1 hora) ou "Hoje às 21:00". */
    private static String quando(String hhmm, boolean podeAtrasar) {
        int m = min(hhmm), agora = agoraMin();
        if (podeAtrasar && m < agora) return "Atrasado · " + hhmm;
        if (m - agora <= 60) return "Agora · " + hhmm;
        return "Hoje às " + hhmm;
    }

    private static String litros(int ml) { return String.format(BR, "%.1f L", ml / 1000.0); }

    // ---------- Hoje (4x2) ----------
    static RemoteViews hoje(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_hoje);
        JSONObject e = estado(ctx);
        boolean dia = mesmoDia(e);
        String d = new SimpleDateFormat("EEEE, d 'de' MMMM", BR).format(new Date());
        v.setTextViewText(R.id.w_dia, d.substring(0, 1).toUpperCase(BR) + d.substring(1));
        List<JSONObject> f = fila(e);
        JSONObject x = f.isEmpty() ? null : f.get(0);
        if (x == null) {
            v.setTextViewText(R.id.w_rotulo, "AGORA");
            v.setTextViewText(R.id.w_prox, e.length() == 0 ? "Abra o app uma vez para começar" : "Nada pendente hoje");
            v.setViewVisibility(R.id.w_depois, View.GONE);
        } else {
            boolean atrasado = x.has("k") && min(x.optString("h")) < agoraMin();
            v.setTextViewText(R.id.w_rotulo, (atrasado ? "ATRASADO · " : "PRÓXIMO · ") + x.optString("h"));
            v.setTextViewText(R.id.w_prox, x.optString("n"));
            // Depois: os próximos 3, sem repetir o mesmo nome (a água aparece uma vez só).
            StringBuilder dp = new StringBuilder();
            List<String> vistos = new ArrayList<>();
            vistos.add(x.optString("n"));
            int n = 0;
            for (int i = 1; i < f.size() && n < 3; i++) {
                JSONObject y = f.get(i);
                if (vistos.contains(y.optString("n"))) continue;
                vistos.add(y.optString("n"));
                dp.append(n == 0 ? "Depois: " : "\n").append(y.optString("h")).append("  ").append(y.optString("n"));
                n++;
            }
            v.setTextViewText(R.id.w_depois, dp.toString());
            v.setViewVisibility(R.id.w_depois, n > 0 ? View.VISIBLE : View.GONE);
        }
        StringBuilder l = new StringBuilder();
        int total = e.optInt("total", 0);
        if (total > 0) l.append(dia ? e.optInt("feitos", 0) : 0).append(" de ").append(total).append(" feitos");
        JSONObject a = e.optJSONObject("agua");
        if (a != null && a.optInt("meta") > 0) {
            if (l.length() > 0) l.append(" · ");
            l.append("Água ").append(litros(dia ? a.optInt("ml") : 0).replace(" L", "")).append("/").append(litros(a.optInt("meta")));
        }
        JSONObject hb = e.optJSONObject("hab");
        if (hb != null && hb.optInt("t") > 0) {
            if (l.length() > 0) l.append(" · ");
            l.append("Hábitos ").append(dia ? hb.optInt("f") : 0).append("/").append(hb.optInt("t"));
        }
        v.setTextViewText(R.id.w_linha, l.toString());
        v.setOnClickPendingIntent(R.id.w_raiz, abrir(ctx, "abrir:hoje"));
        return v;
    }

    // ---------- Atalhos (4x1) ----------
    static RemoteViews atalhos(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_atalhos);
        v.setOnClickPendingIntent(R.id.w_anotar, abrir(ctx, "anotar"));
        v.setOnClickPendingIntent(R.id.w_falar, abrir(ctx, "falar"));
        v.setOnClickPendingIntent(R.id.w_colar, abrir(ctx, "colar"));
        v.setOnClickPendingIntent(R.id.w_foco, abrir(ctx, "foco"));
        return v;
    }

    // ---------- Próximo remédio ----------
    static RemoteViews remedio(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_remedio);
        JSONObject e = estado(ctx), x = proximaDose(e, true);
        if (x == null) {
            v.setTextViewText(R.id.w_nome, e.length() == 0 ? "Abra o app" : "Tudo feito");
            v.setTextViewText(R.id.w_hora, e.length() == 0 ? "para começar" : "por hoje");
            v.setViewVisibility(R.id.w_tomei, View.GONE);
        } else {
            v.setTextViewText(R.id.w_nome, x.optString("n"));
            v.setTextViewText(R.id.w_hora, quando(x.optString("h"), true));
            v.setViewVisibility(R.id.w_tomei, View.VISIBLE);
            v.setOnClickPendingIntent(R.id.w_tomei, abrir(ctx, "tomei:" + x.optString("k")));
        }
        v.setOnClickPendingIntent(R.id.w_raiz, abrir(ctx, "abrir:remedios"));
        return v;
    }

    // ---------- Água (2x2) ----------
    static RemoteViews agua(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_agua);
        JSONObject e = estado(ctx), a = e.optJSONObject("agua");
        if (a == null || a.optInt("meta") <= 0) {
            v.setTextViewText(R.id.w_qtd, "Sem meta");
            v.setTextViewText(R.id.w_meta, "Ponha seu peso no app");
            v.setProgressBar(R.id.w_barra, 100, 0, false);
            v.setViewVisibility(R.id.w_copo, View.GONE);
        } else {
            int meta = a.optInt("meta"), ml = mesmoDia(e) ? a.optInt("ml") : 0, copo = a.optInt("copo", 250);
            v.setTextViewText(R.id.w_qtd, litros(ml));
            v.setTextViewText(R.id.w_meta, ml >= meta ? "Meta batida!" : "de " + litros(meta));
            v.setProgressBar(R.id.w_barra, meta, Math.min(ml, meta), false);
            v.setViewVisibility(R.id.w_copo, View.VISIBLE);
            v.setTextViewText(R.id.w_copo, "+ " + copo + " mL");
            v.setOnClickPendingIntent(R.id.w_copo, abrir(ctx, "agua+"));
        }
        v.setOnClickPendingIntent(R.id.w_raiz, abrir(ctx, "abrir:remedios"));
        return v;
    }
}
