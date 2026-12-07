import { App } from 'aws-cdk-lib';
import { ContactStack } from '../lib/contact-stack';

/**
 * Settings come from CDK context, for example:
 *   npx cdk deploy -c notifyEmail=you@example.com -c allowedOrigins=https://your-site.vercel.app,http://localhost:3000
 */
const app = new App();
const context = (key: string): string | undefined => {
  const value = app.node.tryGetContext(key) as unknown;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
};

const notifyEmail = context('notifyEmail') ?? process.env.CONTACT_NOTIFY_EMAIL;
if (!notifyEmail) {
  throw new Error('Set the address that receives messages: npx cdk deploy -c notifyEmail=you@example.com');
}

new ContactStack(app, 'PortfolioContact', {
  // Sydney keeps the data in Australia and close to the other services.
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-southeast-2' },
  description: 'Portfolio contact form: Lambda function URL, DynamoDB, SNS, alarms and a budget',
  notifyEmail,
  allowedOrigins: (context('allowedOrigins') ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  turnstileSecretParameter: context('turnstileSecretParameter') ?? '/portfolio/turnstile-secret',
  budgetLimitUsd: Number(context('budgetLimitUsd') ?? 1),
  reservedConcurrency: context('reservedConcurrency') ? Number(context('reservedConcurrency')) : undefined,
});
