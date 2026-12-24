package local.muse.draftlab;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

public final class LabProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }
    @Override public Bundle call(String method, String arg, Bundle extras) {
        getContext().enforceCallingOrSelfPermission("android.permission.DUMP", "Requires the local test shell");
        FutureTask<String> task = new FutureTask<>(() -> {
            ChatActivity activity = ChatActivity.live;
            if (activity == null) throw new IllegalStateException("请先打开模拟会话");
            if (!"state".equals(method)) activity.perform(method, arg);
            return activity.snapshot().toString();
        });
        if (Looper.myLooper() == Looper.getMainLooper()) task.run();
        else new Handler(Looper.getMainLooper()).post(task);
        try {
            String json = task.get(3, TimeUnit.SECONDS);
            Bundle result = new Bundle();
            result.putString("value", Base64.encodeToString(json.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP | Base64.URL_SAFE));
            return result;
        } catch (Exception e) { throw new IllegalStateException("Fixture action failed", e); }
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
