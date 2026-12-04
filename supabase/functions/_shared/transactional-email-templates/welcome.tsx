import * as React from 'npm:react@18.3.1'
import {
  EmailLayout,
  Paragraph,
  HighlightBox,
  Label,
  Value,
} from './_layout.tsx'
import type { TemplateEntry } from './registry.ts'

interface Props {
  name?: string
}

const WelcomeEmail = ({ name }: Props) => (
  <EmailLayout
    preview="Welcome to Pathforge — here's how to build a standout college profile"
    heading={name ? `Welcome to Pathforge, ${name}` : 'Welcome to Pathforge'}
    ctaLabel="Start your journey"
    ctaUrl="https://pathforge.co.in/journey"
    footerNote="— The Pathforge Team"
  >
    <Paragraph>
      Your account is ready. Pathforge turns a vague "build a good profile"
      goal into a concrete, evidence-backed plan: the right activities, the
      right competitions, and the right proof for the colleges you're aiming at.
    </Paragraph>

    <HighlightBox>
      <Label>1 · Finish your profile</Label>
      <Value>
        Add your grade, curriculum, target major and country so every
        recommendation is tailored to you.
      </Value>
      <Label>2 · Open Start Your Journey</Label>
      <Value>
        A four-phase roadmap with a live Journey Score that moves as you submit
        verified proof of your work.
      </Value>
      <Label>3 · Explore activities and colleges</Label>
      <Value>
        Curated competitions, research programs, internships and scholarships —
        filtered to your major, not a generic list.
      </Value>
    </HighlightBox>

    <Paragraph>
      You're on the free plan with 3 credits a day, which is enough to try the
      AI advisor, readiness analysis and admissions probability tools.
    </Paragraph>

    <Paragraph>
      Reply to this email any time if you get stuck — a real person reads it.
    </Paragraph>
  </EmailLayout>
)

export const template = {
  component: WelcomeEmail,
  subject: 'Welcome to Pathforge — your college roadmap starts here',
  displayName: 'Welcome email (signup)',
  previewData: { name: 'Alex' },
} satisfies TemplateEntry
