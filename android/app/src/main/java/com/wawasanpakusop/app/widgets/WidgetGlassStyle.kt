package com.wawasanpakusop.app.widgets

import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.wawasanpakusop.app.R

// Bold Heritage palette from tokens/colors.css (.dark), fixed for the home screen.
// Type scale for both widgets: 16 / 14 / 12 sp (11 sp only for the date label).
internal val widgetText = ColorProvider(Color(0xFFFFF8EC))
internal val widgetMuted = ColorProvider(Color(0xFFC1B7B1))
internal val widgetGold = ColorProvider(Color(0xFFFFB02E))
internal val widgetLate = ColorProvider(Color(0xFFFF7A5C))
internal val widgetAmberText = ColorProvider(Color(0xFF211A19))

/** Widgets narrower than this use the 2x2 layout. */
internal val COMPACT_WIDTH: Dp = 200.dp

/** Below this width the header uses the short title ("Order!", "Harga"). 3 cells on a 5-column grid is about 220dp. */
internal val SHORT_TITLE_WIDTH: Dp = 260.dp

internal val HEADER_HEIGHT: Dp = 48.dp

/** The look of the widget being drawn; each widget provides its own from WidgetLookStore. */
internal val LocalWidgetLook = staticCompositionLocalOf { WidgetLook.defaults(WidgetKind.UPCOMING) }

/** Outer shell for the chosen opacity (the header on top of it always stays solid). */
@DrawableRes
internal fun shellBackground(look: WidgetLook): Int = if (look.isGlass) R.drawable.widget_glass_style_shell else when (WidgetLook.coerceOpacity(look.opacity)) {
    85 -> R.drawable.widget_glass_background_85
    70 -> R.drawable.widget_glass_background_70
    else -> R.drawable.widget_glass_background
}

/** List panel for the chosen opacity; [late] edges it in the late colour. */
@DrawableRes
internal fun panelBackground(look: WidgetLook, late: Boolean = false): Int = if (look.isGlass) {
    if (late) R.drawable.widget_glass_style_panel_late else R.drawable.widget_glass_style_panel
} else when (WidgetLook.coerceOpacity(look.opacity)) {
    85 -> if (late) R.drawable.widget_panel_background_late_85 else R.drawable.widget_panel_background_85
    70 -> if (late) R.drawable.widget_panel_background_late_70 else R.drawable.widget_panel_background_70
    else -> if (late) R.drawable.widget_panel_background_late else R.drawable.widget_panel_background
}

/**
 * Outer shell. The glass texture is a tiled image, which does not follow rounded corners by itself,
 * so the shell is clipped to its corners (Android 12 and later; older phones show square texture corners).
 */
internal fun GlanceModifier.widgetShell(look: WidgetLook): GlanceModifier =
    this.background(ImageProvider(shellBackground(look))).cornerRadius(24.dp)

/** List panel, clipped like the shell; [late] edges it in the late colour. */
internal fun GlanceModifier.widgetPanel(look: WidgetLook, late: Boolean = false): GlanceModifier =
    this.background(ImageProvider(panelBackground(look, late))).cornerRadius(12.dp)

// Header colours: gold bar with espresso text (Noh's pick, Dec 2026).
private val headerInk = ColorProvider(Color(0xFF211A19))
private val headerSubInk = ColorProvider(Color(0xFF5A3E1E))

/**
 * Gold header with the restaurant badge, the title and the refresh button.
 * The line under the title only appears when something needs attention
 * (loading, old data, never synced, signed out); a fresh widget shows the title alone.
 */
@Composable
internal fun GlassWidgetHeader(
    title: String,
    lastSuccessAt: Long,
    refresh: Action,
    isAuthExpired: Boolean = false,
    isRefreshing: Boolean = false,
    count: Int? = null
) {
    val width = LocalSize.current.width
    val compact = width < COMPACT_WIDTH
    val freshness = WidgetFreshness.from(lastSuccessAt)
    val subtitle: String? = when {
        isRefreshing -> "Memuat…"
        isAuthExpired -> "Sesi tamat"
        !freshness.hasSuccessfulSync || freshness.isStale -> freshness.compactLabel
        else -> null
    }
    val headerWidth = width - 24.dp
    val patternWidth = if (headerWidth < 200.dp) headerWidth else 200.dp

    Column(modifier = GlanceModifier.fillMaxWidth()) {
        Box(
            modifier = GlanceModifier.fillMaxWidth().height(HEADER_HEIGHT)
                .background(ImageProvider(R.drawable.widget_header_background)),
            contentAlignment = Alignment.CenterEnd
        ) {
            // Batik pattern in a darker gold, faded on the reading side (baked into the image).
            Image(
                provider = ImageProvider(R.drawable.widget_header_batik),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = GlanceModifier.width(patternWidth).height(HEADER_HEIGHT)
            )
            Row(
                modifier = GlanceModifier.fillMaxSize().padding(start = 6.dp, end = 6.dp),
                verticalAlignment = Alignment.Vertical.CenterVertically
            ) {
                // On a 2-cell widget there is no room for the badge next to the title and refresh button.
                if (!compact) {
                    Image(
                        provider = ImageProvider(R.drawable.widget_header_logo),
                        contentDescription = "Restoran Wawasan",
                        contentScale = ContentScale.Fit,
                        modifier = GlanceModifier.width(40.dp).height(40.dp)
                    )
                }
                Spacer(modifier = GlanceModifier.width(6.dp))
                Column(
                    modifier = GlanceModifier.defaultWeight(),
                    verticalAlignment = Alignment.Vertical.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.Vertical.CenterVertically) {
                        Text(
                            text = title,
                            maxLines = 1,
                            style = TextStyle(
                                color = headerInk,
                                fontSize = if (compact || subtitle != null) 14.sp else 16.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                        // Respond only: how many orders wait. No room for it on a 2-cell widget.
                        if (count != null && count > 0 && !compact) {
                            Spacer(modifier = GlanceModifier.width(6.dp))
                            Box(
                                modifier = GlanceModifier.height(20.dp)
                                    .background(ImageProvider(R.drawable.widget_count_pill))
                                    .padding(horizontal = 7.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = if (count > 99) "99+" else count.toString(),
                                    maxLines = 1,
                                    style = TextStyle(color = widgetGold, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                )
                            }
                        }
                    }
                    if (subtitle != null) {
                        Text(
                            text = subtitle,
                            maxLines = 1,
                            style = TextStyle(color = headerSubInk, fontSize = 12.sp)
                        )
                    }
                }
                Box(
                    modifier = GlanceModifier.width(36.dp).height(36.dp)
                        .background(ImageProvider(R.drawable.widget_refresh_circle))
                        .clickable(refresh),
                    contentAlignment = Alignment.Center
                ) {
                    Image(
                        provider = ImageProvider(R.drawable.ic_widget_refresh),
                        contentDescription = "Segar semula",
                        modifier = GlanceModifier.width(18.dp).height(18.dp)
                    )
                }
            }
        }
        Spacer(modifier = GlanceModifier.height(8.dp))
    }
}

/** Thin divider between rows; [inset] lines it up with the text after the date column. */
@Composable
internal fun WidgetDivider(inset: Dp) {
    Box(modifier = GlanceModifier.fillMaxWidth().padding(start = inset, end = 12.dp)) {
        Box(
            modifier = GlanceModifier.fillMaxWidth().height(1.dp)
                .background(ImageProvider(if (LocalWidgetLook.current.isGlass) R.drawable.widget_divider_glass else R.drawable.widget_divider))
        ) {}
    }
}

/** Centered message for empty, logged-out and expired states. */
@Composable
internal fun WidgetMessage(title: String, detail: String?, onTap: Action) {
    Box(
        modifier = GlanceModifier.fillMaxSize()
            .widgetPanel(LocalWidgetLook.current)
            .clickable(onTap)
            .padding(12.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.Horizontal.CenterHorizontally) {
            Text(title, maxLines = 2, style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold))
            if (!detail.isNullOrEmpty()) {
                Spacer(modifier = GlanceModifier.height(4.dp))
                Text(detail, maxLines = 2, style = TextStyle(color = widgetMuted, fontSize = 12.sp))
            }
        }
    }
}
