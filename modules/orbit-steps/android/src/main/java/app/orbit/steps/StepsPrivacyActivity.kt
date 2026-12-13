package app.orbit.steps

import android.app.Activity
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Health Connect can open this screen before Orbit has started or signed in. */
class StepsPrivacyActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val padding = (20 * resources.displayMetrics.density).toInt()
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding, padding, padding)
        }
        content.addView(TextView(this).apply {
            setText(R.string.orbit_steps_privacy_title)
            textSize = 21f
            setPadding(0, 0, 0, padding)
        })
        content.addView(TextView(this).apply {
            setText(R.string.orbit_steps_privacy_text)
            textSize = 16f
            setPadding(0, 0, 0, padding)
        })
        content.addView(Button(this).apply {
            setText(android.R.string.ok)
            setOnClickListener { finish() }
        })
        setContentView(ScrollView(this).apply { addView(content) })
    }
}
