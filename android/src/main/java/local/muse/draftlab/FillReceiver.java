package local.muse.draftlab;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Base64;
import java.nio.charset.StandardCharsets;

public final class FillReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        String result = "invalid";
        if ("local.muse.draftlab.FILL".equals(intent.getAction())) {
            try {
                String target = intent.getStringExtra("target"), encoded = intent.getStringExtra("utf8");
                if (target != null && encoded != null && encoded.length() <= 4000) {
                    String text = new String(Base64.decode(encoded, Base64.URL_SAFE | Base64.NO_WRAP), StandardCharsets.UTF_8);
                    if (!text.isEmpty() && text.length() <= 500) {
                        result = DraftIme.current == null ? "input-not-ready" : DraftIme.current.fill(target, text);
                    }
                }
            } catch (IllegalArgumentException ignored) { result = "invalid"; }
        }
        setResultCode("accepted".equals(result) ? 1 : 0);
        setResultData(result);
    }
}
