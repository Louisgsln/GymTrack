package app.gymtrack.companions

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

abstract class GymWidget(private val kind: String) : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { draw(context, manager, it, kind) }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context, manager: AppWidgetManager, id: Int, options: Bundle
    ) {
        draw(context, manager, id, kind)
    }

    companion object {
        private val providers = mapOf(
            EnergyWidget::class.java to "energy",
            WaterWidget::class.java to "water",
            StreakWidget::class.java to "streak",
            ActionsWidget::class.java to "actions"
        )

        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            providers.forEach { (provider, kind) ->
                manager.getAppWidgetIds(ComponentName(context, provider)).forEach { id ->
                    draw(context, manager, id, kind)
                }
            }
        }

        private fun draw(context: Context, manager: AppWidgetManager, id: Int, kind: String) {
            val preferences = context.getSharedPreferences(Reading.STORE, Context.MODE_PRIVATE)
            val reading = Reading.from(preferences.getString(Reading.KEY, null), kind)
            val views = RemoteViews(context.packageName, R.layout.gymtrack_widget)
            val ink = Color.parseColor(if (reading.dark) "#F1F1E9" else "#283331")
            val accent = Color.parseColor(if (reading.dark) "#A6CAC6" else "#285B5F")
            val background = if (reading.dark) R.drawable.gymtrack_slate else R.drawable.gymtrack_ivory
            views.setInt(R.id.gym_root, "setBackgroundResource", background)

            fun text(view: Int, label: String, color: Int) {
                views.setTextViewText(view, label)
                views.setTextColor(view, color)
            }
            fun link(view: Int, route: String) {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("gymtrack://" + route))
                    .setPackage(context.packageName)
                val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
                views.setOnClickPendingIntent(view, PendingIntent.getActivity(context, id * 31 + view, intent, flags))
            }

            val actions = kind == "actions"
            text(R.id.gym_title, reading.title, ink)
            text(R.id.gym_value, reading.value, ink)
            text(R.id.gym_detail, reading.detail, ink)
            views.setViewVisibility(R.id.gym_value, if (actions) View.GONE else View.VISIBLE)
            views.setViewVisibility(R.id.gym_detail, if (actions) View.GONE else View.VISIBLE)
            views.setViewVisibility(R.id.gym_actions, if (actions) View.VISIBLE else View.GONE)
            link(R.id.gym_root, when (kind) {
                "water" -> "today?action=log-water"
                "streak" -> "train"
                else -> "diary"
            })
            if (actions) {
                listOf(
                    Triple(R.id.gym_food, if (reading.french) "Aliment" else "Food", "diary?action=quick-add"),
                    Triple(R.id.gym_scan, if (reading.french) "Scanner" else "Scan", "diary?action=barcode"),
                    Triple(R.id.gym_water, if (reading.french) "Eau" else "Water", "today?action=log-water"),
                    Triple(R.id.gym_train, if (reading.french) "Séance" else "Train", "train")
                ).forEach { (view, label, route) ->
                    text(view, label, accent)
                    link(view, route)
                }
            }
            manager.updateAppWidget(id, views)
        }
    }
}

class EnergyWidget : GymWidget("energy")
class WaterWidget : GymWidget("water")
class StreakWidget : GymWidget("streak")
class ActionsWidget : GymWidget("actions")
