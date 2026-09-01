
export const MAIL_FREQUENCY = {
  once: 'once',
  daily: 'daily',
  weekly: 'weekly',
  monthly: 'monthly',
  yearly: 'yearly',
} as const;

export type MailFrequency = typeof MAIL_FREQUENCY[keyof typeof MAIL_FREQUENCY];
