package app.gymtrack.companions;

import java.text.SimpleDateFormat;
import java.time.Instant;
import java.util.Date;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

public final class Reading {

  public static final String STORE = "GymTrackCompanions",
    KEY = "snapshot",
    PATH = "/gymtrack/snapshot";
  public final String title, value, detail;
  public final boolean dark, french;
  public final double progress;

  private Reading(
    String t,
    String v,
    String d,
    double p,
    boolean dark,
    boolean fr
  ) {
    title = t;
    value = v;
    detail = d;
    progress = p;
    this.dark = dark;
    french = fr;
  }

  private static JSONObject child(JSONObject obj, String key) {
    JSONObject v = obj.optJSONObject(key);
    return v == null ? new JSONObject() : v;
  }

  public static Reading from(String raw, String kind) {
    JSONObject data;
    try {
      data = new JSONObject(raw == null ? "{}" : raw);
    } catch (JSONException ex) {
      data = new JSONObject();
    }
    boolean dark = data.optBoolean("dark"),
      fr = data
        .optString("locale", Locale.getDefault().getLanguage())
        .equals("fr");
    JSONObject watch = child(data, "watch"),
      sets = child(watch, "activeWorkout");
    String title;
    switch (kind) {
      case "energy":
        title = "Nutrition";
        break;
      case "water":
        title = fr ? "Hydratation" : "Hydration";
        break;
      case "steps":
        title = fr ? "Activité" : "Activity";
        break;
      case "streak":
        title = fr ? "Régularité" : "Consistency";
        break;
      case "actions":
        title = fr ? "Actions rapides" : "Quick actions";
        break;
      default:
        title = fr ? "Séance" : "Workout";
    }
    String value = "—",
      detail = fr ? "Ouvrir GymTrack" : "Open GymTrack";
    double p = -1;
    String today = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(
      new Date()
    );
    if (today.equals(watch.optString("diaryDate"))) {
      JSONObject source;
      int total, goal;
      switch (kind) {
        case "water":
          source = child(watch, "hydration");
          total = source.optInt("consumedMl");
          goal = source.optInt("goalMl");
          value = String.valueOf(total);
          detail = goal > 0 ? "ml / " + goal : "ml";
          p = goal > 0 ? (double) total / goal : -1;
          break;
        case "energy":
          source = child(watch, "nutrition");
          total = source.optInt("consumedCalories");
          goal = source.optInt("targetCalories");
          value = String.valueOf(total);
          detail = "kcal · P " + source.optInt("consumedProteinG") + " g";
          p = goal > 0 ? (double) total / goal : -1;
          break;
        case "steps":
          source = child(watch, "activity");
          value = String.valueOf(source.optInt("steps"));
          detail =
            source.optInt("activeMinutes") +
            " min · " +
            source.optInt("deduplicatedExerciseCalories") +
            " kcal";
          break;
        case "streak":
          source = child(child(data, "widgets"), "WORKOUT_STREAK");
          value = String.valueOf(source.optInt("currentTrainingStreakDays"));
          detail = fr ? "jours de séance" : "workout days";
          break;
        case "train":
          if (sets.length() == 0) {
            detail = fr ? "Aucune séance" : "No active workout";
            break;
          }
          int done = sets.optInt("completedSets"),
            all = sets.optInt("totalSets");
          p = all > 0 ? (double) done / all : -1;
          value = done + " / " + all;
          detail = sets.optString("title");
          String until = child(sets, "restTimer").optString("endsAt");
          try {
            long sec =
              (Instant.parse(until).toEpochMilli() -
                System.currentTimeMillis() +
                999) /
              1000;
            if (sec > 0) {
              value = String.format(
                Locale.ROOT,
                "%02d:%02d",
                sec / 60,
                sec % 60
              );
              title = fr ? "Repos" : "Rest";
            }
          } catch (java.time.format.DateTimeParseException ignored) {}
          break;
        default:
          break;
      }
    }
    return new Reading(title, value, detail, p, dark, fr);
  }
}
