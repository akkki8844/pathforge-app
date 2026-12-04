import * as React from 'npm:react@18.3.1'
import {
  EmailLayout,
  Paragraph,
  HighlightBox,
  Label,
  Value,
} from './_layout.tsx'
import type { TemplateEntry } from './registry.ts'

/**
 * "This is due soon."
 *
 * One email per student per lead time, listing every Routine item that falls in
 * that window — not one email per deadline. A student with four things due
 * tomorrow should get one message they can act on, not four they learn to
 * archive unread.
 *
 * Every value is rendered as a React child, so it is HTML-escaped
 * automatically. Never interpolate raw HTML here: `title` is student-supplied
 * text that arrives from a database column.
 */

interface DeadlineItem {
  title?: string
  /** "task" | "reminder" | "event" — what the student should look for in the app. */
  kind?: string
  /** Pre-formatted in the student's own timezone by the sender. */
  when?: string
}

interface Props {
  name?: string
  leadDays?: number
  items?: DeadlineItem[]
}

const KIND_LABEL: Record<string, string> = {
  task: 'Task',
  reminder: 'Reminder',
  event: 'Event',
  // lor-reminders reuses this template: a recommender's due date is a deadline
  // like any other, and giving it its own near-identical template would mean
  // two files to keep in step for one extra word.
  recommendation: 'Recommendation',
}

/**
 * The lead time in words. "in 3 days" and "today" are the same fact to the
 * sender and completely different instructions to the reader, so the subject
 * line and the heading both go through this rather than printing a number.
 */
function leadPhrase(days: number): string {
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

const DeadlineReminderEmail = ({ name, leadDays, items }: Props) => {
  const list = Array.isArray(items) ? items : []
  const days = typeof leadDays === 'number' ? leadDays : 1
  const phrase = leadPhrase(days)
  const noun = list.length === 1 ? 'deadline' : 'deadlines'

  return (
    <EmailLayout
      preview={`${list.length} ${noun} ${phrase}`}
      heading={days <= 0 ? 'Due today' : `Due ${phrase}`}
      ctaLabel="Open your calendar"
      ctaUrl="https://pathforge.co.in/routine/calendar"
      footerNote="You're receiving this because deadline reminders are on in your Pathforge notification settings."
    >
      <Paragraph>
        {name ? `Hi ${name}, ` : 'Hi, '}
        you have {list.length} {noun} {phrase}.
      </Paragraph>

      <HighlightBox>
        {list.map((item, i) => (
          <React.Fragment key={i}>
            <Label>{KIND_LABEL[item?.kind ?? ''] || 'Due'}</Label>
            <Value>{`${item?.title || 'Untitled'}${item?.when ? ` — ${item.when}` : ''}`}</Value>
          </React.Fragment>
        ))}
      </HighlightBox>

      <Paragraph>
        Mark anything you&rsquo;ve already finished as done in Pathforge and it stops appearing
        here.
      </Paragraph>
    </EmailLayout>
  )
}

export const template = {
  component: DeadlineReminderEmail,
  subject: (data: Record<string, any>) => {
    const n = Array.isArray(data?.items) ? data.items.length : 0
    const days = typeof data?.leadDays === 'number' ? data.leadDays : 1
    const noun = n === 1 ? 'deadline' : 'deadlines'
    return `${n} ${noun} ${leadPhrase(days)}`
  },
  displayName: 'Routine — approaching deadline',
  previewData: {
    name: 'Alex',
    leadDays: 1,
    items: [
      { kind: 'task', title: 'Submit Physics assignment', when: 'Tomorrow, 7:00 PM' },
      { kind: 'reminder', title: 'Email counselor', when: 'Tomorrow, 5:00 PM' },
    ],
  },
} satisfies TemplateEntry
