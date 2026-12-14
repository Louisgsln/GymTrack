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

        private const val ORBIT_LIGHT_BG = "#F0F5FF"
        private const val ORBIT_DARK_BG = "#09132D"
        private const val ORBIT_DARK_SURFACE = "#132042"
        private const val ORBIT_LIGHT_INK = "#09132D"
        private const val ORBIT_DARK_INK = "#F7F9FF"
        private const val ORBIT_LIGHT_MUTED = "#536280"
        private const val ORBIT_DARK_MUTED = "#AFBFDE"
        private const val ORBIT_ACCENT = "#204DF4"
        private const val ORBIT_DARK_ACCENT = "#8FB4FF"

        private fun draw(context: Context, manager: AppWidgetManager, id: Int, kind: String) {
            val preferences = context.getSharedPreferences(Reading.STORE, Context.MODE_PRIVATE)
            val reading = Reading.from(preferences.getString(Reading.KEY, null), kind)
            val views = RemoteViews(context.packageName, R.layout.gymtrack_widget)
            val ink = Color.parseColor(if (reading.dark) ORBIT_DARK_INK else ORBIT_LIGHT_INK)
            val muted = Color.parseColor(if (reading.dark) ORBIT_DARK_MUTED else ORBIT_LIGHT_MUTED)
            val accent = Color.parseColor(if (reading.dark) ORBIT_DARK_ACCENT else ORBIT_ACCENT)
            val background = Color.parseColor(if (reading.dark) ORBIT_DARK_BG else ORBIT_LIGHT_BG)
            val surface = Color.parseColor(if (reading.dark) ORBIT_DARK_SURFACE else ORBIT_LIGHT_BG)
            views.setInt(R.id.gym_root, "setBackgroundColor", background)
            views.setInt(R.id.gym_actions, "setBackgroundColor", surface)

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
            text(R.id.gym_title, reading.title, muted)
            text(R.id.gym_value, reading.value, ink)
            text(R.id.gym_detail, reading.detail, muted)
            views.setViewVisibility(R.id.gym_value, if (actions) View.GONE else View.VISIBLE)
            views.setViewVisibility(R.id.gym_detail, if (actions) View.GONE else View.VISIBLE)
            views.setViewVisibility(R.id.gym_actions, if (actions) View.VISIBLE else View.GONE)
            link(R.id.gym_root, when (kind) {
                "water" -> "water/add?ml=250"
                "streak" -> "train"
                else -> "diary"
            })
            if (actions) {
                listOf(
                    Triple(R.id.gym_food, if (reading.french) "Aliment" else "Food", "diary?action=quick-add"),
                    Triple(R.id.gym_scan, if (reading.french) "Scanner" else "Scan", "diary?action=barcode"),
                    Triple(R.id.gym_water, if (reading.french) "+250 ml" else "+250 ml", "water/add?ml=250"),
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
