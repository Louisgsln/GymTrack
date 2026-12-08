package app.gymtrack.wear;

import android.content.Context;
import app.gymtrack.companions.Reading;
import com.google.android.gms.wearable.*;

public final class SnapshotListener extends WearableListenerService {

  static void store(Context context, DataItem item) {
    if (!Reading.PATH.equals(item.getUri().getPath())) return;
    String payload = DataMapItem.fromDataItem(item)
      .getDataMap()
      .getString(Reading.KEY);
    if (payload != null) context
      .getSharedPreferences(Reading.STORE, MODE_PRIVATE)
      .edit()
      .putString(Reading.KEY, payload)
      .apply();
  }

  @Override
  public void onDataChanged(DataEventBuffer events) {
    for (DataEvent e : events)
      if (e.getType() == DataEvent.TYPE_CHANGED) store(this, e.getDataItem());
  }
}
