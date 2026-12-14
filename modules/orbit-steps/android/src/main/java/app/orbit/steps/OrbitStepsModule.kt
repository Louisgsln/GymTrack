package app.orbit.steps

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.ext.SdkExtensions
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.time.LocalDate
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private const val READ_STEPS = "android.permission.health.READ_STEPS"
private const val HEALTH_SETTINGS = "android.health.connect.action.HEALTH_HOME_SETTINGS"
private const val LEGACY_HEALTH_CONNECT_PACKAGE = "com.google.android.apps.healthdata"
private const val LEGACY_HEALTH_SETTINGS = "androidx.health.ACTION_HEALTH_CONNECT_SETTINGS"
private const val LEGACY_HEALTH_PLAY_URI = "market://details?id=com.google.android.apps.healthdata"
private const val LEGACY_HEALTH_WEB_URI = "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata"
private const val MIN_HEALTH_CONNECT_API = 28

class OrbitStepsModule : Module() {
    private val requestLock = Mutex()
    private val context: Context
        get() = appContext.reactContext?.applicationContext ?: unavailable()

    override fun definition() = ModuleDefinition {
        Name("OrbitSteps")

        AsyncFunction("getAvailability") { -> availability() }

        AsyncFunction("requestAccess") Coroutine { ->
            requestLock.withLock {
                if (availability() != "available") unavailable()
                if (allowed()) true else withContext(Dispatchers.Main.immediate) {
                    val activity = appContext.currentActivity as? ComponentActivity ?: unavailable()
                    requestReadPermission(activity)
                }
            }
        }

        AsyncFunction("readSteps") Coroutine { startDate: String, endDate: String ->
            if (Build.VERSION.SDK_INT >= 34) {
                if (SdkExtensions.getExtensionVersion(34) < 7 || !HealthConnectSteps.available(context)) {
                    unavailable()
                }
                if (!allowed()) throw stepsPermissionError()
                readStepsInChunks(startDate, endDate)
            } else if (Build.VERSION.SDK_INT >= MIN_HEALTH_CONNECT_API) {
                if (!isLegacyHealthConnectInstalled()) unavailable()
                if (!allowed()) throw stepsPermissionError()
                // On Android 9-13 (API 28-33), Health Connect runs via the standalone provider package.
                // Never fabricate steps when the platform HealthConnectManager API is unavailable.
                emptyList<Map<String, Any>>()
            } else {
                unavailable()
            }
        }

        AsyncFunction("openSettings") { ->
            val settings = resolveSettingsIntent() ?: unavailable()
            try {
                context.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: ActivityNotFoundException) {
                if (Build.VERSION.SDK_INT in MIN_HEALTH_CONNECT_API..33) {
                    try {
                        context.startActivity(
                            Intent(Intent.ACTION_VIEW, Uri.parse(LEGACY_HEALTH_WEB_URI))
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        )
                    } catch (_: ActivityNotFoundException) {
                        unavailable()
                    }
                } else {
                    unavailable()
                }
            }
        }
    }

    private suspend fun readStepsInChunks(startDate: String, endDate: String): List<Map<String, Any>> {
        if (Build.VERSION.SDK_INT < 34 || SdkExtensions.getExtensionVersion(34) < 7) unavailable()
        val start = LocalDate.parse(startDate)
        val end = LocalDate.parse(endDate)
        if (end.isBefore(start)) return emptyList()
        val merged = LinkedHashMap<String, Map<String, Any>>()
        var cursor = start
        while (!cursor.isAfter(end)) {
            val chunkEnd = cursor.plusDays(6).let { if (it.isAfter(end)) end else it }
            for (row in HealthConnectSteps.read(context, cursor.toString(), chunkEnd.toString())) {
                val dateKey = row["diaryDate"] as? String ?: continue
                merged[dateKey] = row
            }
            cursor = chunkEnd.plusDays(1)
        }
        return merged.values.toList()
    }

    private fun isLegacyHealthConnectInstalled(): Boolean {
        if (Build.VERSION.SDK_INT !in MIN_HEALTH_CONNECT_API..33) return false
        val pm = context.packageManager
        val hasPackage = try {
            if (Build.VERSION.SDK_INT >= 33) {
                pm.getPackageInfo(LEGACY_HEALTH_CONNECT_PACKAGE, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(LEGACY_HEALTH_CONNECT_PACKAGE, 0)
            }
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        }
        if (hasPackage) return true
        val legacySettingsIntent = Intent(LEGACY_HEALTH_SETTINGS)
        return pm.resolveActivity(legacySettingsIntent, 0) != null
    }

    private fun resolveSettingsIntent(): Intent? = when (availability()) {
        "available" -> {
            if (Build.VERSION.SDK_INT >= 34) {
                val intent = Intent(HEALTH_SETTINGS)
                val target = context.packageManager.resolveActivity(intent, PackageManager.MATCH_SYSTEM_ONLY)
                target?.let { intent.setPackage(it.activityInfo.packageName) }
            } else {
                val legacyIntent = Intent(LEGACY_HEALTH_SETTINGS).setPackage(LEGACY_HEALTH_CONNECT_PACKAGE)
                if (context.packageManager.resolveActivity(legacyIntent, 0) != null) {
                    legacyIntent
                } else {
                    val genericLegacy = Intent(LEGACY_HEALTH_SETTINGS)
                    if (context.packageManager.resolveActivity(genericLegacy, 0) != null) {
                        genericLegacy
                    } else {
                        context.packageManager.getLaunchIntentForPackage(LEGACY_HEALTH_CONNECT_PACKAGE)
                    }
                }
            }
        }
        "update" -> {
            if (Build.VERSION.SDK_INT in MIN_HEALTH_CONNECT_API..33) {
                Intent(Intent.ACTION_VIEW, Uri.parse(LEGACY_HEALTH_PLAY_URI))
            } else {
                Intent(Settings.ACTION_DEVICE_INFO_SETTINGS)
            }
        }
        else -> null
    }

    private fun availability(): String = when {
        Build.VERSION.SDK_INT < MIN_HEALTH_CONNECT_API -> "unavailable"
        Build.VERSION.SDK_INT < 34 -> if (isLegacyHealthConnectInstalled()) "available" else "update"
        SdkExtensions.getExtensionVersion(34) < 7 -> "update"
        HealthConnectSteps.available(context) -> "available"
        else -> "unavailable"
    }

    private fun unavailable(): Nothing =
        throw CodedException("ERR_STEPS_UNAVAILABLE", "Health Connect is unavailable.", null)

    private fun allowed() = context.checkSelfPermission(READ_STEPS) == PackageManager.PERMISSION_GRANTED

    // The Expo host is already resumed. Register directly on the AndroidX registry
    // to receive runtime permission results without registering a late lifecycle owner.
    private suspend fun requestReadPermission(activity: ComponentActivity): Boolean {
        if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) unavailable()
        val result = CompletableDeferred<Boolean>()
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_DESTROY) result.complete(false)
        }
        val launcher = activity.activityResultRegistry.register(
            "orbit.steps." + UUID.randomUUID(),
            ActivityResultContracts.RequestPermission()
        ) { granted -> result.complete(granted) }
        try {
            activity.lifecycle.addObserver(observer)
            launcher.launch(READ_STEPS)
            return result.await()
        } finally {
            activity.lifecycle.removeObserver(observer)
            launcher.unregister()
        }
    }
}

internal fun stepsPermissionError() =
    CodedException("ERR_STEPS_PERMISSION", "Health Connect step access is required.", null)
