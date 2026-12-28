package app.playbunny.android;

import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * LauncherActivity for the Bunny TWA.
 *
 * androidbrowserhelper's LauncherActivity.onRestart() calls finish() once the browser has been
 * launched. Google sign-in leaves the trusted origin (playbunny.app -> api.playbunny.app ->
 * accounts.google.com) and later comes back to https://playbunny.app/oauth/callback, which is
 * delivered to this singleTask activity. When that brings this activity back through onRestart(),
 * the library finishes it and the app closes. This subclass relaunches the TWA instead, and on
 * onNewIntent() reopens the TWA at the incoming playbunny.app URL (for example the OAuth callback).
 */
public class BunnyLauncherActivity extends LauncherActivity {
    private static final String TAG = "BunnyLauncher";

    private boolean relaunchedFromNewIntent;

    @Override
    protected void onRestart() {
        // Intentionally not calling super.onRestart(): the library implementation finishes this
        // activity when the browser was launched. Activity.onRestart() itself does nothing.
        if (relaunchedFromNewIntent) {
            // onNewIntent() already reopened the TWA for the incoming link.
            relaunchedFromNewIntent = false;
            return;
        }
        if (isFinishing()) {
            return;
        }
        Log.d(TAG, "onRestart: relaunching TWA instead of finishing");
        launchTwa();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) {
            return;
        }
        setIntent(intent);
        Uri data = intent.getData();
        boolean bunnyLink = data != null
                && "https".equalsIgnoreCase(data.getScheme())
                && ("playbunny.app".equalsIgnoreCase(data.getHost())
                    || "www.playbunny.app".equalsIgnoreCase(data.getHost()));
        if (!bunnyLink && !Intent.ACTION_MAIN.equals(intent.getAction())) {
            return;
        }
        Log.d(TAG, "onNewIntent: reopening TWA" + (bunnyLink ? " at incoming link" : ""));
        if (isFinishing()) {
            // A finishing singleTask instance cannot launch the browser; start a fresh one.
            Intent fresh = new Intent(intent);
            fresh.setComponent(new ComponentName(this, BunnyLauncherActivity.class));
            fresh.setFlags((intent.getFlags() | Intent.FLAG_ACTIVITY_NEW_TASK)
                    & ~Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(fresh);
            return;
        }
        relaunchedFromNewIntent = true;
        launchTwa();
    }
}
