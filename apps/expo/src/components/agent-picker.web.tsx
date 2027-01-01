import { Menu } from '@base-ui/react/menu'

import { agents, connections, connectionLabel } from '@/domain/workshop'
import { colors } from '@/theme/tokens'

import type { PickerProps } from './agent-picker'
import { Icon } from './icon'

export function AgentPicker({ current, connection, active, onAgent, onConnection, disabled }: PickerProps) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger disabled={disabled} className={active ? 'agent-choice' : 'agent-choice agent-start'}
        aria-label={active ? 'Agent: ' + current : 'Agent beauftragen'} title={active ? 'Agent wechseln' : 'Agent beauftragen'}>
        <Icon name="agent" size={16} color={colors.accent} />
        {active ? <>{current}<Icon name="expand" size={13} color={colors.textMuted} /></> : 'Agent'}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" sideOffset={8} align={active ? 'start' : 'end'} className="menu-layer">
          <Menu.Popup className="menu agent-menu">
            <div className="agent-caption">Agent auswählen</div>
            {agents.map(agent => <Menu.Item key={agent} className="menu-item" onClick={() => onAgent(agent)}>
              {agent}{current === agent && <Icon name="check" size={16} color={colors.accent} />}
            </Menu.Item>)}
            <Menu.Separator className="agent-divider" />
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger className="menu-item">
                Zugang <span className="agent-access">{connectionLabel[connection]}</span><Icon name="next" size={14} />
              </Menu.SubmenuTrigger>
              <Menu.Portal>
                <Menu.Positioner side="right" align="end" sideOffset={6} className="menu-layer">
                  <Menu.Popup className="menu agent-menu">
                    <div className="agent-caption">Nur Simulation</div>
                    {connections.map(value => <Menu.Item key={value} className="menu-item" onClick={() => onConnection(value)}>
                      {connectionLabel[value]}{connection === value && <Icon name="check" size={16} color={colors.accent} />}
                    </Menu.Item>)}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.SubmenuRoot>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
