import { EmailAlertChannel } from 'checkly/constructs'

// The account's existing email channel (created in the Checkly UI); referenced, not re-created.
export const maintainerEmail = EmailAlertChannel.fromId(510342)
