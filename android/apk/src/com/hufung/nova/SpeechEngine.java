package com.hufung.nova;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/** Loads the bundled Vosk model from assets and streams microphone audio into it. */
public final class SpeechEngine {

    public interface Callback {
        void onState(String state);
        void onPartial(String text);
        void onResult(String text);
        void onGrammar(Grammar.Result result);
        void onError(String message);
    }

    private static final String TAG = "MathKeySpeech";
    private static final int SAMPLE_RATE = 16000;
    private static final String MODEL_DIR = "vosk-model";

    private final Context context;
    private final Callback callback;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Model model;
    private volatile boolean recording;
    private Thread recordThread;
    private AudioRecord record;
    private final List<String> words = new ArrayList<String>();

    public SpeechEngine(Context context, Callback callback) {
        this.context = context;
        this.callback = callback;
    }

    public boolean isModelReady() {
        return model != null;
    }

    public void loadModel() {
        if (model != null) return;
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    File dir = new File(context.getFilesDir(), MODEL_DIR);
                    prepareModel(dir);
                    main.post(new Runnable() {
                        @Override public void run() { callback.onState("Ready"); }
                    });
                    model = new Model(dir.getAbsolutePath());
                    main.post(new Runnable() {
                        @Override public void run() { callback.onState("model"); }
                    });
                } catch (final Exception e) {
                    Log.e(TAG, "model load failed", e);
                    main.post(new Runnable() {
                        @Override public void run() { callback.onError("Model: " + e.getMessage()); }
                    });
                }
            }
        }, "model-load").start();
    }

    private void prepareModel(File dir) throws IOException {
        File marker = new File(dir, "conf/model.conf");
        if (marker.exists() && dir.listFiles().length > 5) return;
        // Copy every file under assets/model/ dynamically (includes ivector/final.mat etc).
        java.util.List<String> all = new java.util.ArrayList<String>();
        collectAssets(context.getAssets(), "model", "", all);
        for (String rel : all) {
            File target = new File(dir, rel);
            File parent = target.getParentFile();
            if (parent != null) parent.mkdirs();
            InputStream in = null;
            FileOutputStream out = null;
            try {
                in = context.getAssets().open("model/" + rel);
                out = new FileOutputStream(target);
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            } finally {
                if (in != null) in.close();
                if (out != null) out.close();
            }
        }
    }

    private static void collectAssets(android.content.res.AssetManager am, String folder,
                                      String prefix, java.util.List<String> out) throws IOException {
        String[] children = am.list(folder);
        if (children == null) return;
        for (String child : children) {
            String rel = prefix.isEmpty() ? child : prefix + "/" + child;
            String path = folder + "/" + child;
            String[] nested = am.list(path);
            if (nested != null && nested.length > 0) {
                collectAssets(am, path, rel, out);
            } else {
                out.add(rel);
            }
        }
    }

    public boolean isRecording() {
        return recording;
    }

    public boolean start() {
        if (model == null) {
            callback.onError("Model not loaded yet");
            return false;
        }
        if (recording) return true;
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            callback.onError("Mic permission not granted");
            return false;
        }
        int min = AudioRecord.getMinBufferSize(SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        if (min <= 0) min = SAMPLE_RATE;
        final int chunk = Math.max(min, SAMPLE_RATE / 2);
        try {
            record = new AudioRecord(MediaRecorder.AudioSource.MIC, SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, chunk * 2);
        } catch (Exception e) {
            callback.onError("Mic: " + e.getMessage());
            return false;
        }
        if (record.getState() != AudioRecord.STATE_INITIALIZED) {
            callback.onError("Mic unavailable");
            return false;
        }
        words.clear();
        recording = true;
        record.startRecording();
        recordThread = new Thread(new Runnable() {
            @Override public void run() { recognizeLoop(chunk); }
        }, "vosk-rec");
        recordThread.start();
        main.post(new Runnable() {
            @Override public void run() { callback.onState("Listening"); }
        });
        return true;
    }

    public void stop() {
        if (!recording) return;
        recording = false;
        main.post(new Runnable() {
            @Override public void run() { callback.onState("Processing"); }
        });
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    if (recordThread != null) recordThread.join(2000);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                if (record != null) {
                    try { record.stop(); } catch (Exception ignored) {}
                    record.release();
                    record = null;
                }
                final String text = joinWords();
                main.post(new Runnable() {
                    @Override public void run() {
                        callback.onState("Ready");
                        if (text.length() > 0) {
                            callback.onResult(text);
                            callback.onGrammar(Grammar.check(text));
                        } else {
                            callback.onError("No speech detected");
                        }
                    }
                });
            }
        }, "vosk-stop").start();
    }

    private String joinWords() {
        StringBuilder sb = new StringBuilder();
        for (String w : words) {
            if ("[unk]".equals(w)) continue;
            if (sb.length() > 0) sb.append(' ');
            sb.append(w);
        }
        return sb.toString();
    }

    private void recognizeLoop(int chunk) {
        Recognizer rec = null;
        try {
            rec = new Recognizer(model, SAMPLE_RATE);
            rec.setPartialWords(true);
            short[] buffer = new short[chunk];
            while (recording) {
                int n = record.read(buffer, 0, buffer.length);
                if (n <= 0) continue;
                boolean inPhrase = rec.acceptWaveForm(buffer, n);
                if (inPhrase) {
                    parsePartial(rec.getPartialResult());
                } else {
                    parseFinal(rec.getResult());
                    rec.reset();
                }
            }
            parseFinal(rec.getFinalResult());
        } catch (final Exception e) {
            Log.e(TAG, "recognize failed", e);
            main.post(new Runnable() {
                @Override public void run() { callback.onError("Speech: " + e.getMessage()); }
            });
        } finally {
            if (rec != null) rec.close();
        }
    }

    private void parsePartial(String json) {
        final String text = wordsFromJson(json);
        if (text.length() > 0) {
            main.post(new Runnable() {
                @Override public void run() { callback.onPartial(text); }
            });
        }
    }

    private void parseFinal(String json) {
        final String text = wordsFromJson(json);
        if (text.length() > 0) {
            String[] parts = text.split(" ");
            synchronized (words) {
                for (String p : parts) if (p.length() > 0) words.add(p);
            }
        }
    }

    private static String wordsFromJson(String json) {
        try {
            JSONObject obj = new JSONObject(json);
            JSONArray arr = obj.optJSONArray("result");
            if (arr == null) return "";
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < arr.length(); i++) {
                String w = arr.getJSONObject(i).optString("word", "");
                if (w.length() == 0 || "[unk]".equals(w)) continue;
                if (sb.length() > 0) sb.append(' ');
                sb.append(w);
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }
}
