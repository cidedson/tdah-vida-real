package com.cidedson.tdahvidareal;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Widget "Agua" da tela inicial. O conteúdo vem do resumo que o app guarda (Widgets). */
public class WidgetAgua extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, Widgets.montar(context, WidgetAgua.class));
    }
}
