import React from 'react'
import HelpAnchor from '../components/Help/HelpAnchor'
import AtlasGlobeView from './atlas/AtlasGlobeView'

/**
 * The Atlas: the globe, with its hub and dialogs. A wiring container (see
 * pages/PATTERN.md); state and data come from useAtlasGlobe inside the view.
 * ViewportRoute in App.tsx picks this page or the phone screen, so the phone
 * screen is a chunk of its own.
 */
export default function AtlasPage(): React.ReactElement {
  return (
    <>
      <HelpAnchor id="atlas" />
      <AtlasGlobeView />
    </>
  )
}
