import { Redirect } from 'expo-router'

/** Previous administration links lead to the member list, which holds the same actions. */
export function MembersRedirect() {
  return <Redirect href="/members" />
}
