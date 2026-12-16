package app.orbit.steps

import android.app.Activity
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Window
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat

/** Health Connect can open this screen before Cime has started or signed in. */
class StepsPrivacyActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        val dark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        val ink = getColor(if (dark) R.color.cime_givre else R.color.cime_nuit)
        val accent = getColor(if (dark) R.color.cime_glacier else R.color.cime_light_accent)
        val heading = ResourcesCompat.getFont(this, R.font.cime_manrope_bold)
        val body = ResourcesCompat.getFont(this, R.font.cime_dm_sans_regular)
        val padding = (20 * resources.displayMetrics.density).toInt()
        window.setBackgroundDrawable(GradientDrawable().apply {
            setColor(getColor(if (dark) R.color.cime_nuit else R.color.cime_givre))
            cornerRadius = padding.toFloat()
        })
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding, padding, padding)
        }
        content.addView(TextView(this).apply {
            setText(R.string.orbit_steps_privacy_title)
            typeface = heading
            setTextColor(accent)
            textSize = 21f
            setPadding(0, 0, 0, padding)
        })
        content.addView(TextView(this).apply {
            setText(R.string.orbit_steps_privacy_text)
            typeface = body
            setTextColor(ink)
            setLineSpacing(0f, 1.15f)
            textSize = 16f
            setPadding(0, 0, 0, padding)
        })
        content.addView(Button(this).apply {
            setText(android.R.string.ok)
            typeface = heading
            backgroundTintList = ColorStateList.valueOf(accent)
            setTextColor(if (dark) getColor(R.color.cime_nuit) else Color.WHITE)
            setOnClickListener { finish() }
        })
        setContentView(ScrollView(this).apply { addView(content) })
    }
}
