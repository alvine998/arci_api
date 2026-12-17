import { z } from 'zod';
import { text } from './common.js';

export const categories = [
  'Lifestyle',
  'Technology',
  'Food & Drink',
  'Shopping',
  'Community',
];
export const profileFields = ['name', 'email', 'city'];
const questionSchema = z
  .object({
    prompt: text(240),
    type: z.enum(['choice', 'text']),
    options: z.array(text(120)).max(8),
  })
  .refine(
    value =>
      value.type === 'text'
        ? value.options.length === 0
        : value.options.length >= 2 &&
          new Set(value.options.map(option => option.toLowerCase())).size ===
            value.options.length,
    {
      message:
        'Setiap pertanyaan pilihan ganda harus memiliki setidaknya dua opsi yang berbeda.',
    },
  );
export const draft = z.object({
  title: text(90),
  description: text(600),
  category: z.enum(categories),
  points: z.number().int().min(1).max(10000),
  questions: z.array(questionSchema).min(1).max(20),
  fields: z.array(z.enum(profileFields)).max(3),
});
export const submission = z.object({
  answers: z.array(text(1500)).min(1).max(20),
  share: z.array(z.enum(profileFields)).max(3).default([]),
  city: z.string().trim().max(100).optional(),
});

export const visibility = z.object({ active: z.boolean() });
