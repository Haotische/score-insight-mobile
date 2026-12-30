package com.haotische.scoreinsight;

import android.app.Activity;
import android.content.ContentValues;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 安卓版外壳：Material 风格实底顶栏 + 底部导航，不用液态玻璃。
 * - 顶栏：原版图标 +「成绩洞察」，右侧「AI 未配置/已就绪」文字按钮
 *   与「+ 导入」实底按钮（与电脑版/手机版原入口一致）。
 * - 底栏：总览/分析/计划/试卷/设置；图表/报告为分析页内列表入口。
 * - 网页内容与 iOS 版/PWA 同一套，数据格式互通。
 * - API Key 经 Android Keystore 加密后存本机，不留明文；
 *   备份/报告等下载转存系统下载文件夹。
 * 不依赖 Google 服务，华为平板可直接安装。
 */
public class MainActivity extends BridgeActivity {

    private static final String[] PAGES =
            {"overview", "analysis", "plan", "papers", "settings"};
    private static final String[] TITLES =
            {"总览", "分析", "计划", "试卷", "设置"};
    private static final int[] ICONS = {
            R.drawable.ic_tab_overview, R.drawable.ic_tab_analysis,
            R.drawable.ic_tab_plan, R.drawable.ic_tab_papers,
            R.drawable.ic_tab_settings};

    private LinearLayout topBar;
    private LinearLayout bottomBar;
    private TextView aiButton;
    private TextView importButton;
    private TextView titleView;
    private final List<LinearLayout> tabViews = new ArrayList<>();
    private final List<ImageView> tabIcons = new ArrayList<>();
    private final List<TextView> tabLabels = new ArrayList<>();
    private String currentPage = "overview";
    private String pageBeforeImport = "overview";
    private boolean dark;

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private int surface() { return dark ? 0xFF1F1F22 : 0xFFFFFFFF; }
    private int onSurface() { return dark ? 0xFFFFFFFF : 0xFF1C1C1E; }
    private int muted() { return dark ? 0xFF9A9AA0 : 0xFF6E6E73; }
    private int accent() { return 0xFF0088FF; }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        dark = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;

        WebView webView = getBridge().getWebView();
        webView.addJavascriptInterface(new AndroidBridge(), "ScoreInsightAndroid");
        ViewGroup parent = (ViewGroup) webView.getParent();
        if (parent != null) parent.removeView(webView);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(surface());

        topBar = buildTopBar();
        bottomBar = buildBottomBar();
        root.addView(topBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(56)));
        root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        root.addView(bottomBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(64)));
        setContentView(root);
        applyTheme();
        selectTab("overview");
    }

    private LinearLayout buildTopBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(16), 0, dp(12), 0);
        bar.setElevation(dp(4));

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        bar.addView(icon, new LinearLayout.LayoutParams(dp(28), dp(28)));

        titleView = new TextView(this);
        titleView.setText("成绩洞察");
        titleView.setTextSize(17);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleLp.leftMargin = dp(8);
        bar.addView(titleView, titleLp);

        aiButton = new TextView(this);
        aiButton.setText("AI 未配置");
        aiButton.setTextSize(13);
        aiButton.setTypeface(Typeface.DEFAULT_BOLD);
        aiButton.setPadding(dp(10), dp(8), dp(6), dp(8));
        aiButton.setOnClickListener(v ->
                evaluate("document.getElementById('toolbarAi')?.click();"));
        bar.addView(aiButton);

        importButton = new TextView(this);
        importButton.setText("+ 导入");
        importButton.setTextSize(13);
        importButton.setTypeface(Typeface.DEFAULT_BOLD);
        importButton.setTextColor(Color.WHITE);
        importButton.setPadding(dp(14), dp(7), dp(14), dp(7));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFF0066CC);
        bg.setCornerRadius(dp(999));
        importButton.setBackground(bg);
        importButton.setOnClickListener(v -> {
            if (!"import".equals(currentPage)) pageBeforeImport = currentPage;
            navigateWeb("import");
        });
        bar.addView(importButton);
        return bar;
    }

    private LinearLayout buildBottomBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setElevation(dp(8));
        for (int i = 0; i < PAGES.length; i++) {
            final String page = PAGES[i];
            LinearLayout item = new LinearLayout(this);
            item.setOrientation(LinearLayout.VERTICAL);
            item.setGravity(Gravity.CENTER);
            ImageView icon = new ImageView(this);
            icon.setImageResource(ICONS[i]);
            item.addView(icon, new LinearLayout.LayoutParams(dp(24), dp(24)));
            TextView label = new TextView(this);
            label.setText(TITLES[i]);
            label.setTextSize(12);
            item.addView(label);
            item.setOnClickListener(v -> navigateWeb(page));
            tabViews.add(item);
            tabIcons.add(icon);
            tabLabels.add(label);
            bar.addView(item, new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        }
        return bar;
    }

    private void applyTheme() {
        topBar.setBackgroundColor(surface());
        bottomBar.setBackgroundColor(surface());
        titleView.setTextColor(onSurface());
        getWindow().setStatusBarColor(surface());
        getWindow().setNavigationBarColor(surface());
        int flags = getWindow().getDecorView().getSystemUiVisibility();
        if (dark) {
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        } else {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
        selectTab(currentPage);
    }

    private void selectTab(String page) {
        String tab = page;
        if ("charts".equals(page) || "reports".equals(page)) tab = "analysis";
        if ("import".equals(page)) tab = pageBeforeImport;
        for (int i = 0; i < PAGES.length; i++) {
            boolean selected = PAGES[i].equals(tab);
            int color = selected ? accent() : muted();
            tabIcons.get(i).setColorFilter(color);
            tabLabels.get(i).setTextColor(color);
            tabLabels.get(i).setTypeface(selected
                    ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            if (selected) {
                GradientDrawable pill = new GradientDrawable();
                pill.setColor(dark ? 0x330088FF : 0x1F0088FF);
                pill.setCornerRadius(dp(16));
                tabViews.get(i).setBackground(pill);
            } else {
                tabViews.get(i).setBackground(null);
            }
        }
    }

    private void evaluate(String script) {
        runOnUiThread(() -> getBridge().getWebView()
                .evaluateJavascript(script, null));
    }

    private void navigateWeb(String page) {
        evaluate("window.__SI_NATIVE_NAVIGATE__ && "
                + "window.__SI_NATIVE_NAVIGATE__('" + page + "');");
    }

    @Override
    public void onBackPressed() {
        if ("charts".equals(currentPage) || "reports".equals(currentPage)) {
            navigateWeb("analysis");
        } else if ("import".equals(currentPage)) {
            navigateWeb(pageBeforeImport);
        } else if (!"overview".equals(currentPage)) {
            navigateWeb("overview");
        } else {
            super.onBackPressed();
        }
    }

    /** 网页层原生桥：页面同步 / 首启隐藏栏 / 密钥存储 / 下载保存。 */
    public class AndroidBridge {

        @JavascriptInterface
        public void onPage(String page, boolean aiReady, boolean isDark) {
            runOnUiThread(() -> {
                currentPage = page;
                if (isDark != dark) {
                    dark = isDark;
                    applyTheme();
                }
                selectTab(page);
                aiButton.setText(aiReady ? "AI 已就绪" : "AI 未配置");
                aiButton.setTextColor(aiReady ? 0xFF177245 : 0xFF9A5B00);
            });
        }

        @JavascriptInterface
        public void setChromeVisible(boolean visible) {
            runOnUiThread(() -> {
                topBar.setVisibility(visible ? View.VISIBLE : View.GONE);
                bottomBar.setVisibility(visible ? View.VISIBLE : View.GONE);
            });
        }

        @JavascriptInterface
        public String keychain(String action, String value) throws Exception {
            SharedPreferences prefs = getSharedPreferences(
                    "score_insight_secure", Activity.MODE_PRIVATE);
            if ("get".equals(action)) {
                String stored = prefs.getString("api_key_enc", "");
                if (stored == null || stored.isEmpty()) return "";
                String[] parts = stored.split(":", 2);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, keystoreKey(),
                        new GCMParameterSpec(128,
                                Base64.decode(parts[0], Base64.NO_WRAP)));
                byte[] plain = cipher.doFinal(
                        Base64.decode(parts[1], Base64.NO_WRAP));
                return new String(plain, StandardCharsets.UTF_8);
            }
            if ("set".equals(action)) {
                if (value == null || value.isEmpty()) {
                    prefs.edit().remove("api_key_enc").apply();
                    return "";
                }
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, keystoreKey());
                String stored = Base64.encodeToString(
                        cipher.getIV(), Base64.NO_WRAP) + ":"
                        + Base64.encodeToString(cipher.doFinal(
                                value.getBytes(StandardCharsets.UTF_8)),
                                Base64.NO_WRAP);
                prefs.edit().putString("api_key_enc", stored).apply();
                return value;
            }
            if ("delete".equals(action)) {
                prefs.edit().remove("api_key_enc").apply();
            }
            return "";
        }

        private SecretKey keystoreKey() throws Exception {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if (ks.containsAlias("score_insight_api_key")) {
                return ((KeyStore.SecretKeyEntry) ks.getEntry(
                        "score_insight_api_key", null)).getSecretKey();
            }
            KeyGenerator gen = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(
                    "score_insight_api_key",
                    KeyProperties.PURPOSE_ENCRYPT
                            | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build());
            return gen.generateKey();
        }

        @JavascriptInterface
        public void saveDownload(String filename, String base64, String mime) {
            new Thread(() -> {
                try {
                    byte[] data = Base64.decode(base64, Base64.DEFAULT);
                    String name = filename == null || filename.isEmpty()
                            ? "成绩洞察导出" : filename;
                    if (Build.VERSION.SDK_INT >= 29) {
                        ContentValues values = new ContentValues();
                        values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                        if (mime != null && !mime.isEmpty()) {
                            values.put(MediaStore.Downloads.MIME_TYPE,
                                    mime.split(";")[0].trim());
                        }
                        Uri uri = getContentResolver().insert(
                                MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                        if (uri == null) throw new IllegalStateException("insert");
                        try (OutputStream out =
                                     getContentResolver().openOutputStream(uri)) {
                            out.write(data);
                        }
                    } else {
                        File dir = getExternalFilesDir(
                                Environment.DIRECTORY_DOWNLOADS);
                        if (dir == null) dir = getFilesDir();
                        try (FileOutputStream out =
                                     new FileOutputStream(new File(dir, name))) {
                            out.write(data);
                        }
                    }
                    runOnUiThread(() -> Toast.makeText(MainActivity.this,
                            "已保存到下载文件夹：" + name,
                            Toast.LENGTH_LONG).show());
                } catch (Exception e) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this,
                            "保存失败，请重试", Toast.LENGTH_LONG).show());
                }
            }).start();
        }
    }
}
