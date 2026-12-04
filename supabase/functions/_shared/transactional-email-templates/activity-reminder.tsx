import * as React from 'npm:react@18.3.1'
import {
  EmailLayout,
  Paragraph,
  HighlightBox,
  Label,
  Value,
} from './_layout.tsx'
import type { TemplateEntry } from './registry.ts'

interface Activity {
  name?: string
  plannedHours?: number
}

interface Props {
  name?: string
  activities?: Activity[]
}

function plural(n: number): string {
  return n === 1 ? 'activity' : 'activities'
}

// Daily nudge for Calendar items scheduled for tomorrow.
// All values are rendered as React children, so they are HTML-escaped
// automatically — never interpolate raw HTML here.
const ActivityReminderEmail = ({ name, activities }: Props) => {
  const items = Array.isArray(activities) ? activities : []

  return (
    <EmailLayout
      preview={`You have ${items.length} ${plural(items.length)} scheduled for tomorrow`}
      heading="Scheduled for tomorrow"
      ctaLabel="Open your planner"
      ctaUrl="https://pathforge.co.in/calendar"
      footerNote="You received this because you have activities on your Pathforge weekly planner."
    >
      <Paragraph>
        {name ? `Hi ${name}, ` : 'Hi, '}
        you have {items.length} planned {plural(items.length)} for tomorrow on
        your Pathforge weekly planner.
      </Paragraph>

      <HighlightBox>
        {items.map((a, i) => (
          <React.Fragment key={i}>
            <Label>{a?.name || 'Activity'}</Label>
            <Value>{`${a?.plannedHours ?? 0}h planned`}</Value>
          </React.Fragment>
        ))}
      </HighlightBox>

      <Paragraph>
        Open Pathforge to mark them complete once you're done.
      </Paragraph>
    </EmailLayout>
  )
}

export const template = {
  component: ActivityReminderEmail,
  subject: (data: Record<string, any>) => {
    const n = Array.isArray(data?.activities) ? data.activities.length : 0
    return `You have ${n} ${plural(n)} tomorrow`
  },
  displayName: 'Weekly planner — tomorrow reminder',
  previewData: {
    name: 'Alex',
    activities: [
      { name: 'Physics olympiad prep', plannedHours: 2 },
      { name: 'Common App essay draft', plannedHours: 1.5 },
    ],
  },
} satisfies TemplateEntry
