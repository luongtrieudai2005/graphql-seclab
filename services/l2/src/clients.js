import nodemailer from 'nodemailer';
import Redis from 'ioredis';

export const redis = new Redis(process.env.REDIS_URL || 'redis://redis-l2:6379', {
  maxRetriesPerRequest: 3,
});

export const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'mailpit-l2',
  port: Number(process.env.SMTP_PORT || 1025),
  secure: false,
});
