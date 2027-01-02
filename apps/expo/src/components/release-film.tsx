import { Button } from './button'
import { openLink } from './open-link'

export type Film = { id: string; title: string }
export const filmUrl = (id: string) => 'https://www.youtube.com/watch?v=' + id

export function ReleaseFilm({ film }: { film: Film }) {
  return <Button label={film.title + ' auf YouTube ansehen'} icon="video" variant="secondary" onPress={() => openLink(filmUrl(film.id))} />
}
