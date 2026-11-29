package com.cidedson.tdahvidareal;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;

/** Widget "Hoje" da tela inicial. O conteúdo vem do resumo que o app guarda (Widgets). */
public class WidgetHoje extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, Widgets.montar(context, WidgetHoje.class));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && Widgets.VIRADA.equals(intent.getAction())) Widgets.atualizarTodos(context);
        else super.onReceive(context, intent);
    }
}
