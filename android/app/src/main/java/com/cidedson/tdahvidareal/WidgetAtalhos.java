package com.cidedson.tdahvidareal;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Widget "Atalhos" da tela inicial. O conteúdo vem do resumo que o app guarda (Widgets). */
public class WidgetAtalhos extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, Widgets.montar(context, WidgetAtalhos.class));
    }
}
