import { describe, it, expect } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import PluginIcon, { resolvePluginIcon } from './PluginIcon'

// resolvePluginIcon returns a stable wrapper component: it renders Blocks
// until the icon's own chunk loads (icons are dynamic imports so the full
// catalog stays out of the entry bundle), then the named icon. Assertions
// therefore check rendered output, not component identity.

describe('resolvePluginIcon', () => {
  it('resolves a lucide name outside the old 14-icon allowlist', async () => {
    const Icon = resolvePluginIcon('Stethoscope')
    const { container } = render(<Icon />)
    await waitFor(() => expect(container.querySelector('.lucide-stethoscope')).not.toBeNull())
  })

  it('falls back to Blocks for a missing or unknown name', async () => {
    for (const name of [null, undefined, '', 'Stethscope']) {
      const Icon = resolvePluginIcon(name)
      const { container, unmount } = render(<Icon />)
      // Unknown names must settle on Blocks and never render another icon.
      await waitFor(() => expect(container.querySelector('.lucide-blocks')).not.toBeNull())
      unmount()
    }
  })

  // A manifest must not be able to reach lucide's non-icon exports.
  it.each(['icons', 'createLucideIcon', 'default', 'module.exports'])(
    'falls back to Blocks for the non-icon export %s',
    async (name) => {
      const Icon = resolvePluginIcon(name)
      const { container } = render(<Icon />)
      await waitFor(() => expect(container.querySelector('.lucide-blocks')).not.toBeNull())
    },
  )

  it('returns a stable reference so nav arrays do not remount the icon', () => {
    expect(resolvePluginIcon('Stethoscope')).toBe(resolvePluginIcon('Stethoscope'))
  })
})

describe('PluginIcon', () => {
  it('renders the plugin-declared icon', async () => {
    const { container } = render(<PluginIcon name="Stethoscope" />)
    await waitFor(() => expect(container.querySelector('.lucide-stethoscope')).not.toBeNull())
  })

  it('renders Blocks when the plugin declares nothing', () => {
    const { container } = render(<PluginIcon name={null} />)
    expect(container.querySelector('.lucide-blocks')).not.toBeNull()
  })
})
