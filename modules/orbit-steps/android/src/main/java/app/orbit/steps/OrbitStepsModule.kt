package app.orbit.steps

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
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
import java.util.UUID
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private const val READ_STEPS = "android.permission.health.READ_STEPS"
private const val HEALTH_SETTINGS = "android.health.connect.action.HEALTH_HOME_SETTINGS"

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
            if (Build.VERSION.SDK_INT < 34 || SdkExtensions.getExtensionVersion(34) < 7 ||
                !HealthConnectSteps.available(context)
            ) unavailable()
            if (!allowed()) throw stepsPermissionError()
            HealthConnectSteps.read(context, startDate, endDate)
        }

        AsyncFunction("openSettings") { ->
            val settings = when (availability()) {
                "available" -> {
                    val intent = Intent(HEALTH_SETTINGS)
                    val target = context.packageManager.resolveActivity(intent, PackageManager.MATCH_SYSTEM_ONLY)
                        ?: unavailable()
                    intent.setPackage(target.activityInfo.packageName)
                }
                "update" -> Intent(Settings.ACTION_DEVICE_INFO_SETTINGS)
                else -> unavailable()
            }
            try {
                context.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: ActivityNotFoundException) {
                unavailable()
            }
        }
    }

    private fun availability(): String = when {
        Build.VERSION.SDK_INT < 34 -> "unavailable"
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
