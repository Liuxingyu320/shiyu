package local.muse.draftlab;

import android.inputmethodservice.InputMethodService;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.ExtractedText;
import android.view.inputmethod.ExtractedTextRequest;
import android.view.inputmethod.InputConnection;

public final class DraftIme extends InputMethodService {
    static DraftIme current;
    @Override public void onCreate() { super.onCreate(); current = this; }
    @Override public void onDestroy() { if (current == this) current = null; super.onDestroy(); }
    @Override public boolean onEvaluateFullscreenMode() { return false; }

    String fill(String target, String value) {
        EditorInfo info = getCurrentInputEditorInfo();
        ChatActivity active = ChatActivity.live;
        InputConnection input = getCurrentInputConnection();
        if (active == null || !active.accepts(target)) return "stale";
        if (input == null || info == null || !getPackageName().equals(info.packageName)
                || !target.equals(info.privateImeOptions)) return "input-not-ready";
        ExtractedText existing = input.getExtractedText(new ExtractedTextRequest(), 0);
        if (existing == null || existing.text == null || existing.startOffset != 0) return "input-not-ready";
        input.beginBatchEdit();
        try {
            if (!input.setSelection(0, existing.text.length())) return "selection-failed";
            return input.commitText(value, 1) ? "accepted" : "commit-failed";
        } finally { input.endBatchEdit(); }
    }
}
