package app.gymtrack.wear;

import android.app.Activity;
import android.graphics.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import app.gymtrack.companions.Reading;
import com.google.android.gms.wearable.Wearable;

public final class DashboardActivity extends Activity {

  private final Handler handler = new Handler(Looper.getMainLooper());
  private final String[] kinds = { "train", "energy", "water", "steps" };
  private final Runnable tick = new Runnable() {
    public void run() {
      render();
      handler.postDelayed(this, 1000);
    }
  };
  private FrameLayout root;
  private TextView title, value, detail;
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
    title = text(stack, 13, false);
    value = text(stack, 27, true);
    detail = text(stack, 11, false);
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

  private TextView text(LinearLayout p, int size, boolean numeric) {
    TextView t = new TextView(this);
    t.setGravity(Gravity.CENTER);
    t.setTextSize(size);
    t.setMaxLines(numeric ? 1 : 2);
    t.setTypeface(
      getResources().getFont(
        numeric
          ? R.font.ibm_plex_mono_semibold
          : R.font.instrument_sans_semibold
      )
    );
    p.addView(t);
    return t;
  }

  private void render() {
    Reading r = Reading.from(
      getSharedPreferences(Reading.STORE, MODE_PRIVATE).getString(
        Reading.KEY,
        null
      ),
      kinds[page]
    );
    int ink = Color.parseColor(r.dark ? "#F1F1E9" : "#283331");
    root.setBackgroundColor(Color.parseColor(r.dark ? "#222B2B" : "#F5F4F0"));
    title.setText(r.title);
    value.setText(r.value);
    detail.setText(r.detail);
    title.setTextColor(ink);
    value.setTextColor(ink);
    detail.setTextColor(ink);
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
      float r = Math.min(getWidth(), getHeight()) * .41f,
        cx = getWidth() / 2f,
        cy = getHeight() / 2f;
      paint.setColor(Color.parseColor(data.dark ? "#46534F" : "#DDE2DD"));
      canvas.drawCircle(cx, cy, r, paint);
      if (data.progress > 0) {
        paint.setColor(Color.parseColor(data.dark ? "#A6CAC6" : "#285B5F"));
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
