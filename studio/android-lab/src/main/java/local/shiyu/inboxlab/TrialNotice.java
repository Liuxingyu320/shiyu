package local.shiyu.inboxlab;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import org.json.JSONException;
import org.json.JSONObject;

// Only NotificationManager for THIS disposable APK. There is no listener
// permission, external notification access, network client or external target.
public final class TrialNotice extends BroadcastReceiver {
    private static final String CHANNEL="trial_inbox", KEY="trial_reply";
    private static final String ACTION="local.shiyu.inboxlab.TEST_REPLY";
    private static final int ID=107;

    static boolean fromNotice(String kind) {
        return "first".equals(kind) || "more".equals(kind) || "again".equals(kind);
    }
    private static Uri target(String run,int seq) {
        return new Uri.Builder().scheme("shiyu-lab").authority("trial")
            .appendPath(run).appendPath(String.valueOf(seq)).build();
    }
    static void clear(Context context) {
        context.getSystemService(NotificationManager.class).cancel(ID);
    }
    static void post(Context context,String route,String run,String peer,int seq,String text) {
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,"虚构收信",
            NotificationManager.IMPORTANCE_LOW));
        Bundle extra=new Bundle();
        extra.putString("route",route);
        extra.putString("run",run);
        extra.putString("peer",peer);
        extra.putInt("seq",seq);
        Intent intent=new Intent(context,TrialNotice.class).setAction(ACTION)
            .setPackage(context.getPackageName()).setData(target(run,seq));
        PendingIntent once=PendingIntent.getBroadcast(context,seq,intent,
            PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_MUTABLE);
        RemoteInput input=new RemoteInput.Builder(KEY).setLabel("确认这一条模拟回复").build();
        Notification.Action reply=new Notification.Action.Builder(
            android.graphics.drawable.Icon.createWithResource(context,android.R.drawable.ic_menu_send),
            "模拟回复",once).setAllowGeneratedReplies(false).addRemoteInput(input).build();
        Notification n=new Notification.Builder(context,CHANNEL)
            .setCategory(Notification.CATEGORY_MESSAGE).setOnlyAlertOnce(true)
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentTitle("虚构信箱 "+route+" · "+peer).setContentText(text)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setExtras(extra)
            .addAction(reply).build();
        manager.notify(ID,n);
    }
    private static Notification own(Context context,String route,String run,String peer,int seq) {
        for (StatusBarNotification posted:context.getSystemService(NotificationManager.class).getActiveNotifications()) {
            if(posted.getId()!=ID || !context.getPackageName().equals(posted.getPackageName())) continue;
            Notification n=posted.getNotification();
            if (!CHANNEL.equals(n.getChannelId()) || !route.equals(n.extras.getString("route")) ||
                !run.equals(n.extras.getString("run")) || !peer.equals(n.extras.getString("peer")) ||
                n.extras.getInt("seq")!=seq) continue;
            return n;
        }
        return null;
    }
    private static boolean canReply(Context context,Notification n) {
        if(n==null || n.actions==null || n.actions.length!=1) return false;
        Notification.Action action=n.actions[0];
        RemoteInput[] inputs=action.getRemoteInputs();
        return action.actionIntent!=null && context.getPackageName().equals(action.actionIntent.getCreatorPackage())
            && inputs!=null && inputs.length==1 && KEY.equals(inputs[0].getResultKey());
    }
    static JSONObject read(Context context,String route,String run,String peer,int seq) throws JSONException {
        Notification n=own(context,route,run,peer,seq);
        if(n==null) return null;
        CharSequence text=n.extras.getCharSequence(Notification.EXTRA_TEXT);
        if(text==null) return null;
        return new JSONObject().put("route",n.extras.getString("route")).put("run",n.extras.getString("run"))
            .put("peer",n.extras.getString("peer")).put("seq",n.extras.getInt("seq"))
            .put("text",text.toString()).put("reply",canReply(context,n));
    }
    // The only possible destination is our own explicit, single-use receiver.
    static void reply(Context context,String route,String run,String peer,int seq,String original,String text) {
        Notification n=own(context,route,run,peer,seq);
        if (!canReply(context,n) || !original.contentEquals(n.extras.getCharSequence(Notification.EXTRA_TEXT,"")))
            throw new IllegalStateException("Missing current test notification");
        Notification.Action action=n.actions[0];
        Intent result=new Intent();
        Bundle value=new Bundle();
        value.putCharSequence(KEY,text);
        RemoteInput.addResultsToIntent(action.getRemoteInputs(),result,value);
        try { action.actionIntent.send(context,0,result); }
        catch(PendingIntent.CanceledException e) { throw new IllegalStateException("Expired test notification"); }
    }
    @Override public void onReceive(Context context,Intent intent) {
        InboxActivity box=InboxActivity.current;
        if (box==null || !box.active || !ACTION.equals(intent.getAction())) return;
        Bundle input=RemoteInput.getResultsFromIntent(intent);
        CharSequence text=input==null?null:input.getCharSequence(KEY);
        if (text==null) return;
        try { box.receiveReply(intent.getData(),text.toString()); }
        catch(JSONException ignored) { /* No verified receipt means no retry. */ }
    }
    static boolean matches(Uri address,String run,int seq) { return target(run,seq).equals(address); }
}
