import { lazy, Suspense, type ComponentType } from 'react'
import dynamicIconImports from 'lucide-react/dynamicIconImports'
import { Blocks, type LucideProps } from 'lucide-react'

// Lucide names are PascalCase. Restricting the lookup to that shape keeps a manifest
// from reaching anything but real icon names.
const LUCIDE_ICON_NAME = /^[A-Z][A-Za-z0-9]*$/

// PascalCase manifest names -> the kebab-case keys dynamicIconImports uses
// (Stethoscope -> stethoscope, FileJson2 -> file-json-2).
function toKebab(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Za-z])(\d)/g, '$1-$2')
    .toLowerCase()
}

type IconLoader = () => Promise<{ default: ComponentType<LucideProps> }>
const loaders = dynamicIconImports as unknown as Record<string, IconLoader | undefined>

const cache = new Map<string, ComponentType<LucideProps>>()

function iconFor(name: string): ComponentType<LucideProps> | null {
  if (!LUCIDE_ICON_NAME.test(name)) return null
  const key = toKebab(name)
  const loader = loaders[key]
  if (!loader) return null
  let icon = cache.get(key)
  if (!icon) {
    icon = lazy(loader)
    cache.set(key, icon)
  }
  return icon
}

/** Whether `name` resolves to a real icon (synchronous — only the icon body loads lazily). */
export function hasCatalogIcon(name: string | null | undefined): boolean {
  return !!name && LUCIDE_ICON_NAME.test(name) && !!loaders[toKebab(name)]
}

/**
 * Renders an icon resolved by name at runtime (plugin manifests, server-driven
 * notices). Each icon is loaded through its own dynamic import, so the icon
 * catalog never enters a synchronously-loaded bundle — a namespace import of
 * the icon library here previously dragged all ~1500 icons into the entry
 * chunk. `fallback` renders for unknown names and while the icon body loads.
 */
export default function CatalogIcon({
  name,
  fallback,
  ...props
}: LucideProps & { name: string | null | undefined; fallback?: ComponentType<LucideProps> }) {
  const Fallback = fallback ?? Blocks
  const Icon = name ? iconFor(name) : null
  if (!Icon) return <Fallback {...props} />
  return (
    <Suspense fallback={<Fallback {...props} />}>
      <Icon {...props} />
    </Suspense>
  )
}
