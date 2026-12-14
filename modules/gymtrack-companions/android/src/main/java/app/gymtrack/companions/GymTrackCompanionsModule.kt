package app.gymtrack.companions

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GymTrackCompanionsModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("GymTrackCompanions")

        AsyncFunction("publish") { payload: String, promise: Promise ->
            val context = appContext.reactContext?.applicationContext
            if (context == null) {
                promise.reject("NO_CONTEXT", "Orbit is not active", null)
                return@AsyncFunction
            }

            context.getSharedPreferences(Reading.STORE, Context.MODE_PRIVATE)
                .edit().putString(Reading.KEY, payload).apply()
            GymWidget.refresh(context)

            val availability = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
            if (availability != ConnectionResult.SUCCESS) {
                promise.resolve()
                return@AsyncFunction
            }

            val request = PutDataMapRequest.create(Reading.PATH)
            request.dataMap.putString(Reading.KEY, payload)
            Wearable.getDataClient(context)
                .putDataItem(request.asPutDataRequest().setUrgent())
                .addOnSuccessListener { promise.resolve() }
                .addOnFailureListener { error -> promise.reject("WEAR_DELIVERY", error.message, error) }
            Unit
        }

        AsyncFunction("clearSnapshot") { promise: Promise ->
            val context = appContext.reactContext?.applicationContext
            if (context == null) {
                promise.resolve()
                return@AsyncFunction
            }

            context.getSharedPreferences(Reading.STORE, Context.MODE_PRIVATE)
                .edit().remove(Reading.KEY).apply()
            GymWidget.refresh(context)

            val availability = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
            if (availability != ConnectionResult.SUCCESS) {
                promise.resolve()
                return@AsyncFunction
            }

            val request = PutDataMapRequest.create(Reading.PATH)
            request.dataMap.putString(Reading.KEY, "")
            Wearable.getDataClient(context)
                .putDataItem(request.asPutDataRequest().setUrgent())
                .addOnSuccessListener { promise.resolve() }
                .addOnFailureListener { promise.resolve() }
            Unit
        }
    }
}
