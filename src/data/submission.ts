export type Attachment = {
  id: number;
  kind: 'file' | 'link' | 'text';
  name: string;
  detail: string;
};

export type Submission = {
  state: 'draft' | 'unconfirmed' | 'submitted';
  attachments: Attachment[];
  comment: string;
  receipt?: string;
  /** Local 24-hour time, HH:MM. */
  receivedAt?: string;
  notice?: string;
};

// The design's sample draft. The receipt and time are demo values: nothing is sent anywhere.
export const initialSubmission: Submission = {
  state: 'draft',
  attachments: [{ id: 1, kind: 'file', name: 'energy-transfer.pdf', detail: 'PDF • 842 KB' }],
  comment: '',
};

export function addAttachment(sub: Submission, item: Omit<Attachment, 'id'>): Submission {
  if (sub.state !== 'draft') return sub;
  const id = Math.max(0, ...sub.attachments.map((a) => a.id)) + 1;
  return { ...sub, notice: undefined, attachments: [...sub.attachments, { ...item, id }] };
}

export function removeAttachment(sub: Submission, id: number): Submission {
  if (sub.state !== 'draft') return sub;
  return { ...sub, notice: undefined, attachments: sub.attachments.filter((a) => a.id !== id) };
}

export function submit(sub: Submission, { online }: { online: boolean }): Submission {
  // Only a draft can be sent, so an unconfirmed submit can't be doubled.
  if (sub.state !== 'draft' || !sub.attachments.length) return sub;
  if (!online) return { ...sub, state: 'unconfirmed', notice: undefined };
  return { ...sub, state: 'submitted', notice: undefined, receipt: 'TAL-DEMO-001', receivedAt: '16:38' };
}

export function checkStatus(sub: Submission, { online }: { online: boolean }): Submission {
  if (sub.state !== 'unconfirmed') return sub;
  if (!online) return { ...sub, notice: 'Still no connection. Your draft is kept.' };
  return { ...sub, state: 'draft', notice: 'Talon has no submission on record. You can submit again.' };
}

export function linkProblem(text: string) {
  const ok = /^https?:\/\/[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$/i.test(text.trim());
  return ok ? null : 'Enter a full address, starting with https://';
}

export function fileDetail(name: string, bytes: number | undefined) {
  const dot = name.lastIndexOf('.');
  const type = dot > 0 ? name.slice(dot + 1).toUpperCase() : 'File';
  if (bytes === undefined) return type;
  const size =
    bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${type} • ${size}`;
}
