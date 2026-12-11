import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CfnOutput, Duration, RemovalPolicy, Stack, Tags, type StackProps } from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

const here = path.dirname(fileURLToPath(import.meta.url));

export interface ContactStackProps extends StackProps {
  /** Receives every message, the alarm emails and the budget warnings. */
  notifyEmail: string;
  /** Origins allowed to post the form, for example the Vercel production URL and http://localhost:3000. */
  allowedOrigins: string[];
  /** Name of the SecureString parameter that holds the Turnstile secret key. Created by hand, see the README. */
  turnstileSecretParameter: string;
  /** Monthly budget in US dollars. Warnings go out at 80% of actual spend and 100% of forecast spend. */
  budgetLimitUsd: number;
  /** Optional cap on simultaneous runs. New accounts often have too low a quota to reserve any. */
  reservedConcurrency?: number;
  /** Days a message is kept before DynamoDB deletes it. */
  retentionDays?: number;
}

/**
 * The contact form pipeline. Everything here sits inside the AWS always-free allowances:
 * Lambda, DynamoDB with provisioned capacity, SNS email, standard Parameter Store parameters,
 * a few CloudWatch alarms and one budget.
 */
export class ContactStack extends Stack {
  readonly functionUrl: lambda.FunctionUrl;

  constructor(scope: Construct, id: string, props: ContactStackProps) {
    super(scope, id, props);
    Tags.of(this).add('project', 'portfolio');

    // One read and one write unit is far inside the 25 free units, and throttles rather than bills under load.
    const table = new dynamodb.Table(this, 'Messages', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PROVISIONED,
      readCapacity: 1,
      writeCapacity: 1,
      timeToLiveAttribute: 'expiresAt',
      // The default AWS owned key is free. A KMS key would add charges for every request.
      encryption: dynamodb.TableEncryption.DEFAULT,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const topic = new sns.Topic(this, 'Notifications', { displayName: 'Portfolio contact form' });
    topic.addSubscription(new subscriptions.EmailSubscription(props.notifyEmail));

    const turnstileSecret = ssm.StringParameter.fromSecureStringParameterAttributes(this, 'TurnstileSecret', {
      parameterName: props.turnstileSecretParameter,
    });

    const logGroup = new logs.LogGroup(this, 'ContactLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const fn = new lambda.Function(this, 'ContactFunction', {
      description: 'Portfolio contact form: visit pass check, DynamoDB and SNS',
      runtime: lambda.Runtime.PYTHON_3_14,
      architecture: lambda.Architecture.ARM_64,
      handler: 'handler.handler',
      code: lambda.Code.fromAsset(path.join(here, '../lambda/contact'), { exclude: ['__pycache__', '*.pyc'] }),
      memorySize: 256,
      timeout: Duration.seconds(10),
      logGroup,
      reservedConcurrentExecutions: props.reservedConcurrency,
      environment: {
        TABLE_NAME: table.tableName,
        TOPIC_ARN: topic.topicArn,
        TURNSTILE_SECRET_PARAM: props.turnstileSecretParameter,
        ALLOWED_ORIGINS: props.allowedOrigins.join(','),
        RETENTION_DAYS: String(props.retentionDays ?? 90),
        RATE_LIMIT_PER_HOUR: '5',
      },
    });

    // Least privilege: write to one table, publish to one topic and read one parameter.
    table.grant(fn, 'dynamodb:PutItem', 'dynamodb:UpdateItem');
    topic.grantPublish(fn);
    turnstileSecret.grantRead(fn);

    // A function URL is free, unlike API Gateway. The browser's CORS rules limit which sites can use it.
    this.functionUrl = fn.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: props.allowedOrigins,
        allowedMethods: [lambda.HttpMethod.GET, lambda.HttpMethod.POST],
        allowedHeaders: ['content-type'],
        maxAge: Duration.days(1),
      },
    });

    // Alarms email the same address as the messages. The first ten alarms are free.
    const alarm = (id: string, metric: cloudwatch.IMetric, description: string) => {
      const created = new cloudwatch.Alarm(this, id, {
        metric,
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        alarmDescription: description,
      });
      created.addAlarmAction(new actions.SnsAction(topic));
    };
    alarm('FunctionErrors', fn.metricErrors({ period: Duration.hours(1) }), 'The contact function failed at least once in an hour.');
    alarm('FunctionThrottles', fn.metricThrottles({ period: Duration.hours(1) }), 'The contact function was throttled.');
    alarm(
      'TableThrottles',
      table.metricThrottledRequestsForOperations({
        operations: [dynamodb.Operation.PUT_ITEM, dynamodb.Operation.UPDATE_ITEM],
        period: Duration.hours(1),
      }),
      'DynamoDB throttled writes from the contact function.',
    );

    // AWS has no hard spending cap, so the budget is the safety net.
    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: 'portfolio-monthly',
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: props.budgetLimitUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [
        {
          notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold: 80, thresholdType: 'PERCENTAGE' },
          subscribers: [{ subscriptionType: 'EMAIL', address: props.notifyEmail }],
        },
        {
          notification: { notificationType: 'FORECASTED', comparisonOperator: 'GREATER_THAN', threshold: 100, thresholdType: 'PERCENTAGE' },
          subscribers: [{ subscriptionType: 'EMAIL', address: props.notifyEmail }],
        },
      ],
    });

    new CfnOutput(this, 'ContactUrl', {
      value: this.functionUrl.url,
      description: 'Set NEXT_PUBLIC_CONTACT_URL on Vercel to this value, without the trailing slash.',
    });
    new CfnOutput(this, 'TableName', { value: table.tableName });
    new CfnOutput(this, 'TopicArn', { value: topic.topicArn });
  }
}
