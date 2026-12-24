package local.shiyu.inboxlab;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import org.json.JSONObject;
import org.json.JSONException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeoutException;

// Only our own in-memory example can be queried. There is no internet,
// notification listener, accessibility service, input method or data export.
public final class FixtureProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    @Override public Bundle call(String method, String arg, Bundle extras) {
        getContext().enforceCallingOrSelfPermission("android.permission.DUMP", "Test shell required");
        if (arg == null || arg.length() > 6000) throw new IllegalArgumentException("Invalid trial input");
        FutureTask<String> task = new FutureTask<>(() -> {
            InboxActivity a = InboxActivity.current;
            if (a == null) throw new IllegalStateException("Missing activity");
            if (!a.active) throw new IllegalStateException("Inactive activity");
            JSONObject data = new JSONObject(new String(Base64.decode(arg, Base64.URL_SAFE | Base64.NO_WRAP), StandardCharsets.UTF_8));
            return a.handle(method, data).toString();
        });
        if (Looper.myLooper() == Looper.getMainLooper()) task.run();
        else new Handler(Looper.getMainLooper()).post(task);
        try {
            String result = task.get(4, TimeUnit.SECONDS);
            Bundle out = new Bundle();
            out.putString("trial", Base64.encodeToString(result.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP | Base64.URL_SAFE));
            return out;
        } catch (TimeoutException e) {
            task.cancel(false);
            return failure("BUSY");
        } catch (ExecutionException e) {
            Throwable error=e.getCause();
            if ("Missing activity".equals(error.getMessage())) return failure("MISSING");
            if ("Inactive activity".equals(error.getMessage())) return failure("INACTIVE");
            if ("Stale run".equals(error.getMessage())) return failure("STALE");
            if (error instanceof SecurityException) return failure("PERMISSION");
            if (error instanceof JSONException) return failure("FORMAT");
            return failure("INVALID");
        } catch (InterruptedException e) {
            task.cancel(false);
            Thread.currentThread().interrupt();
            return failure("INTERRUPTED");
        }
    }
    private static Bundle failure(String code) {
        Bundle out=new Bundle();
        out.putString("failure",code);
        return out;
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u,String s,String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u,ContentValues v,String s,String[] a) { throw new UnsupportedOperationException(); }
}
