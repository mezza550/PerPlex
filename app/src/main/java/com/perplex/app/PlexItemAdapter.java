package com.perplex.app;

import android.content.Context;
import android.graphics.Color;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.List;

final class PlexItemAdapter extends ArrayAdapter<PlexItem> {
    PlexItemAdapter(Context context, List<PlexItem> items) {
        super(context, 0, items);
    }

    @Override
    public View getView(int position, View convertView, ViewGroup parent) {
        LinearLayout row;
        TextView title;
        TextView subtitle;

        if (convertView == null) {
            row = new LinearLayout(getContext());
            row.setOrientation(LinearLayout.VERTICAL);
            int padding = dp(14);
            row.setPadding(padding, dp(10), padding, dp(10));

            title = new TextView(getContext());
            title.setTextColor(Color.WHITE);
            title.setTextSize(17f);
            title.setSingleLine(false);
            title.setTag("title");

            subtitle = new TextView(getContext());
            subtitle.setTextColor(Color.rgb(169, 183, 194));
            subtitle.setTextSize(13f);
            subtitle.setPadding(0, dp(4), 0, 0);
            subtitle.setTag("subtitle");

            row.addView(title);
            row.addView(subtitle);
        } else {
            row = (LinearLayout) convertView;
            title = row.findViewWithTag("title");
            subtitle = row.findViewWithTag("subtitle");
        }

        PlexItem item = getItem(position);
        title.setText(item == null ? "" : item.title);
        subtitle.setText(item == null ? "" : item.subtitle);
        subtitle.setVisibility(item == null || item.subtitle.isEmpty() ? View.GONE : View.VISIBLE);
        return row;
    }

    private int dp(int value) {
        float density = getContext().getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }
}
