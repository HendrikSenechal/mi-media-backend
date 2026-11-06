import {
  type NotificationData,
  type NotificationType,
} from '../drizzle/schema';

// What a notification says in a push message or an email (Dutch, like the
// webapp's default; the webapp itself writes them in its own language).

// "2027-06-12T14:00" -> "za 12 jun, 14:00" (stored as Belgian time)
export function formatStart(startAt: string | null | undefined): string {
  if (!startAt) return '';
  const date = new Date(`${startAt}:00Z`);
  const day = date.toLocaleDateString('nl-BE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `${day}, ${startAt.slice(11, 16)}`;
}

// "Fotografie · Huwelijk Lotte, za 12 jun, 14:00"
const job = (data: NotificationData) =>
  [
    [data.assignmentTitle, data.commissionTitle].filter(Boolean).join(' · '),
    formatStart(data.startAt),
  ]
    .filter(Boolean)
    .join(', ');

export function notificationText(
  type: NotificationType,
  data: NotificationData,
): { title: string; body: string } {
  switch (type) {
    case 'assigned':
      return {
        title: 'Nieuwe opdracht voor jou',
        body: `${job(data)}. Ben je beschikbaar?`,
      };
    case 'unassigned':
      return {
        title: 'Opdracht niet meer voor jou',
        body: `${job(data)} is niet langer aan jou toegewezen.`,
      };
    case 'accepted':
      return {
        title: `${data.actorName ?? 'De medewerker'} bevestigt`,
        body: `${job(data)}: beschikbaar en doet de opdracht.`,
      };
    case 'declined':
      return {
        title: `${data.actorName ?? 'De medewerker'} kan niet`,
        body: `${job(data)} heeft weer niemand: kies iemand anders.`,
      };
  }
}

/** The webapp screen it opens: the job for an employee, else the commission. */
export function notificationPath(
  type: NotificationType,
  assignmentId: number | null,
  commissionId: number | null,
): string {
  if ((type === 'assigned' || type === 'unassigned') && assignmentId) {
    return `/nl/opdrachten/${assignmentId}`;
  }
  return commissionId ? `/nl/commissies/${commissionId}` : '/nl/meldingen';
}
