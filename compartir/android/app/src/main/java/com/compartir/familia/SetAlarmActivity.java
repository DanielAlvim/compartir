package com.compartir.familia;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.AlarmClock;
import android.widget.Toast;
import java.util.ArrayList;

/** Takes an alarm of the web app (compartir-alarm://set?h=7&m=30&days=1,2&label=...) and opens the clock of the phone with it.
 *  Any web page could call this, so the clock always shows the alarm first (EXTRA_SKIP_UI = false). */
public class SetAlarmActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            Uri u = getIntent().getData();
            int h = Integer.parseInt(u.getQueryParameter("h")), m = Integer.parseInt(u.getQueryParameter("m"));
            if (h >= 0 && h < 24 && m >= 0 && m < 60) {
                String label = u.getQueryParameter("label"), days = u.getQueryParameter("days");
                Intent i = new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, h).putExtra(AlarmClock.EXTRA_MINUTES, m)
                    .putExtra(AlarmClock.EXTRA_MESSAGE, label == null ? "Compartir" : label.substring(0, Math.min(80, label.length()))).putExtra(AlarmClock.EXTRA_SKIP_UI, false);
                ArrayList<Integer> list = new ArrayList<>();
                // 1 = Monday ... 7 = Sunday here, java.util.Calendar counts from 1 = Sunday
                if (days != null) for (String d : days.split(",")) if (d.matches("[1-7]")) list.add(Integer.parseInt(d) % 7 + 1);
                if (!list.isEmpty()) i.putExtra(AlarmClock.EXTRA_DAYS, list);
                startActivity(i);
            }
        } catch (NumberFormatException | NullPointerException | UnsupportedOperationException e) {
            // not one of our links
        } catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(this, "N\u00e3o foi encontrada uma app de rel\u00f3gio.", Toast.LENGTH_LONG).show();
        }
        finish();
    }
}
