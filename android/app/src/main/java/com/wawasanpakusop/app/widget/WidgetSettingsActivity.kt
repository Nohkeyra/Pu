package com.wawasanpakusop.app.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.content.res.ColorStateList
import android.os.Bundle
import android.view.View
import android.widget.CheckBox
import android.widget.Switch
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.wawasanpakusop.app.R
import com.wawasanpakusop.app.widgets.SecondLine
import com.wawasanpakusop.app.widgets.WidgetKind
import com.wawasanpakusop.app.widgets.WidgetLook
import com.wawasanpakusop.app.widgets.WidgetLookStore
import com.wawasanpakusop.app.widgets.WidgetStyle

/**
 * Settings for one home-screen widget, opened from Android's "Customize"
 * (long-press the widget, then the pencil). The launcher passes the widget's id.
 *
 * Every choice is saved and the widget redrawn at once, so the widget above the sheet
 * shows the result; "Batal", Back or a tap outside puts the old look back.
 * Display choices only: nothing here talks to the server, so no fingerprint is asked.
 */
class WidgetSettingsActivity : Activity() {

    private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID
    private lateinit var kind: WidgetKind
    private lateinit var original: WidgetLook
    private lateinit var look: WidgetLook
    private var saved = false

    private lateinit var opacityViews: Map<Int, TextView>
    private lateinit var lineViews: Map<SecondLine, TextView>
    private lateinit var styleViews: Map<WidgetStyle, TextView>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        appWidgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            ?: AppWidgetManager.INVALID_APPWIDGET_ID
        // If a launcher shows this while the widget is being added, "back" without saving
        // must not leave a half-set widget: the default result is "cancelled".
        setResult(Activity.RESULT_CANCELED, resultIntent())

        // Only our own placed widgets; any other id (or a call from another app) closes at once.
        val found = WidgetLookStore.kindOf(this, appWidgetId)
        if (found == null) {
            finish()
            return
        }
        kind = found
        original = WidgetLookStore.get(this, appWidgetId, kind)
        look = original

        setContentView(R.layout.activity_widget_settings)
        findViewById<TextView>(R.id.popup_header_title).text = "Tetapan widget"
        findViewById<TextView>(R.id.popup_header_subtitle).text = when (kind) {
            WidgetKind.UPCOMING -> "Order! Order!"
            WidgetKind.PRICING -> "Set Price"
            WidgetKind.RESPOND -> "Respond"
        }

        opacityViews = mapOf(
            100 to findViewById<TextView>(R.id.opacity_100),
            85 to findViewById<TextView>(R.id.opacity_85),
            70 to findViewById<TextView>(R.id.opacity_70)
        )
        lineViews = mapOf(
            SecondLine.PLACE to findViewById<TextView>(R.id.line_place),
            SecondLine.MENU to findViewById<TextView>(R.id.line_menu),
            SecondLine.COMPANY to findViewById<TextView>(R.id.line_company)
        )
        styleViews = mapOf(
            WidgetStyle.SOLID to findViewById<TextView>(R.id.style_solid),
            WidgetStyle.GLASS to findViewById<TextView>(R.id.style_glass)
        )
        styleViews.forEach { (style, view) -> view.setOnClickListener { change(look.copy(style = style)) } }
        opacityViews.forEach { (value, view) -> view.setOnClickListener { change(look.copy(opacity = value)) } }
        lineViews.forEach { (line, view) -> view.setOnClickListener { change(look.copy(secondLine = line)) } }

        val hasLines = WidgetLook.hasLineOptions(kind)
        findViewById<View>(R.id.line_section).visibility = if (hasLines) View.VISIBLE else View.GONE
        findViewById<View>(R.id.pricing_note).visibility = if (hasLines) View.GONE else View.VISIBLE

        val gold = ContextCompat.getColor(this, R.color.widget_dark_gold)
        val muted = ContextCompat.getColor(this, R.color.widget_dark_muted)
        val raised = ContextCompat.getColor(this, R.color.widget_dark_border)
        val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
        val timeSwitch = findViewById<Switch>(R.id.time_switch)
        timeSwitch.thumbTintList = ColorStateList(states, intArrayOf(gold, muted))
        timeSwitch.trackTintList = ColorStateList(states, intArrayOf(ContextCompat.getColor(this, R.color.popup_option_selected), raised))
        timeSwitch.isChecked = look.showTime
        timeSwitch.setOnCheckedChangeListener { _, checked -> change(look.copy(showTime = checked)) }
        findViewById<View>(R.id.time_row).setOnClickListener { timeSwitch.toggle() }

        findViewById<CheckBox>(R.id.apply_all).buttonTintList = ColorStateList(states, intArrayOf(gold, muted))

        findViewById<View>(R.id.settings_cancel).setOnClickListener { finish() }
        findViewById<View>(R.id.settings_root).setOnClickListener { finish() }
        findViewById<View>(R.id.settings_save).setOnClickListener { save() }

        render()
    }

    private fun change(next: WidgetLook) {
        if (next == look) return
        look = next
        WidgetLookStore.save(this, appWidgetId, look)
        WidgetLookStore.repaint(this, appWidgetId, kind)
        render()
    }

    private fun render() {
        val opacity = WidgetLook.coerceOpacity(look.opacity)
        opacityViews.forEach { (value, view) -> view.isSelected = value == opacity }
        lineViews.forEach { (line, view) -> view.isSelected = line == look.secondLine }
        styleViews.forEach { (style, view) -> view.isSelected = style == look.style }
        findViewById<View>(R.id.opacity_section).visibility = if (look.isGlass) View.GONE else View.VISIBLE
    }

    private fun save() {
        WidgetLookStore.save(this, appWidgetId, look)
        WidgetLookStore.repaint(this, appWidgetId, kind)
        if (findViewById<CheckBox>(R.id.apply_all).isChecked) {
            // Same style and opacity on every placed widget; their other choices stay their own.
            for ((id, otherKind) in WidgetLookStore.allWidgets(this)) {
                if (id == appWidgetId) continue
                val other = WidgetLookStore.get(this, id, otherKind)
                WidgetLookStore.save(this, id, other.copy(opacity = look.opacity, style = look.style))
                WidgetLookStore.repaint(this, id, otherKind)
            }
        }
        saved = true
        setResult(Activity.RESULT_OK, resultIntent())
        finish()
    }

    override fun onDestroy() {
        // Leaving without "Simpan" (Batal, Back, tap outside, Home) puts the old look back.
        if (isFinishing && ::original.isInitialized && !saved && look != original) {
            WidgetLookStore.save(this, appWidgetId, original)
            WidgetLookStore.repaint(this, appWidgetId, kind)
        }
        super.onDestroy()
    }

    private fun resultIntent() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
}
