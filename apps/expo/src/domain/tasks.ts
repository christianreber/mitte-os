import type { Comment, Task, TaskPriority, TaskStatus } from './types.ts'

export const statusNames: Record<TaskStatus, string> = {
  offen: 'Offen', arbeit: 'In Arbeit', fertig: 'Erledigt', abgelehnt: 'Abgelehnt'
}
export const statusOrder: TaskStatus[] = ['arbeit', 'offen', 'fertig', 'abgelehnt']
export const priorityNames: Record<TaskPriority, string> = { hoch: 'Hoch', normal: 'Normal', niedrig: 'Niedrig' }

export const taskLabel = (task: Task) => (`MIT-${String(task.nummer).padStart(2, '0')}`)
export const isDone = (task: Task) => task.status === 'fertig' || task.status === 'abgelehnt'

export type TaskFilter = 'mine' | 'open' | 'help' | 'all' | 'in-progress' | 'done' | 'rejected' | 'created'
export function filterTasks(tasks: Task[], filter: TaskFilter, me: string): Task[] {
  if (filter === 'all') return tasks.filter(task => task.status !== 'abgelehnt')
  if (filter === 'created') return tasks.filter(task => task.erstelltVon === me)
  if (filter === 'in-progress') return tasks.filter(task => task.status === 'arbeit')
  if (filter === 'done') return tasks.filter(task => task.status === 'fertig')
  if (filter === 'rejected') return tasks.filter(task => task.status === 'abgelehnt')
  const open = tasks.filter(task => !isDone(task))
  if (filter === 'mine') return open.filter(task => task.person === me)
  if (filter === 'help') return open.filter(task => task.hilfe)
  return open.filter(task => task.status === 'offen')
}

export function groupByStatus(tasks: Task[]): { status: TaskStatus; tasks: Task[] }[] {
  const rank: Record<TaskPriority, number> = { hoch: 0, normal: 1, niedrig: 2 }
  return statusOrder
    .map(status => ({
      status,
      tasks: tasks.filter(task => task.status === status)
        .sort((a, b) => rank[a.prioritaet] - rank[b.prioritaet] || b.nummer - a.nummer)
    }))
    .filter(group => group.tasks.length)
}

export const withStatus = (task: Task, status: TaskStatus): Task => ({ ...task, status, fertig: status === 'fertig' })
export const withComment = (task: Task, comment: Comment): Task => ({ ...task, kommentare: [...task.kommentare, comment] })

export const newTask = (
  fields: { id: string; nummer: number; titel: string; inhalt: string; person: string; erstelltVon: string; projekt: string }
): Task => ({ ...fields, titel: fields.titel.trim(), prioritaet: 'normal', status: 'offen', fertig: false, kommentare: [] })
