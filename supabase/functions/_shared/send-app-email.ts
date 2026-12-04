// Thin wrapper around the managed send helper that also keeps this project's
// own `email_send_log` history up to date.
//
// Delivery, retries, suppression and unsubscribe are handled by Lovable's
// managed email API — the rows written here are an app-side record only, never
// a gate on whether a send is attempted.
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  sendTemplateEmail,
  type SendTemplateEmailOptions,
  type SendTemplateEmailResult,
} from './transactional-email-templates/send-email.ts'

function admin() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )
}

async function log(row: {
  message_id: string | null
  template_name: string
  recipient_email: string
  status: 'sent' | 'suppressed' | 'failed'
  error_message?: string
}) {
  const { error } = await admin().from('email_send_log').insert(row)
  if (error) {
    console.error('email_send_log write failed', {
      code: error.code,
      message: error.message,
      template: row.template_name,
      status: row.status,
    })
  }
}

/**
 * Sends a registered template and records the outcome.
 * Returns `{ sent: false, reason: 'recipient_suppressed' }` for a suppressed
 * recipient (expected — never retry it); any other failure throws after the
 * failure has been logged.
 */
export async function sendAppEmail(
  templateName: string,
  to: string,
  options: SendTemplateEmailOptions = {},
): Promise<SendTemplateEmailResult> {
  const messageId = crypto.randomUUID()
  try {
    const result = await sendTemplateEmail(templateName, to, options)
    await log({
      message_id: messageId,
      template_name: templateName,
      recipient_email: to,
      status: result.sent ? 'sent' : 'suppressed',
    })
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await log({
      message_id: messageId,
      template_name: templateName,
      recipient_email: to,
      status: 'failed',
      error_message: message.slice(0, 1000),
    })
    throw error
  }
}
