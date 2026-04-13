import { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs"
import type { S3Event } from "aws-lambda"
import { ECSClient, RunTaskCommand } from "@aws-sdk/client-ecs"
import { config } from "dotenv"
config();
const sqsClient = new SQSClient({
    region: "ap-south-1",
    credentials: {
        accessKeyId: process.env.accessKeyId!,
        secretAccessKey: process.env.secretAccessKey!
    }
});

const ecsClient = new ECSClient({
    region: "ap-south-1",
    credentials: {
        accessKeyId: process.env.accessKeyId!,
        secretAccessKey: process.env.secretAccessKey!
    }
})

type S3TestEvent = {
    Service: string;
    Event: string;
};

async function init() {
    while (true) {
        const command = new ReceiveMessageCommand({
            QueueUrl: "https://sqs.ap-south-1.amazonaws.com/201111819608/rh-video-transcode-sqs",
            MaxNumberOfMessages: 1,
            WaitTimeSeconds: 5
        });

        const { Messages } = await sqsClient.send(command);
        if (!Messages) {
            console.log('No messages found');
            continue;
        }
        for (const message of Messages) {
            try {
                console.log(`Message ID: ${message.MessageId}, message body: ${message.Body}`);
                if (!message.Body) {
                    console.log('No message body found');
                    continue;
                }
                console.log("Above body")
                const event = JSON.parse(message.Body) as S3Event | S3TestEvent
                console.log("below body");
                console.log(JSON.stringify(event))
                if ("Records" in event) {

                    console.log("Starting for loop for the events recived")
                    for (const record of event.Records) {
                        const { s3 } = record;
                        const { bucket, object: { key } } = s3;
                        console.log("Creating task command")
                        const runTaskCommand = new RunTaskCommand({
                            taskDefinition: "arn:aws:ecs:ap-south-1:201111819608:task-definition/rh-ct-td",
                            cluster: "arn:aws:ecs:ap-south-1:201111819608:cluster/rh-vt",
                            launchType: "FARGATE",
                            networkConfiguration: {
                                awsvpcConfiguration: {
                                    assignPublicIp: "ENABLED",
                                    securityGroups: ["sg-0090528c37f0e0931"],
                                    subnets: [
                                        "subnet-03231e6894da10cbb",
                                        "subnet-013cc90462385fa56",
                                        "subnet-0cf7611e8ba4d67c6"
                                    ]
                                }
                            },
                            overrides: {
                                containerOverrides: [
                                    {
                                        name: "rh-vt",
                                        environment: [
                                            { name: "BUCKET_NAME", value: bucket.name },
                                            { name: "KEY", value: key }
                                        ]
                                    }
                                ]
                            }
                        });
                        console.log("Sending task command")
                        await ecsClient.send(runTaskCommand);
                        console.log("Task command sent")

                        // Delete message from queue
                        await sqsClient.send(new DeleteMessageCommand({
                            QueueUrl: "https://sqs.ap-south-1.amazonaws.com/201111819608/rh-video-transcode-sqs",
                            ReceiptHandle: message.ReceiptHandle
                        }));
                    }
                } else if ("Service" in event && "Event" in event) {

                    if (event.Event === "s3:TestEvent") {
                        console.log("deleting test event")
                        await sqsClient.send(new DeleteMessageCommand({
                            QueueUrl: "https://sqs.ap-south-1.amazonaws.com/201111819608/rh-video-transcode-sqs",
                            ReceiptHandle: message.ReceiptHandle
                        }));
                        continue;
                    };

                }
                else {
                    console.log("not an event")
                }

            } catch (error) {
                console.log(error);
            }
        }
    }
}

init();