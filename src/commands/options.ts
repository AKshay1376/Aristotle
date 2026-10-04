import type { AristotleProject } from '../projects/types'

export function projectChoices(projects: readonly AristotleProject[], activeId: string | undefined, query: string) {
  const needle = query.trim().toLocaleLowerCase()
  return [{ id: '', title: 'No Project', active: !activeId },
    ...projects.map(project => ({ id: project.id, title: project.name, active: project.id === activeId }))]
    .filter(item => item.title.toLocaleLowerCase().includes(needle)).slice(0, 12)
}
