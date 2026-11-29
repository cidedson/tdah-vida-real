package com.cidedson.tdahvidareal;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Texto ou foto que chegou pelo "Compartilhar" de outro app (ex.: WhatsApp).
 * Fica guardado até o app pegar com AlertaPlugin.compartilhado(). A foto já vem reduzida (máx. 1280 px, JPEG).
 */
final class Compartilhado {
    private static JSObject pendente;

    private Compartilhado() {}

    static synchronized void guardar(Context ctx, Intent it) {
        if (it == null) return;
        // Texto selecionado em outro app (menu que aparece ao selecionar: Chrome, Gmail...).
        if (Intent.ACTION_PROCESS_TEXT.equals(it.getAction())) {
            CharSequence sel = it.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
            if (sel != null && sel.length() > 0) { JSObject r = new JSObject(); r.put("texto", sel.toString()); pendente = r; }
            it.setAction(Intent.ACTION_MAIN);
            return;
        }
        if (!Intent.ACTION_SEND.equals(it.getAction())) return;
        // Reaberto pela lista de recentes: o Android entrega o mesmo pedido de novo. Ignora.
        if ((it.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject r = new JSObject();
        String tipo = it.getType() == null ? "" : it.getType();
        CharSequence texto = it.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String assunto = it.getStringExtra(Intent.EXTRA_SUBJECT);
        if (texto != null) r.put("texto", texto.toString());
        if (assunto != null) r.put("assunto", assunto);
        if (tipo.startsWith("image/")) {
            Uri uri = Build.VERSION.SDK_INT >= 33 ? it.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class) : it.getParcelableExtra(Intent.EXTRA_STREAM);
            String b64 = uri == null ? null : reduzir(ctx, uri, 1280);
            if (b64 != null) { r.put("imagem", b64); r.put("mime", "image/jpeg"); }
        }
        if (r.length() > 0) pendente = r;
        it.setAction(Intent.ACTION_MAIN); // não processa de novo
    }

    static synchronized JSObject pegar() {
        JSObject r = pendente;
        pendente = null;
        return r == null ? new JSObject() : r;
    }

    private static String reduzir(Context ctx, Uri uri, int max) {
        try {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            try (InputStream in = ctx.getContentResolver().openInputStream(uri)) { BitmapFactory.decodeStream(in, null, o); }
            if (o.outWidth <= 0 || o.outHeight <= 0) return null;
            int amostra = 1;
            while (Math.max(o.outWidth, o.outHeight) / (amostra * 2) >= max) amostra *= 2;
            BitmapFactory.Options o2 = new BitmapFactory.Options();
            o2.inSampleSize = amostra;
            Bitmap b;
            try (InputStream in = ctx.getContentResolver().openInputStream(uri)) { b = BitmapFactory.decodeStream(in, null, o2); }
            if (b == null) return null;
            float k = Math.min(1f, (float) max / Math.max(b.getWidth(), b.getHeight()));
            if (k < 1f) {
                Bitmap menor = Bitmap.createScaledBitmap(b, Math.round(b.getWidth() * k), Math.round(b.getHeight() * k), true);
                if (menor != b) b.recycle();
                b = menor;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.JPEG, 80, out);
            b.recycle();
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }
}
