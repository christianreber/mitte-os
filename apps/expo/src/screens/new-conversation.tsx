import { router } from 'expo-router'
import type { Href } from 'expo-router'
import { useState } from 'react'

import { Avatar } from '@/components/avatar'
import { BotBadge } from '@/components/bot-badge'
import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Icon } from '@/components/icon'
import { Row } from '@/components/list'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { colors } from '@/theme/tokens'

export function NewConversationScreen() {
  const { data, profile } = useWorkspace()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const members = data.konten.filter(member => member.status === 'aktiv' && member.konto !== profile.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const visible = members.filter(member => member.name.toLocaleLowerCase('de').includes(search.trim().toLocaleLowerCase('de')))
  const names = members.filter(member => selected.includes(member.konto)).map(member => member.name)
  const bot = members.find(member => !!member.bot && selected.includes(member.konto))
  const onlyBot = !!bot && names.length === 1
  function open() {
    const slug = names.length === 1 ? directSlug(names[0]!) : `circle-${[...selected].sort((a, b) => a - b).join('-')}`
    router.replace(`/messages/${encodeURIComponent(slug)}` as Href)
  }
  return (
    <Page title="Neue Nachricht">
      <Field label="Mitglieder suchen" value={search} onChangeText={setSearch} autoCorrect={false} />
      <T variant="small" muted>{names.length ? `Nur du und ${names.join(', ')} können das Gespräch lesen.` : 'Wähle eine oder mehrere Personen aus.'}</T>
      {bot && (
        <T variant="small" color={colors.warning} role="status">
          {onlyBot ? `Füge mindestens eine weitere Person hinzu. ${bot.name} arbeitet nur in Gruppengesprächen und Diskussionen.`
            : `Erst eine Erwähnung mit @${bot.name} gibt das Gespräch an Devin weiter, einen externen KI-Dienst.`}
        </T>
      )}
      <Button label={names.length > 1 ? 'Gruppe öffnen' : 'Gespräch öffnen'} disabled={!names.length || onlyBot} onPress={open} />
      {visible.map(member => {
        const active = selected.includes(member.konto)
        return (
          <Row
            key={member.konto} title={member.name} subtitle={member.ort} titleMark={!!member.bot && <BotBadge />} leading={<Avatar name={member.name} />} selected={active}
            trailing={active && <Icon name="check" color={colors.accent} />}
            onPress={() => setSelected(active ? selected.filter(other => other !== member.konto) : [...selected, member.konto])}
          />
        )
      })}
    </Page>
  )
}
