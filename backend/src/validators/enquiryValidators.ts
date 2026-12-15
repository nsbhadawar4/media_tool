import { z } from 'zod';

/** What an enquiry can be about. Keep in step with TOPICS in frontend/components/contact/EnquiryForm.tsx. */
export const ENQUIRY_TOPICS = ['General question', 'My account', 'Files and storage', 'Courses and games', 'Something isn’t working', 'Feedback'] as const;

/** One line of plain text: control characters (line breaks included) become spaces. */
const line = (value: string) =>
  value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .trim();

/** Several lines of plain text: other control characters are dropped. */
const paragraph = (value: string) =>
  value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
    .trim();

export const enquirySchema = z.object({
  name: z.string().transform(line).pipe(z.string().min(2, 'Please enter your name').max(80, 'Name is too long')),
  email: z.string().trim().toLowerCase().max(254).email('Please enter a valid email address'),
  topic: z.enum(ENQUIRY_TOPICS),
  message: z
    .string()
    .transform(paragraph)
    .pipe(z.string().min(10, 'Please write at least 10 characters').max(2000, 'Please keep it under 2000 characters')),
  /** A field people never see; only bots fill it in. */
  website: z.string().max(500).optional(),
});

export type EnquiryInput = z.infer<typeof enquirySchema>;
