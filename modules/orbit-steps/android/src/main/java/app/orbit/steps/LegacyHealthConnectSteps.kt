package app.orbit.steps

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.contract.ActivityResultContract
import androidx.annotation.RequiresApi
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.time.TimeRangeFilter
import expo.modules.kotlin.exception.CodedException
import java.time.LocalDate
import java.time.Period
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull

// Keep AndroidX Health Connect client references isolated from Android < 9 (API < 28).
@RequiresApi(28)
internal object LegacyHealthConnectSteps {
    private const val PROVIDER_PACKAGE = "com.google.android.apps.healthdata"
    private const val PLAY_STORE_MARKET_URI = "market://details?id=$PROVIDER_PACKAGE"
    private const val PLAY_STORE_WEB_URI =
        "https://play.google.com/store/apps/details?id=$PROVIDER_PACKAGE"

    val readStepsPermission: String = HealthPermission.getReadPermission(StepsRecord::class)
    val requiredPermissions: Set<String> = setOf(readStepsPermission)

    fun sdkStatus(context: Context): String = when (HealthConnectClient.getSdkStatus(context)) {
        HealthConnectClient.SDK_AVAILABLE -> "available"
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update"
        else -> "unavailable"
    }

    suspend fun hasPermission(context: Context): Boolean {
        val granted = try {
            withTimeoutOrNull(12_000L) {
                HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
            } ?: return false
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: SecurityException) {
            return false
        } catch (_: Exception) {
            return false
        }
        return readStepsPermission in granted
    }

    fun createPermissionContract(): ActivityResultContract<Set<String>, Set<String>> =
        PermissionController.createRequestPermissionResultContract()

    suspend fun read(context: Context, startDate: String, endDate: String): List<Map<String, Any>> {
        val start = LocalDate.parse(startDate)
        val end = LocalDate.parse(endDate)
        require(ChronoUnit.DAYS.between(start, end) in 0L..6L)
        val request = AggregateGroupByPeriodRequest(
            metrics = setOf(StepsRecord.COUNT_TOTAL),
            timeRangeFilter = TimeRangeFilter.between(
                start.atStartOfDay(),
                end.plusDays(1).atStartOfDay()
            ),
            timeRangeSlicer = Period.ofDays(1)
        )
        val buckets = try {
            val client = HealthConnectClient.getOrCreate(context)
            withTimeoutOrNull(12_000L) {
                client.aggregateGroupByPeriod(request)
            } ?: throw CodedException("ERR_STEPS_TIMEOUT", "Health Connect timed out.", null)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: SecurityException) {
            throw stepsPermissionError()
        } catch (error: CodedException) {
            throw error
        } catch (_: Exception) {
            throw CodedException("ERR_STEPS_READ", "Health Connect could not read steps.", null)
        }
        return buckets.mapNotNull { bucket ->
            val steps = bucket.result[StepsRecord.COUNT_TOTAL] ?: return@mapNotNull null
            val date = bucket.startTime.toLocalDate()
            if (date !in start..end) return@mapNotNull null
            mapOf("diaryDate" to date.toString(), "steps" to steps)
        }
    }

    fun settingsIntent(context: Context, availability: String): Intent? = when (availability) {
        "available" -> {
            val intent = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
            val target = context.packageManager.resolveActivity(intent, 0)
            target?.let { intent.setPackage(it.activityInfo.packageName) }
                ?: context.packageManager.getLaunchIntentForPackage(PROVIDER_PACKAGE)
        }
        "update" -> {
            val market = Intent(Intent.ACTION_VIEW, Uri.parse(PLAY_STORE_MARKET_URI))
            if (context.packageManager.resolveActivity(market, 0) != null) {
                market
            } else {
                playStoreFallbackIntent()
            }
        }
        else -> null
    }

    fun playStoreFallbackIntent(): Intent =
        Intent(Intent.ACTION_VIEW, Uri.parse(PLAY_STORE_WEB_URI))
}
