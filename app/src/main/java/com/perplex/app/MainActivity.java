package com.perplex.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.MediaController;
import android.widget.ProgressBar;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.VideoView;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PREFS = "perplex";
    private static final String PREF_SERVER_URL = "serverUrl";
    private static final String PREF_TOKEN = "token";
    private static final String PREF_TRANSCODE = "transcode";
    private static final String DEFAULT_SERVER_URL = "http://192.168.1.100:32400";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<ScreenState> history = new ArrayList<>();
    private final List<PlexItem> currentItems = new ArrayList<>();

    private SharedPreferences prefs;
    private PlexClient client;
    private EditText serverUrlField;
    private EditText tokenField;
    private Switch transcodeSwitch;
    private Button backButton;
    private Button stopButton;
    private TextView titleView;
    private TextView statusView;
    private ProgressBar progressBar;
    private PlexItemAdapter adapter;
    private ListView listView;
    private VideoView videoView;
    private FrameLayout videoFrame;
    private PlexTranscode currentTranscode;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        buildUi();
        loadSavedSettings();
        connectAndLoadLibraries();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        endTranscode();
        // shutdown() (not shutdownNow) lets the queued transcode stop request run.
        executor.shutdown();
    }

    @Override
    public void onBackPressed() {
        if (videoFrame.getVisibility() == View.VISIBLE) {
            stopPlayback();
            return;
        }
        if (!history.isEmpty()) {
            ScreenState previous = history.remove(history.size() - 1);
            loadScreen(previous, false);
            return;
        }
        super.onBackPressed();
    }

    @SuppressLint("SetTextI18n")
    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(color("#101820"));
        root.setPadding(dp(12), dp(10), dp(12), dp(10));
        setContentView(root);

        titleView = new TextView(this);
        titleView.setText("PerPlex");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(26f);
        titleView.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(titleView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        serverUrlField = new EditText(this);
        serverUrlField.setHint("Plex server URL");
        serverUrlField.setSingleLine(true);
        serverUrlField.setTextColor(Color.WHITE);
        serverUrlField.setHintTextColor(color("#A9B7C2"));
        serverUrlField.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        root.addView(serverUrlField, matchWrap());

        tokenField = new EditText(this);
        tokenField.setHint("Plex token");
        tokenField.setSingleLine(true);
        tokenField.setTextColor(Color.WHITE);
        tokenField.setHintTextColor(color("#A9B7C2"));
        tokenField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        root.addView(tokenField, matchWrap());

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(toolbar, matchWrap());

        Button refreshButton = new Button(this);
        refreshButton.setText("Connect");
        refreshButton.setOnClickListener(v -> connectAndLoadLibraries());
        toolbar.addView(refreshButton, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        backButton = new Button(this);
        backButton.setText("Back");
        backButton.setEnabled(false);
        backButton.setOnClickListener(v -> onBackPressed());
        toolbar.addView(backButton, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        stopButton = new Button(this);
        stopButton.setText("Stop");
        stopButton.setEnabled(false);
        stopButton.setOnClickListener(v -> stopPlayback());
        toolbar.addView(stopButton, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        transcodeSwitch = new Switch(this);
        transcodeSwitch.setText("Transcode");
        transcodeSwitch.setTextColor(Color.WHITE);
        transcodeSwitch.setChecked(true);
        transcodeSwitch.setOnCheckedChangeListener(this::onTranscodeChanged);
        root.addView(transcodeSwitch, matchWrap());

        statusView = new TextView(this);
        statusView.setTextColor(color("#A9B7C2"));
        statusView.setTextSize(14f);
        statusView.setPadding(0, dp(8), 0, dp(8));
        root.addView(statusView, matchWrap());

        progressBar = new ProgressBar(this);
        progressBar.setIndeterminate(true);
        progressBar.setVisibility(View.GONE);
        root.addView(progressBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(4)
        ));

        videoFrame = new FrameLayout(this);
        videoFrame.setBackgroundColor(Color.BLACK);
        videoFrame.setVisibility(View.GONE);
        root.addView(videoFrame, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                0.55f
        ));

        videoView = new VideoView(this);
        videoFrame.addView(videoView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        MediaController mediaController = new MediaController(this);
        mediaController.setAnchorView(videoView);
        videoView.setMediaController(mediaController);
        videoView.setOnErrorListener((mp, what, extra) -> {
            setStatus("Playback failed. Try toggling Transcode and play again.");
            stopButton.setEnabled(true);
            return true;
        });

        adapter = new PlexItemAdapter(this, currentItems);
        listView = new ListView(this);
        listView.setAdapter(adapter);
        listView.setDividerHeight(1);
        listView.setBackgroundColor(color("#182633"));
        listView.setOnItemClickListener(this::onItemClicked);
        root.addView(listView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        ));
    }

    private void loadSavedSettings() {
        serverUrlField.setText(prefs.getString(PREF_SERVER_URL, DEFAULT_SERVER_URL));
        tokenField.setText(prefs.getString(PREF_TOKEN, ""));
        transcodeSwitch.setChecked(prefs.getBoolean(PREF_TRANSCODE, true));
    }

    private void connectAndLoadLibraries() {
        saveSettings();
        if (tokenField.getText().toString().trim().isEmpty()) {
            history.clear();
            currentItems.clear();
            adapter.notifyDataSetChanged();
            backButton.setEnabled(false);
            setTitleText("PerPlex");
            setLoading(false, "Paste your Plex token, then tap Connect.");
            return;
        }

        client = new PlexClient(serverUrlField.getText().toString(), tokenField.getText().toString());
        history.clear();
        setTitleText("PerPlex");
        setLoading(true, "Connecting to " + client.getBaseUrl());
        executor.execute(() -> {
            try {
                List<PlexItem> sections = client.fetchSections();
                main.post(() -> showItems("Libraries", sections, "Loaded " + sections.size() + " libraries."));
            } catch (Exception ex) {
                main.post(() -> showError(ex));
            }
        });
    }

    private void onItemClicked(AdapterView<?> parent, View view, int position, long id) {
        PlexItem item = currentItems.get(position);
        if (item.isPlayable()) {
            play(item);
            return;
        }

        ScreenState current = new ScreenState(titleView.getText().toString(), new ArrayList<>(currentItems));
        history.add(current);
        loadEndpoint(item.title, item.key);
    }

    private void loadEndpoint(String title, String key) {
        setLoading(true, "Loading " + title + "...");
        executor.execute(() -> {
            try {
                List<PlexItem> items = client.fetchChildren(key);
                main.post(() -> showItems(title, items, "Loaded " + items.size() + " items."));
            } catch (Exception ex) {
                main.post(() -> {
                    if (!history.isEmpty()) {
                        history.remove(history.size() - 1);
                    }
                    showError(ex);
                });
            }
        });
    }

    private void loadScreen(ScreenState state, boolean pushCurrent) {
        if (pushCurrent) {
            history.add(new ScreenState(titleView.getText().toString(), new ArrayList<>(currentItems)));
        }
        showItems(state.title, state.items, "Back to " + state.title + ".");
    }

    private void play(PlexItem item) {
        setLoading(true, "Preparing " + item.title + "...");
        endTranscode();
        // Read the switch here on the main thread, not inside the background task.
        boolean transcode = transcodeSwitch.isChecked();
        executor.execute(() -> {
            try {
                PlexItem detailed = client.fetchPlayableDetails(item);
                if (transcode) {
                    PlexTranscode session = client.startTranscode(detailed);
                    main.post(() -> {
                        currentTranscode = session;
                        startPlayback(detailed.title, Uri.parse(session.startUrl));
                    });
                } else {
                    Uri uri = client.buildDirectPlayUri(detailed);
                    main.post(() -> startPlayback(detailed.title, uri));
                }
            } catch (Exception ex) {
                main.post(() -> showError(ex));
            }
        });
    }

    private void startPlayback(String title, Uri uri) {
        setLoading(false, "Playing " + title + ".");
        videoFrame.setVisibility(View.VISIBLE);
        stopButton.setEnabled(true);
        videoView.setVideoURI(uri);
        videoView.requestFocus();
        videoView.start();
    }

    private void stopPlayback() {
        videoView.stopPlayback();
        endTranscode();
        videoFrame.setVisibility(View.GONE);
        stopButton.setEnabled(false);
        setStatus("Playback stopped.");
    }

    /** Ends the active Plex transcode session, if any, in the background. */
    private void endTranscode() {
        PlexTranscode session = currentTranscode;
        currentTranscode = null;
        if (session != null) {
            executor.execute(session::stop);
        }
    }

    private void showItems(String title, List<PlexItem> items, String status) {
        setTitleText(title);
        currentItems.clear();
        currentItems.addAll(items);
        adapter.notifyDataSetChanged();
        backButton.setEnabled(!history.isEmpty());
        setLoading(false, status);
    }

    private void showError(Exception ex) {
        setLoading(false, ex.getMessage() == null ? "Something went wrong." : ex.getMessage());
        backButton.setEnabled(!history.isEmpty());
    }

    private void saveSettings() {
        prefs.edit()
                .putString(PREF_SERVER_URL, serverUrlField.getText().toString().trim())
                .putString(PREF_TOKEN, tokenField.getText().toString().trim())
                .putBoolean(PREF_TRANSCODE, transcodeSwitch.isChecked())
                .apply();
    }

    private void onTranscodeChanged(CompoundButton buttonView, boolean isChecked) {
        prefs.edit().putBoolean(PREF_TRANSCODE, isChecked).apply();
    }

    private void setLoading(boolean loading, String status) {
        progressBar.setVisibility(loading ? View.VISIBLE : View.GONE);
        setStatus(status);
    }

    private void setStatus(String status) {
        statusView.setText(status);
    }

    private void setTitleText(String title) {
        titleView.setText(title);
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
    }

    private int dp(int value) {
        float density = getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }

    private int color(String value) {
        return Color.parseColor(value);
    }

    private static final class ScreenState {
        final String title;
        final List<PlexItem> items;

        ScreenState(String title, List<PlexItem> items) {
            this.title = title;
            this.items = items;
        }
    }
}
