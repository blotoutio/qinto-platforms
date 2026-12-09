import type { Team } from '../services/dashboard.types'
import { useIntent } from './use-intent'

type Props = { teams: Team[]; teamId: string }

export function TeamPicker({ teams, teamId }: Props) {
  const { run, pending } = useIntent()

  if (teams.length < 2) {
    return null
  }

  return (
    <s-select
      label='Team'
      value={teamId}
      disabled={pending === 'team'}
      onChange={(event) => run({ intent: 'team', teamId: event.currentTarget.value })}
    >
      {teams.map((team) => (
        <s-option key={team.teamId} value={team.teamId}>
          {team.name}
        </s-option>
      ))}
    </s-select>
  )
}
