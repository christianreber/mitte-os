import type { ReactNode } from 'react'

export type DropProps = {
  project: string
  kind: 'thread' | 'chat' | 'section'
  id: string
  parent?: string
  onMove: (kind: 'thread' | 'chat', id: string, target: string, before?: string) => void
  children: ReactNode
}

export function ProjectDrag({ children }: DropProps) { return <>{children}</> }
