import { useLocalSearchParams } from 'expo-router'

import { RoadmapScreen } from '@/screens/on-demand'

export default function ProjectRoadmap() {
  const { project } = useLocalSearchParams<{ project: string }>()
  return <RoadmapScreen key={project} id={project} />
}
