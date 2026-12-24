package local.shiyu.inboxlab;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONObject;
import org.json.JSONArray;
import org.json.JSONException;
import java.util.Scanner;
import java.io.InputStream;

public final class InboxActivity extends Activity {
    static InboxActivity current;
    boolean active;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String route, run, peer;
    private JSONObject fixture, pending;
    private JSONArray rows;
    private boolean stopped;
    private int accent;
    private final int ink=0xff172947, muted=0xff52647f;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        route=getIntent().getStringExtra("route");
        if (!"A".equals(route) && !"B".equals(route)) { finish(); return; }
        try (InputStream in=getAssets().open("scenarios.json");
             Scanner scanner=new Scanner(in,"UTF-8").useDelimiter("\\A")) {
            fixture=new JSONObject(scanner.next()).getJSONObject(route);
            peer=fixture.getString("peer");
        } catch(Exception e) { throw new IllegalStateException("Missing test fixture",e); }
        accent="A".equals(route) ? 0xff2456d8 : 0xff087464;
        rows=new JSONArray();
        current=this;
        render();
    }
    @Override protected void onResume(){super.onResume();active=true;}
    @Override protected void onPause(){active=false;super.onPause();}
    @Override protected void onDestroy(){
        handler.removeCallbacksAndMessages(null);
        if (current==this) { TrialNotice.clear(this); current=null; }
        super.onDestroy();
    }
    private void add(String kind) throws JSONException {
        if (run==null || stopped || rows.length()>=98) return;
        String text=fixture.getJSONObject("lines").getString(kind);
        pending=null;
        rows.put(new JSONObject().put("seq",rows.length()+1).put("kind",kind).put("text",text));
        if (TrialNotice.fromNotice(kind)) TrialNotice.post(this,route,run,peer,rows.length(),text);
        else TrialNotice.clear(this);
        if ("stop".equals(kind)) stopped=true;
        render();
    }
    private void schedule(String kind,int delay) {
        String currentRun=run;
        handler.postDelayed(()->{
            if (!active || !currentRun.equals(run)) return;
            try { add(kind); } catch (JSONException ignored) { }
        },delay);
    }
    // Runs only on this app's main thread, including the final compare-and-write.
    JSONObject handle(String method,JSONObject data) throws JSONException {
        if (!route.equals(data.getString("route")) || !peer.equals(data.getString("peer")))
            throw new IllegalArgumentException("Wrong mailbox");
        String id=data.getString("run");
        if (!id.matches("[a-f0-9-]{36}")) throw new IllegalArgumentException("Invalid run");
        if ("start".equals(method)) {
            if (!id.equals(run)) {
                run=id;
                stopped=false;
                pending=null;
                TrialNotice.clear(this);
                rows=new JSONArray();
                render();
                schedule("first",650);
            }
        } else {
            if (!id.equals(run)) throw new IllegalStateException("Stale run");
            switch(method) {
                case "read": break;
                case "withdraw": TrialNotice.clear(this); break;
                case "arrive": add(data.getString("kind"));break;
                case "commit": prepare(data);break;
                default: throw new IllegalArgumentException("Unknown test operation");
            }
        }
        JSONObject result=new JSONObject().put("route",route).put("run",run).put("peer",peer);
        int seq=rows.length();
        if (seq==0 || !TrialNotice.fromNotice(rows.getJSONObject(seq-1).optString("kind")))
            return result.put("rows",rows);
        // The newest text can only come back through the OS notification.
        // Keep the stored fixture text private if the notification is missing.
        JSONArray copy=new JSONArray(rows.toString());
        copy.getJSONObject(seq-1).remove("text");
        return result.put("rows",copy).put("notice",TrialNotice.read(this,route,run,peer,seq));
    }
    private boolean allowed(JSONObject data) throws JSONException {
        int seq=data.getInt("seq");
        String approval=data.getString("id"), text=data.getString("text");
        if (stopped || seq!=rows.length() || seq<1 || rows.length()>=100 ||
            data.getLong("until")<=System.currentTimeMillis() ||
            !approval.matches("[a-f0-9-]{36}") || text.trim().isEmpty() || text.length()>500) return false;
        String last=rows.getJSONObject(seq-1).getString("kind");
        if (!TrialNotice.fromNotice(last)) return false;
        for(int i=0; i<rows.length(); i++)
            if (approval.equals(rows.getJSONObject(i).optString("receipt"))) return false;
        return true;
    }
    private void prepare(JSONObject data) throws JSONException {
        if (pending!=null || !allowed(data)) return;
        int seq=data.getInt("seq");
        pending=data;
        TrialNotice.reply(this,route,run,peer,seq,rows.getJSONObject(seq-1).getString("text"),data.getString("text"));
    }
    void receiveReply(android.net.Uri source,String text) throws JSONException {
        JSONObject data=pending;
        if(data==null || !TrialNotice.matches(source,run,data.getInt("seq"))) return;
        pending=null;
        if(!allowed(data) || !text.equals(data.getString("text"))) return;
        rows.put(new JSONObject().put("seq",rows.length()+1).put("kind","out").put("text",text)
            .put("receipt",data.getString("id")).put("via","RemoteInput"));
        TrialNotice.clear(this);
        render();
    }
    private int dp(int v){return Math.round(getResources().getDisplayMetrics().density*v);}
    private LinearLayout column() {
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);return box;
    }
    private TextView label(String text,int size,int color,boolean bold) {
        TextView el=new TextView(this);
        el.setText(text); el.setTextSize(size); el.setTextColor(color);
        el.setLineSpacing(dp(3),1);
        if (bold) el.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return el;
    }
    private void background(View view,int color) {
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(color);bg.setCornerRadius(dp(13));view.setBackground(bg);
    }
    private void render() {
        LinearLayout root=column();
        root.setBackgroundColor(0xfff4f7fc);
        root.setPadding(dp(18),dp(48),dp(18),dp(38));
        root.addView(label("拾语   /   安卓信箱 "+route,15,accent,true));
        TextView name=label(fixture.optString("name")+"   ·   "+peer,24,ink,true);
        name.setPadding(0,dp(17),0,dp(5));
        root.addView(name);
        root.addView(label("虚构联系人   /   "+fixture.optString("topic")+"   /   仅本机",13,muted,false));
        ScrollView scroller=new ScrollView(this);
        LinearLayout list=column();scroller.addView(list);
        root.addView(scroller,new LinearLayout.LayoutParams(-1,0,1));
        int receipts=0;
        for(int i=0;i<rows.length();i++) {
            JSONObject row=rows.optJSONObject(i);
            String kind=row.optString("kind");
            boolean out="out".equals(kind), me=out || "self".equals(kind);
            if (out) receipts++;
            TextView bubble=label(row.optString("text"),16,me?Color.WHITE:ink,false);
            bubble.setPadding(dp(13),dp(11),dp(13),dp(11));
            background(bubble,me?accent:Color.WHITE);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);
            lp.gravity=me?Gravity.END:Gravity.START;
            lp.setMargins(me?dp(32):0,dp(18),me?0:dp(32),dp(4));list.addView(bubble,lp);
            TextView caption=label(out?"安卓通知回复 · 仅本机":me?"本人已回":"虚构来信",12,muted,false);
            caption.setGravity(me?Gravity.END:Gravity.START);
            list.addView(caption,new LinearLayout.LayoutParams(-1,-2));
        }
        scroller.post(()->scroller.fullScroll(View.FOCUS_DOWN));
        root.addView(label("模拟回执  "+receipts+" 条",14,accent,true));
        TextView more=label("再来一条虚构消息",15,accent,true);
        more.setPadding(0,dp(12),0,dp(12));more.setGravity(Gravity.CENTER);
        background(more,Color.WHITE);
        if (run!=null && !stopped) more.setOnClickListener(v->schedule("more",150));
        LinearLayout.LayoutParams btn=new LinearLayout.LayoutParams(-1,-2);btn.setMargins(0,dp(12),0,dp(12));
        root.addView(more,btn);
        root.addView(label("仅接收拾语演练指令 · 没有外部发送通道",12,muted,false));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(dp(18),dp(18)+insets.getSystemWindowInsetTop(),dp(18),dp(16)+insets.getSystemWindowInsetBottom());
            return insets;
        });
    }
}
