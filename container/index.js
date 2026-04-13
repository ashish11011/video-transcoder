import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

import fs from "node:fs/promises";
import path from "node:path";
import Ffmpeg from "fluent-ffmpeg";

import { config } from "dotenv";
config();

const RESOLUTIONS = [
  { name: "360p", width: 480, height: 360 },
  { name: "480p", width: 854, height: 480 },
  { name: "720p", width: 1280, height: 720 },
];

const s3Client = new S3Client({
  region: "",
  credentials: {
    accessKeyId: "",
    secretAccessKey: "",
  },
});

const BUCKET_NAME = process.env.BUCKET_NAME;
const KEY = process.env.KEY;
console.log(BUCKET_NAME, KEY);
console.log("Starting the container");
async function init() {
  try {
    const command = new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: KEY,
    });

    const originalFilePath = "original.mp4";

    console.log("Getting file");
    const { Body } = await s3Client.send(command);
    console.log("Getting file complete");
    await fs.writeFile(originalFilePath, Body);
    const originalVideoPath = path.resolve(originalFilePath);
    const newFilePreFix = KEY.split("/")[1].split(".mp4")[0];

    const promises = RESOLUTIONS.map(({ name, width, height }) => {
      const outputFilePath = `${newFilePreFix}-${name}.mp4`;
      const outputVideoPath = path.resolve(outputFilePath);
      console.log("Resizing video");
      return new Promise((resolve, reject) => {
        Ffmpeg(originalVideoPath)
          .output(outputVideoPath)
          .withVideoCodec("libx264")
          .withAudioCodec("aac")
          .withSize(`${width}x${height}`)
          .on("end", async () => {
            const command = new PutObjectCommand({
              Bucket: "rh-video-transcoded",
              Key: outputFilePath,
              Body: await fs.readFile(outputVideoPath),
            });
            await s3Client.send(command);
            resolve();
          })
          .on("error", (error) => {
            reject(error);
          })
          .format("mp4")
          .run();
        // .size(`${width}x${height}`);
      });
    });
    console.log("Resizing video complete");

    await Promise.all(promises);
  } catch (error) {
    console.log(error);
  }
}

init().finally(() => {
  process.exit(0);
});
