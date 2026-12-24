package local.muse.draftlab;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputConnectionWrapper;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.InputStream;
import java.util.Scanner;
import java.util.UUID;

public class ChatActivity extends Activity {
    static ChatActivity live;
    boolean resumed;
    private static final int PAPER = 0xfffaf9f6, INK = 0xff22312f, GREEN = 0xff19695b;
    private JSONArray contacts, turns;
    private SharedPreferences saved;
    private String active, run;
    private int step;
    private EditText editor;
    private Button send;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try (InputStream input = getAssets().open("scenario.json");
             Scanner scan = new Scanner(input, "UTF-8").useDelimiter("\\A")) {
            JSONObject scenario = new JSONObject(scan.next());
            contacts = scenario.getJSONArray("contacts");
            turns = scenario.getJSONArray("turns");
        } catch (Exception e) { throw new IllegalStateException(e); }
        saved = getSharedPreferences("fixture", MODE_PRIVATE);
        step = saved.getInt("step", 1);
        active = saved.getString("active", turn(0).optString("contact"));
        run = saved.getString("run", UUID.randomUUID().toString());
        savePosition();
        live = this;
        getWindow().setStatusBarColor(PAPER);
        getWindow().setNavigationBarColor(PAPER);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        render();
    }

    @Override public void onResume() { super.onResume(); live = this; resumed = true; }
    @Override public void onPause() { resumed = false; super.onPause(); }
    @Override public void onDestroy() { if (live == this) live = null; super.onDestroy(); }

    private JSONObject turn(int index) { return turns.optJSONObject(index); }
    private String name(String id) {
        for (int i = 0; i < contacts.length(); i++) {
            JSONObject c = contacts.optJSONObject(i);
            if (id.equals(c.optString("id"))) return c.optString("name");
        }
        throw new IllegalArgumentException("Unknown contact");
    }
    private int latest(String id) {
        for (int i = step - 1; i >= 0; i--) if (id.equals(turn(i).optString("contact"))) return i + 1;
        return 0;
    }
    String target() { return run + "." + active + "." + latest(active); }
    boolean accepts(String expected) {
        return resumed && hasWindowFocus() && editor != null && editor.hasFocus()
                && latest(active) > 0 && target().equals(expected);
    }
    private void savePosition() {
        saved.edit().putString("run", run).putString("active", active).putInt("step", step).apply();
    }
    void perform(String method, String arg) {
        if (!resumed) throw new IllegalStateException("模拟会话不在前台");
        switch (method) {
            case "next":
                if (!target().equals(arg)) throw new IllegalStateException("会话已变化");
                if (step >= turns.length()) return;
                active = turn(step++).optString("contact");
                break;
            case "open":
                name(arg);
                if (active.equals(arg)) return;
                active = arg; break;
            case "reset":
                run = UUID.randomUUID().toString();
                step = 1; active = turn(0).optString("contact");
                SharedPreferences.Editor changes = saved.edit();
                for (int i = 0; i < contacts.length(); i++) changes.remove("draft." + contacts.optJSONObject(i).optString("id"));
                changes.apply();
                break;
            default: throw new IllegalArgumentException("Unknown operation");
        }
        savePosition(); render();
    }
    JSONObject snapshot() throws JSONException {
        JSONObject drafts = new JSONObject();
        for (int i = 0; i < contacts.length(); i++) {
            String id = contacts.optJSONObject(i).optString("id");
            drafts.put(id, active.equals(id) ? editor.getText().toString() : saved.getString("draft." + id, ""));
        }
        JSONArray history = new JSONArray();
        for (int i = 0; i < step; i++) {
            JSONObject msg = turn(i);
            history.put(new JSONObject().put("id", i+1).put("contact", msg.optString("contact"))
                    .put("direction", "incoming").put("text", msg.optString("message")));
        }
        return new JSONObject().put("run", run).put("step", step).put("total", turns.length())
                .put("active", active).put("name", name(active)).put("target", target()).put("latest", latest(active))
                .put("drafts", drafts).put("history", history).put("sendEnabled", send.isEnabled());
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private GradientDrawable shape(int fill, int radius) {
        GradientDrawable bg = new GradientDrawable(); bg.setColor(fill); bg.setCornerRadius(dp(radius)); return bg;
    }
    private TextView label(String t, int size, int color, boolean bold) {
        TextView v = new TextView(this); v.setText(t); v.setTextSize(size); v.setTextColor(color);
        if (bold) v.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return v;
    }
    private void pad(View v, int x, int y) { v.setPadding(dp(x), dp(y), dp(x), dp(y)); }
    private LinearLayout column() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }
    private LinearLayout.LayoutParams rowSize() { return new LinearLayout.LayoutParams(-1, -2); }
    private void render() {
        final String owner = active, ticket = target();
        LinearLayout page = column(); page.setBackgroundColor(PAPER); pad(page, 18, 14);
        TextView top = label("模拟会话", 13, GREEN, true); page.addView(top);
        TextView recipient = label(name(active), 29, INK, true); recipient.setId(R.id.recipient);
        LinearLayout.LayoutParams heading = rowSize(); heading.setMargins(0,dp(4),0,dp(12)); page.addView(recipient,heading);
        LinearLayout tabs = new LinearLayout(this); page.addView(tabs,rowSize());
        for (int i=0; i<contacts.length(); i++) {
            String id = contacts.optJSONObject(i).optString("id");
            TextView t = label(name(id), 15, id.equals(active) ? Color.WHITE : INK, true);
            t.setBackground(shape(id.equals(active) ? GREEN : 0xffe5ebe6, 18)); pad(t, 19, 7);
            LinearLayout.LayoutParams slot = new LinearLayout.LayoutParams(-2,-2); slot.rightMargin=dp(8);
            tabs.addView(t,slot); t.setOnClickListener(v -> perform("open",id));
        }
        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams messages = new LinearLayout.LayoutParams(-1,0,1f); messages.topMargin=dp(16);
        page.addView(scroll,messages); LinearLayout list = column(); scroll.addView(list);
        for (int i=0;i<step;i++) {
            JSONObject msg=turn(i); if (!active.equals(msg.optString("contact"))) continue;
            TextView bubble=label(msg.optString("message"),17,INK,false); bubble.setId(R.id.incoming);
            bubble.setBackground(shape(0xffe5eeea,14)); pad(bubble,13,10);
            LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(-2,-2); slot.bottomMargin=dp(9); list.addView(bubble,slot);
        }
        scroll.post(() -> scroll.scrollTo(0, list.getHeight()));
        TextView draftLabel=label("待发送草稿",13,GREEN,true); pad(draftLabel,0,5); page.addView(draftLabel);
        EditText field = new EditText(this) {
            @Override public InputConnection onCreateInputConnection(EditorInfo attrs) {
                InputConnection base = super.onCreateInputConnection(attrs);
                if (base == null) return null;
                final EditText bound = this;
                return new InputConnectionWrapper(base,false) {
                    @Override public boolean commitText(CharSequence text,int position) {
                        return editor == bound && accepts(ticket) && super.commitText(text,position);
                    }
                };
            }
        };
        editor=field; field.setId(R.id.draft); field.setPrivateImeOptions(ticket);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setImeOptions(EditorInfo.IME_ACTION_NONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_ENTER_ACTION);
        field.setTextSize(17); field.setTextColor(INK); field.setGravity(Gravity.TOP);
        field.setMinLines(2); field.setMaxLines(4); field.setHint("回复会停在这里"); pad(field,12,8);
        field.setBackground(shape(Color.WHITE,12)); field.setText(saved.getString("draft."+owner,""));
        field.setSelection(field.length()); page.addView(field,rowSize());
        field.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s,int start,int count,int after) {}
            public void onTextChanged(CharSequence s,int start,int before,int count) {
                if (editor == field) saved.edit().putString("draft."+owner,s.toString()).apply();
            }
            public void afterTextChanged(Editable e) {}
        });
        LinearLayout bar=new LinearLayout(this); bar.setGravity(Gravity.CENTER_VERTICAL); page.addView(bar,rowSize());
        TextView next=label(step < turns.length() ? "下一条模拟来信 →" : "已收齐全部来信",14,GREEN,true);
        pad(next,0,9); bar.addView(next,new LinearLayout.LayoutParams(0,-2,1f));
        if (step < turns.length()) next.setOnClickListener(v->perform("next",target()));
        send=new Button(this); send.setId(R.id.send); send.setText("发送"); send.setEnabled(false); bar.addView(send);
        setContentView(page); field.requestFocus();
        field.post(() -> {
            if (editor != field) return;
            InputMethodManager imm=(InputMethodManager)getSystemService(Context.INPUT_METHOD_SERVICE);
            imm.restartInput(field); imm.showSoftInput(field,InputMethodManager.SHOW_IMPLICIT);
        });
    }
}
