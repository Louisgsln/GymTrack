package app.orbit.steps

import android.content.Context
import android.health.connect.AggregateRecordsGroupedByPeriodResponse
import android.health.connect.AggregateRecordsRequest
import android.health.connect.HealthConnectException
import android.health.connect.HealthConnectManager
import android.health.connect.LocalTimeRangeFilter
import android.health.connect.datatypes.StepsRecord
import android.os.UserManager
import androidx.annotation.RequiresApi
import androidx.annotation.RequiresExtension
import androidx.core.os.asOutcomeReceiver
import expo.modules.kotlin.exception.CodedException
import java.time.LocalDate
import java.time.Period
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull

// Keep references to Health Connect out of the Expo module loaded on Android < 14.
@RequiresApi(34)
@RequiresExtension(extension = 34, version = 7)
internal object HealthConnectSteps {
    fun available(context: Context): Boolean =
        context.getSystemService(UserManager::class.java)?.isProfile == false &&
            context.getSystemService(HealthConnectManager::class.java) != null

    suspend fun read(context: Context, startDate: String, endDate: String): List<Map<String, Any>> {
        val start = LocalDate.parse(startDate)
        val end = LocalDate.parse(endDate)
        require(ChronoUnit.DAYS.between(start, end) in 0L..6L)
        val manager = requireNotNull(context.getSystemService(HealthConnectManager::class.java))
        // Aggregate across all sources with Health Connect's overlap handling. Periods
        // follow local calendar days, including 23- and 25-hour days.
        val range = LocalTimeRangeFilter.Builder()
            .setStartTime(start.atStartOfDay())
            .setEndTime(end.plusDays(1).atStartOfDay())
            .build()
        val metric = StepsRecord.STEPS_COUNT_TOTAL
        val request = AggregateRecordsRequest.Builder<Long>(range).addAggregationType(metric).build()
        val buckets = try {
            withTimeoutOrNull(12_000L) {
                suspendCancellableCoroutine<List<AggregateRecordsGroupedByPeriodResponse<Long>>> {
                    manager.aggregateGroupByPeriod(
                        request, Period.ofDays(1), context.mainExecutor, it.asOutcomeReceiver()
                    )
                }
            } ?: throw CodedException("ERR_STEPS_TIMEOUT", "Health Connect timed out.", null)
        } catch (_: SecurityException) {
            throw stepsPermissionError()
        } catch (error: HealthConnectException) {
            if (error.errorCode == HealthConnectException.ERROR_SECURITY) throw stepsPermissionError()
            throw CodedException("ERR_STEPS_READ", "Health Connect could not read steps.", null)
        }
        return buckets.mapNotNull { bucket ->
            val steps = bucket.get(metric) ?: return@mapNotNull null
            val date = bucket.startTime.toLocalDate()
            if (date !in start..end) return@mapNotNull null
            mapOf("diaryDate" to date.toString(), "steps" to steps)
        }
    }
}
