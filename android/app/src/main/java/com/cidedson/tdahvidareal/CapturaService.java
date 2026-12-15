package com.cidedson.tdahvidareal;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * "Só o que importa": recebe as notificações dos outros apps (a pessoa autoriza em
 * Configurações > Acesso a notificações) e guarda em Capturas. Não cria notificação nenhuma.
 */
public class CapturaService extends NotificationListenerService {

    static volatile boolean conectado = false;

    static boolean permitido(Context ctx) {
        if (Build.VERSION.SDK_INT >= 27) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            return nm != null && nm.isNotificationListenerAccessGranted(new ComponentName(ctx, CapturaService.class));
        }
        String s = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(ctx.getPackageName() + "/");
    }

    /** O Android às vezes solta o serviço para economizar bateria; isto pede para ligar de novo. */
    static void religar(Context ctx) {
        try {
            requestRebind(new ComponentName(ctx, CapturaService.class));
        } catch (Exception ignored) {
            // sem permissão ou serviço já ligado
        }
    }

    @Override
    public void onListenerConnected() {
        conectado = true;
        final Context ctx = getApplicationContext();
        final StatusBarNotification[] ativas;
        try {
            ativas = getActiveNotifications();
        } catch (Exception e) {
            return;
        }
        if (ativas == null) return;
        Capturas.fila.execute(() -> {
            boolean algum = false;
            for (StatusBarNotification s : ativas) algum |= Capturas.guardar(ctx, s);
            if (algum) AlertaPlugin.novaCaptura();
        });
    }

    @Override
    public void onListenerDisconnected() {
        conectado = false;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        final Context ctx = getApplicationContext();
        Capturas.fila.execute(() -> {
            if (Capturas.guardar(ctx, sbn)) AlertaPlugin.novaCaptura();
        });
    }
}
