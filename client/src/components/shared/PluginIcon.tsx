import { lazy, Suspense, type CSSProperties } from 'react'
import { Blocks, type LucideIcon, type LucideProps } from 'lucide-react'

// The full lucide catalog (needed to resolve arbitrary manifest icon names) is
// ~900KB of source; loading it through React.lazy keeps it out of the entry
// bundle. Until it arrives, the stable Blocks fallback renders in place.
const CatalogIcon = lazy(() => import('./pluginIconCatalog'))

const resolved = new Map<string, LucideIcon>()

/**
 * Resolves a plugin manifest's `icon` (a lucide icon name, e.g. "Stethoscope") to a
 * component rendering the matching lucide icon, falling back to Blocks while the
 * catalog chunk loads or for a missing/unknown name.
 *
 * The wrapper per name is cached module-level, so the component identity is stable
 * across renders and is safe to call inline while building nav/tab arrays.
 */
export function resolvePluginIcon(name: string | null | undefined): LucideIcon {
  if (!name) return Blocks
  let icon = resolved.get(name)
  if (!icon) {
    const Wrapper = (props: LucideProps) => (
      <Suspense fallback={<Blocks {...props} />}>
        <CatalogIcon name={name} {...props} />
      </Suspense>
    )
    icon = Wrapper as unknown as LucideIcon
    resolved.set(name, icon)
  }
  return icon
}

/** Renders the lucide icon a plugin declares in its manifest (Blocks if unknown). */
export default function PluginIcon({ name, size = 20, className, style }: {
  name: string | null | undefined
  size?: number
  className?: string
  style?: CSSProperties
}) {
  const Icon = resolvePluginIcon(name)
  return <Icon size={size} className={className} style={style} />
}
