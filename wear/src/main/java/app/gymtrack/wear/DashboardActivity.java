package app.gymtrack.wear;

import android.app.Activity;
import android.content.Intent;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.widget.*;
import app.gymtrack.companions.Reading;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.Wearable;
import java.nio.charset.StandardCharsets;

public final class DashboardActivity extends Activity {

  private static final String QUICK_ACTION_PATH = "/gymtrack/quick-action";
  private static final String ORBIT_LIGHT_BG = "#F0F5FF";
  private static final String ORBIT_DARK_BG = "#09132D";
  private static final String ORBIT_DARK_SURFACE = "#132042";
  private static final String ORBIT_LIGHT_INK = "#09132D";
  private static final String ORBIT_DARK_INK = "#F7F9FF";
  private static final String ORBIT_LIGHT_MUTED = "#536280";
  private static final String ORBIT_DARK_MUTED = "#AFBFDE";
  private static final String ORBIT_ACCENT = "#204DF4";
  private static final String ORBIT_LIGHT_TRACK = "#E0E7F6";
  private static final String ORBIT_DARK_TRACK = "#2A395A";

  private final Handler handler = new Handler(Looper.getMainLooper());
  private final String[] kinds = { "train", "energy", "water", "steps" };
  private final Runnable tick = new Runnable() {
    public void run() {
      render();
      handler.postDelayed(this, 1000);
    }
  };
  private FrameLayout root;
  private TextView title, value, detail, primaryAction, secondaryAction;
  private LinearLayout actionRow;
  private Ring ring;
  private int page;

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    if (state != null) page = state.getInt("page");
    root = new FrameLayout(this);
    ring = new Ring();
    root.addView(ring);
    LinearLayout stack = new LinearLayout(this);
    stack.setOrientation(LinearLayout.VERTICAL);
    stack.setGravity(Gravity.CENTER);
    stack.setPadding(dp(20), dp(8), dp(20), dp(8));
    root.addView(stack);
    title = text(stack, 12, false);
    value = text(stack, 26, true);
    detail = text(stack, 11, false);

    actionRow = new LinearLayout(this);
    actionRow.setOrientation(LinearLayout.HORIZONTAL);
    actionRow.setGravity(Gravity.CENTER);
    LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.WRAP_CONTENT,
      ViewGroup.LayoutParams.WRAP_CONTENT
    );
    rowParams.topMargin = dp(6);
    stack.addView(actionRow, rowParams);

    secondaryAction = pill(actionRow);
    primaryAction = pill(actionRow);

    root.setOnClickListener(v -> {
      page = (page + 1) % kinds.length;
      render();
    });
    root.setFocusable(true);
    setContentView(root);
    render();
  }

  private int dp(int n) {
    return Math.round(n * getResources().getDisplayMetrics().density);
  }

  private Typeface resolveOrbitTypeface(boolean numeric) {
    if (numeric) {
      int monoId = getResources().getIdentifier(
        "ibm_plex_mono_semibold",
        "font",
        getPackageName()
      );
      if (monoId != 0) {
        try {
          return getResources().getFont(monoId);
        } catch (Exception ignored) {}
      }
      return Typeface.create(Typeface.MONOSPACE, Typeface.BOLD);
    }
    int manropeId = getResources().getIdentifier(
      "manrope_semibold",
      "font",
      getPackageName()
    );
    if (manropeId != 0) {
      try {
        return getResources().getFont(manropeId);
      } catch (Exception ignored) {}
    }
    return Typeface.create("sans-serif-medium", Typeface.NORMAL);
  }

  private TextView text(LinearLayout p, int size, boolean numeric) {
    TextView t = new TextView(this);
    t.setGravity(Gravity.CENTER);
    t.setTextSize(size);
    t.setMaxLines(numeric ? 1 : 2);
    t.setTypeface(resolveOrbitTypeface(numeric));
    p.addView(t);
    return t;
  }

  private TextView pill(LinearLayout parent) {
    TextView button = new TextView(this);
    button.setGravity(Gravity.CENTER);
    button.setTextSize(10);
    button.setTypeface(resolveOrbitTypeface(false));
    button.setPadding(dp(9), dp(4), dp(9), dp(4));
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.WRAP_CONTENT,
      ViewGroup.LayoutParams.WRAP_CONTENT
    );
    params.leftMargin = dp(3);
    params.rightMargin = dp(3);
    parent.addView(button, params);
    return button;
  }

  private void stylePill(TextView view, int bgColor, int textColor) {
    GradientDrawable bg = new GradientDrawable();
    bg.setShape(GradientDrawable.RECTANGLE);
    bg.setCornerRadius(dp(12));
    bg.setColor(bgColor);
    view.setBackground(bg);
    view.setTextColor(textColor);
  }

  private void triggerQuickAction(String deepLink) {
    byte[] payload = deepLink.getBytes(StandardCharsets.UTF_8);
    Wearable.getNodeClient(this)
      .getConnectedNodes()
      .addOnSuccessListener(nodes -> {
        for (Node node : nodes) {
          Wearable.getMessageClient(this)
            .sendMessage(node.getId(), QUICK_ACTION_PATH, payload);
        }
      });
    try {
      Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLink));
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      if (intent.resolveActivity(getPackageManager()) != null) {
        startActivity(intent);
      }
    } catch (Exception ignored) {}
  }

  private void render() {
    String kind = kinds[page];
    Reading r = Reading.from(
      getSharedPreferences(Reading.STORE, MODE_PRIVATE).getString(
        Reading.KEY,
        null
      ),
      kind
    );
    int ink = Color.parseColor(r.dark ? ORBIT_DARK_INK : ORBIT_LIGHT_INK);
    int muted = Color.parseColor(r.dark ? ORBIT_DARK_MUTED : ORBIT_LIGHT_MUTED);
    int accent = Color.parseColor(ORBIT_ACCENT);
    int surface = Color.parseColor(r.dark ? ORBIT_DARK_SURFACE : "#FFFFFF");
    root.setBackgroundColor(
      Color.parseColor(r.dark ? ORBIT_DARK_BG : ORBIT_LIGHT_BG)
    );
    title.setText(r.title);
    value.setText(r.value);
    detail.setText(r.detail);
    title.setTextColor(muted);
    value.setTextColor(ink);
    detail.setTextColor(muted);

    if ("water".equals(kind)) {
      actionRow.setVisibility(View.VISIBLE);
      secondaryAction.setVisibility(View.GONE);
      primaryAction.setVisibility(View.VISIBLE);
      primaryAction.setText("+250 ml");
      stylePill(primaryAction, accent, Color.WHITE);
      primaryAction.setOnClickListener(v ->
        triggerQuickAction("gymtrack://water/add?ml=250")
      );
    } else if ("train".equals(kind)) {
      actionRow.setVisibility(View.VISIBLE);
      secondaryAction.setVisibility(View.VISIBLE);
      primaryAction.setVisibility(View.VISIBLE);
      secondaryAction.setText(r.french ? "Repos" : "Rest");
      stylePill(secondaryAction, surface, ink);
      secondaryAction.setOnClickListener(v ->
        triggerQuickAction("gymtrack://train?action=rest")
      );
      primaryAction.setText(r.french ? "Séance" : "Train");
      stylePill(primaryAction, accent, Color.WHITE);
      primaryAction.setOnClickListener(v ->
        triggerQuickAction("gymtrack://train")
      );
    } else {
      actionRow.setVisibility(View.GONE);
    }

    root.setContentDescription(
      r.title +
        ", " +
        r.value +
        ", " +
        r.detail +
        (r.french ? ". Vue suivante" : ". Next view")
    );
    ring.data = r;
    ring.invalidate();
  }

  @Override
  protected void onResume() {
    super.onResume();
    Wearable.getDataClient(this)
      .getDataItems()
      .addOnSuccessListener(items -> {
        try {
          for (com.google.android.gms.wearable.DataItem item : items)
            SnapshotListener.store(this, item);
        } finally {
          items.release();
        }
        render();
      });
    tick.run();
  }

  @Override
  protected void onPause() {
    handler.removeCallbacks(tick);
    super.onPause();
  }

  @Override
  protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    state.putInt("page", page);
  }

  private final class Ring extends View {

    final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    Reading data;

    Ring() {
      super(DashboardActivity.this);
      paint.setStyle(Paint.Style.STROKE);
      paint.setStrokeWidth(dp(3));
      paint.setStrokeCap(Paint.Cap.ROUND);
    }

    @Override
    protected void onDraw(Canvas canvas) {
      if (data == null) return;
      float r = Math.min(getWidth(), getHeight()) * .43f,
        cx = getWidth() / 2f,
        cy = getHeight() / 2f;
      paint.setColor(
        Color.parseColor(data.dark ? ORBIT_DARK_TRACK : ORBIT_LIGHT_TRACK)
      );
      canvas.drawCircle(cx, cy, r, paint);
      if (data.progress > 0) {
        paint.setColor(Color.parseColor(ORBIT_ACCENT));
        canvas.drawArc(
          cx - r,
          cy - r,
          cx + r,
          cy + r,
          -90,
          (float) (360 * Math.min(1, data.progress)),
          false,
          paint
        );
      }
    }
  }
}
