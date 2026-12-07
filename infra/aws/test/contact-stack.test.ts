import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, describe, expect, it } from 'vitest';
import { ContactStack } from '../lib/contact-stack';

let template: Template;

beforeAll(() => {
  const app = new App();
  const stack = new ContactStack(app, 'Test', {
    env: { account: '123456789012', region: 'ap-southeast-2' },
    notifyEmail: 'owner@example.com',
    allowedOrigins: ['https://portfolio.example', 'http://localhost:3000'],
    turnstileSecretParameter: '/portfolio/turnstile-secret',
    budgetLimitUsd: 1,
  });
  template = Template.fromStack(stack);
});

describe('ContactStack', () => {
  it('uses provisioned capacity inside the free tier, with expiry', () => {
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      BillingMode: Match.absent(),
      ProvisionedThroughput: { ReadCapacityUnits: 1, WriteCapacityUnits: 1 },
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
    });
  });

  it('runs Python on Arm with a short timeout and a one-week log', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Runtime: 'python3.14',
      Architectures: ['arm64'],
      Timeout: 10,
      Environment: { Variables: Match.objectLike({ ALLOWED_ORIGINS: 'https://portfolio.example,http://localhost:3000' }) },
    });
    template.hasResourceProperties('AWS::Logs::LogGroup', { RetentionInDays: 7 });
  });

  it('exposes a public function URL limited by CORS', () => {
    template.hasResourceProperties('AWS::Lambda::Url', {
      AuthType: 'NONE',
      Cors: Match.objectLike({ AllowOrigins: ['https://portfolio.example', 'http://localhost:3000'], AllowMethods: ['GET', 'POST'] }),
    });
    // Since October 2025 a public function URL needs both permissions.
    template.hasResourceProperties('AWS::Lambda::Permission', { Action: 'lambda:InvokeFunctionUrl', Principal: '*' });
    template.hasResourceProperties('AWS::Lambda::Permission', { Action: 'lambda:InvokeFunction', Principal: '*' });
  });

  it('grants only what the function needs', () => {
    const policies = template.findResources('AWS::IAM::Policy');
    const actions = Object.values(policies)
      .flatMap((p) => (p as { Properties: { PolicyDocument: { Statement: { Action: string | string[] }[] } } }).Properties.PolicyDocument.Statement)
      .flatMap((s) => (Array.isArray(s.Action) ? s.Action : [s.Action]));
    expect(actions).toEqual(expect.arrayContaining(['dynamodb:PutItem', 'dynamodb:UpdateItem', 'sns:Publish', 'ssm:GetParameter']));
    expect(actions.some((a) => a.includes('*') || a.startsWith('dynamodb:Delete') || a.startsWith('dynamodb:Scan'))).toBe(false);
  });

  it('emails messages, alarms and budget warnings to the owner', () => {
    template.hasResourceProperties('AWS::SNS::Subscription', { Protocol: 'email', Endpoint: 'owner@example.com' });
    template.resourceCountIs('AWS::CloudWatch::Alarm', 3);
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: Match.objectLike({ BudgetLimit: { Amount: 1, Unit: 'USD' }, TimeUnit: 'MONTHLY' }),
    });
  });

  it('creates nothing that charges by the hour', () => {
    const types = Object.values(template.toJSON().Resources as Record<string, { Type: string }>).map((r) => r.Type);
    for (const costly of ['AWS::ApiGateway::RestApi', 'AWS::ApiGatewayV2::Api', 'AWS::EC2::NatGateway', 'AWS::SecretsManager::Secret', 'AWS::KMS::Key']) {
      expect(types).not.toContain(costly);
    }
  });
});
