import * as React from 'npm:react@18.3.1'
import { EmailLayout, Paragraph } from './_layout.tsx'
import type { TemplateEntry } from './registry.ts'
interface Props { name?: string; welcomeUrl?: string }
export const StudentInvite = ({ name, welcomeUrl = 'https://pathforge.co.in/welcome' }: Props) => (
  <EmailLayout preview="Your free Pathforge Pro access is ready." heading="Your Pathforge Pro account is ready" ctaLabel="Set your password & get started" ctaUrl={welcomeUrl} footerNote="This link is personal to you. Please don’t forward it.">
    <Paragraph>{name?.trim() ? `Hi ${name.trim().split(/\s+/)[0]},` : 'Hi there,'}</Paragraph>
    <Paragraph>Welcome to Pathforge! We’re giving you free Pro access for a year to help you explore universities, build your profile, and plan your next steps.</Paragraph>
    <Paragraph>Set your password to open your account. We’ll get to know your goals and help you start your college journey.</Paragraph>
    <Paragraph>The Pathforge team</Paragraph>
  </EmailLayout>
)
export const template = {
  component: StudentInvite,
  subject: 'Your Pathforge Pro account is ready',
  displayName: 'Student invite',
  previewData: { name: 'Alex Patel', welcomeUrl: 'https://pathforge.co.in/welcome' },
} satisfies TemplateEntry
