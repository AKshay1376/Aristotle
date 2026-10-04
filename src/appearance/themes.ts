export const THEME_IDS = ['graphite', 'violet', 'midnight', 'emerald', 'rose', 'amber', 'frost', 'oled', 'aurora', 'system'] as const
export const GLASS_INTENSITIES = ['low', 'balanced', 'high'] as const
export type ThemeId = typeof THEME_IDS[number]
export type GlassIntensity = typeof GLASS_INTENSITIES[number]
export interface AppearancePreference { theme: ThemeId; glassIntensity: GlassIntensity }
export const APPEARANCE_KEY = 'aristotle_ui_appearance_v1'
export const APPEARANCE_NOTICE = 'ARISTOTLE_APPEARANCE_CHANGED'
export const DEFAULT_APPEARANCE: AppearancePreference = Object.freeze({ theme: 'graphite', glassIntensity: 'balanced' })

// Only these IDs cross the storage/runtime boundary. Never accept CSS from storage.
export function validateAppearance(value: unknown): AppearancePreference | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const item = value as Record<string, unknown>
  if (Object.keys(item).length !== 2 || !THEME_IDS.includes(item.theme as ThemeId) ||
    !GLASS_INTENSITIES.includes(item.glassIntensity as GlassIntensity)) return
  return { theme: item.theme as ThemeId, glassIntensity: item.glassIntensity as GlassIntensity }
}
export const restoreAppearance = (value: unknown): AppearancePreference => validateAppearance(value) ?? DEFAULT_APPEARANCE

interface Palette {
  name: string; background: string; surface: string; raised: string; glass: string
  accent: string; focus: string; tint: string; swatch: string
}
export const THEMES: Record<Exclude<ThemeId, 'system'>, Palette> = {
  graphite: { name: 'Graphite', background: '#111215', surface: '#1b1d22', raised: '#262930', glass: '#22252c', accent: '#d1d6e0', focus: '#d1d6e0', tint: '209, 214, 224', swatch: '#626975' },
  violet: { name: 'Violet Glass', background: '#0d0b12', surface: '#17151e', raised: '#282430', glass: '#211c2c', accent: '#b69bff', focus: '#c2adff', tint: '155, 123, 255', swatch: '#9b7bff' },
  midnight: { name: 'Midnight Blue', background: '#0c111a', surface: '#171e29', raised: '#242e3d', glass: '#1b2536', accent: '#96bbf4', focus: '#aecdfa', tint: '113, 160, 226', swatch: '#739fe0' },
  emerald: { name: 'Emerald', background: '#101513', surface: '#191f1d', raised: '#26322c', glass: '#1e2b25', accent: '#9aceb2', focus: '#b0dfc5', tint: '111, 173, 139', swatch: '#6fad8b' },
  rose: { name: 'Rose Quartz', background: '#151214', surface: '#211b1f', raised: '#31272d', glass: '#2b2128', accent: '#dfb2c5', focus: '#e9c4d3', tint: '197, 139, 161', swatch: '#c58ba1' },
  amber: { name: 'Amber', background: '#15130f', surface: '#211e18', raised: '#312c23', glass: '#2c271f', accent: '#dbc196', focus: '#ead1a7', tint: '194, 161, 106', swatch: '#c2a16a' },
  frost: { name: 'Frost', background: '#fcfdff', surface: '#f4f6fa', raised: '#e5eaf1', glass: '#f2f5fa', accent: '#39568f', focus: '#39568f', tint: '57, 86, 143', swatch: '#eef2f8' },
  oled: { name: 'OLED', background: '#000000', surface: '#0c0d0f', raised: '#1a1c20', glass: '#0e1013', accent: '#d5d9e2', focus: '#d5d9e2', tint: '213, 217, 226', swatch: '#050607' },
  aurora: { name: 'Aurora', background: '#101119', surface: '#1b1d26', raised: '#292c39', glass: '#222532', accent: '#bcb0ee', focus: '#c8bdf9', tint: '156, 134, 214', swatch: 'linear-gradient(120deg, #9c86d6, #537bb9)' },
}
export const themeName = (id: ThemeId) => id === 'system' ? 'System' : THEMES[id].name
const hexRgb = (value: string) => value.slice(1).match(/../g)!.map(part => parseInt(part, 16)).join(', ')
export interface AppearanceEnvironment { light?: boolean; reducedTransparency?: boolean; backdropSupported?: boolean }

// Every theme uses the same semantic roles, type scale, spacing and components.
// Reading surfaces are opaque. Only bounded chrome/composer glass changes intensity.
export function appearanceTokens(preference: AppearancePreference, environment: AppearanceEnvironment = {}): Record<string, string> {
  const resolved = preference.theme === 'system' ? (environment.light ? 'frost' : 'graphite') : preference.theme
  const palette = THEMES[resolved], light = resolved === 'frost', oled = resolved === 'oled'
  const opaque = Boolean(environment.reducedTransparency) || oled
  const intensity = preference.glassIntensity
  const alpha = opaque ? 1 : intensity === 'low' ? .98 : intensity === 'high' ? (light ? .96 : .94) : (light ? .98 : .96)
  const glass = (a: number) => `rgba(${hexRgb(palette.glass)}, ${opaque ? 1 : a})`
  const aurora = resolved === 'aurora' ? 'linear-gradient(115deg, rgba(156, 134, 214, .14), rgba(73, 111, 175, .12))' : 'none'
  return {
    '--at-bg': palette.background, '--at-surface': palette.surface, '--at-surface-raised': palette.raised,
    '--at-text': light ? '#252b38' : '#f0f1f5', '--at-muted': light ? '#4d586b' : '#c1bfca',
    '--at-muted-subtle': light ? '#566176' : '#b2b0be', '--at-accent': palette.accent,
    '--at-border': light ? 'rgba(40, 53, 76, .14)' : 'rgba(226, 230, 242, .12)',
    '--at-border-interactive': light ? 'rgba(40, 53, 76, .25)' : 'rgba(226, 230, 242, .24)',
    '--at-border-focus': palette.focus, '--accent-soft': `rgba(${palette.tint}, ${light ? .1 : .12})`,
    '--accent-hover': `rgba(${palette.tint}, ${light ? .16 : .18})`,
    '--accent-glow': `0 0 0 3px rgba(${palette.tint}, .08)`, '--accent-ink': light ? '#ffffff' : '#15171d',
    '--accent-selected': aurora, '--accent-shell-highlight': aurora,
    '--glass-bg': glass(alpha), '--glass-bg-strong': glass(Math.min(1, alpha + .02)),
    '--glass-bg-subtle': opaque ? palette.glass : light ? 'rgba(226, 232, 243, .7)' : glass(.75),
    '--glass-bg-hover': light ? '#dde3ec' : palette.raised, '--glass-fallback': palette.glass,
    '--glass-control-bg': environment.backdropSupported && !opaque ? 'var(--glass-bg-subtle)' : 'var(--glass-fallback)',
    '--glass-border': `rgba(${light ? '40, 53, 76' : palette.tint}, ${light ? .25 : .24})`,
    '--glass-highlight': opaque ? 'transparent' : `rgba(${light ? '255, 255, 255' : '240, 244, 255'}, ${intensity === 'low' ? .05 : intensity === 'high' ? .14 : .1})`,
    '--glass-blur': opaque ? '0px' : intensity === 'low' ? '6px' : intensity === 'high' ? '26px' : '22px',
    '--glass-blur-soft': opaque ? '0px' : intensity === 'low' ? '3px' : intensity === 'high' ? '12px' : '10px',
    '--glass-saturation': opaque ? '100%' : intensity === 'low' ? '105%' : '125%',
    '--glass-reflection-display': opaque ? 'none' : 'block',
    '--shadow-floating': `0 16px 36px rgba(0, 0, 0, ${light ? .12 : .25})`,
    '--shadow-menu': `0 10px 26px rgba(0, 0, 0, ${light ? .1 : .25})`,
    '--shadow-card': `0 2px 6px rgba(0, 0, 0, ${light ? .04 : .08})`,
    '--scrollbar-thumb': light ? '#a6afbf' : '#565968', '--scrollbar-hover': light ? '#7a879e' : '#7c8194',
    '--at-success': light ? '#246648' : '#a1d9bd', '--at-warning': light ? '#765117' : '#e8c694',
    '--at-danger': light ? '#922839' : '#efadb9',
    'color-scheme': light ? 'light' : 'dark',
  }
}
