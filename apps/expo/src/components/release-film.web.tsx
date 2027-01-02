import { useState } from 'react'

import { webUrl } from '@/data/config'

import { MorningIcon } from './morning-icon'
import type { Film } from './release-film.tsx'

export type { Film } from './release-film.tsx'
export const filmUrl = (id: string) => 'https://www.youtube.com/watch?v=' + id

/** Nothing reaches Google before the click. The picture comes from our own service. */
export function ReleaseFilm({ film }: { film: Film }) {
  const [playing, play] = useState(false)
  if (playing) return (
    <iframe className="release-film" title={'MITTE OS · ' + film.title} allowFullScreen
      src={`https://www.youtube-nocookie.com/embed/${film.id}?autoplay=1&playsinline=1&rel=0&hl=de`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
  )
  return (
    <div>
      <button type="button" className="release-film" aria-label={'Video abspielen: ' + film.title} onClick={() => play(true)}>
        <img src={webUrl('/medien/morgen.webp')} alt="" onError={event => { event.currentTarget.hidden = true }} />
        <span className="release-play"><MorningIcon name="play" size={22} /></span>
        <span className="release-title">{film.title}</span>
      </button>
      <p className="release-privacy">
        Beim Abspielen erhält Google deine IP-Adresse und Gerätedaten. <a href="/datenschutz/#abschnitt-2" target="_blank" rel="noopener noreferrer">Datenschutz</a>
      </p>
    </div>
  )
}
