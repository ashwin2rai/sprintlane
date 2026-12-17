/** The sample workspace. Fictional content only; unrelated to any recovery data. */
import { SCHEMA_VERSION, type Ctx, type Sprint, type Ticket, type Workspace } from '../domain/types'

type Seed = [title: string, description?: string]

const TODO: Seed[] = [
  [
    'Prepare weekly presentation',
    '## Outline\n\n1. Wins from last week\n2. **One** open risk\n3. Next steps\n\nKeep it to *five slides*.',
  ],
  [
    'Update documentation',
    'Refresh the setup section.\n\n```sh\nnpm ci\nnpm run dev\n```\n\nSee the [Markdown guide](https://commonmark.org/help/) for formatting.',
  ],
  ['Review budget proposal'],
  ['Organize project files', '- [ ] Archive old drafts\n- [ ] Rename shared folders'],
]
const IN_PROGRESS: Seed[] = [
  [
    'Review project requirements',
    '## Before sign-off\n\n- [x] Read the brief\n- [x] List open questions\n- [ ] Confirm scope with stakeholders\n- [ ] Agree on success measures',
  ],
  [
    'Investigate performance issue',
    'The report page feels slow on **first load**.\n\n- Compare with last month\n- Check image sizes',
  ],
]
const COMPLETED: Seed[] = [
  ['Set up development environment', 'Editor, runtime and formatter are installed.'],
  ['Schedule kickoff meeting'],
]
const NEXT: Seed[] = [
  ['Prepare project roadmap', '### Themes\n\n- Reliability\n- Faster onboarding'],
  ['Review stakeholder feedback'],
  ['Explore automation opportunities'],
]
const BACKLOG: Seed[] = [
  ['Research new productivity tools'],
  ['Organize reference materials'],
  ['Review long-term objectives', '> Where should this be in a year?'],
]

export const demoWorkspace = (ctx: Ctx): Workspace => {
  const now = ctx.now()
  const ago = (minutes: number) => new Date(Date.parse(now) - minutes * 60_000).toISOString()
  const sprint = (name: string, state: 'active' | 'planned'): Sprint => ({
    id: ctx.newId('SP'),
    name,
    state,
    plannedStart: null,
    plannedEnd: null,
    startedAt: state === 'active' ? ago(2880) : null,
    closedAt: null,
    closingSummary: null,
  })
  const first = sprint('Sprint 01', 'active')
  const second = sprint('Sprint 02', 'planned')
  const tickets: Ticket[] = []
  const add = (seeds: Seed[], sprintId: string | null, status: Ticket['status']) => {
    const offset = tickets.filter((t) => t.sprintId === sprintId).length
    seeds.forEach(([title, description = ''], i) => {
      tickets.push({
        id: ctx.newId('SL'),
        title,
        description,
        sprintId,
        status,
        order: i,
        listOrder: offset + i,
        createdAt: ago(4320),
        updatedAt: ago(1440),
        completedAt: status === 'completed' ? ago(1440 + i * 60) : null,
      })
    })
  }
  add(TODO, first.id, 'todo')
  add(IN_PROGRESS, first.id, 'in_progress')
  add(COMPLETED, first.id, 'completed')
  add(NEXT, second.id, 'todo')
  add(BACKLOG, null, 'todo')
  return {
    schemaVersion: SCHEMA_VERSION,
    workspaceId: ctx.newId('WS'),
    updatedAt: now,
    sprints: [first, second],
    tickets,
    trash: [],
  }
}
