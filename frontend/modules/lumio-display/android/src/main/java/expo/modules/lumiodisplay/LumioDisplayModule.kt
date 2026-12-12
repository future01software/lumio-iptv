package expo.modules.lumiodisplay

import android.os.Build
import android.view.Display
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Auto frame rate (Settings > Otomatik kare eşitleme, Android TV): while a video plays,
 * ask the TV for the display mode whose refresh rate matches the video's frame rate
 * (25 fps -> 50 Hz, 24 -> 24 Hz, 30 -> 60 Hz), at the current resolution, so motion
 * doesn't judder. Resetting hands the choice back to the system.
 */
class LumioDisplayModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LumioDisplay")

    /** Returns the refresh rate switched to, or 0 when no mode fits. */
    Function("setFrameRate") { fps: Double ->
      val activity = appContext.currentActivity ?: return@Function 0.0
      if (fps <= 0) return@Function 0.0
      @Suppress("DEPRECATION")
      val display: Display =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display ?: activity.windowManager.defaultDisplay
        else activity.windowManager.defaultDisplay
      val current = display.mode
      val sameSize = display.supportedModes.filter {
        it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight
      }
      // Exact match first (24 -> 24 Hz), then whole multiples (25 -> 50 Hz, 30 -> 60 Hz).
      fun fits(rate: Float): Int? {
        val ratio = rate / fps
        val whole = ratio.roundToInt()
        return if (whole in 1..4 && abs(ratio - whole) < 0.01) whole else null
      }
      val best = sameSize
        .mapNotNull { mode -> fits(mode.refreshRate)?.let { mode to it } }
        .minByOrNull { it.second }
        ?.first
        ?: return@Function 0.0
      activity.runOnUiThread {
        val params = activity.window.attributes
        if (params.preferredDisplayModeId != best.modeId) {
          params.preferredDisplayModeId = best.modeId
          activity.window.attributes = params
        }
      }
      best.refreshRate.toDouble()
    }

    Function("reset") {
      val activity = appContext.currentActivity ?: return@Function null
      activity.runOnUiThread {
        val params = activity.window.attributes
        if (params.preferredDisplayModeId != 0) {
          params.preferredDisplayModeId = 0
          activity.window.attributes = params
        }
      }
      null
    }
  }
}
