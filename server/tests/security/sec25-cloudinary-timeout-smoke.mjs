import assert from "node:assert/strict";
import { PassThrough } from "node:stream";

import cloudinary from "../../config/cloudinary.js";
import { uploadBufferToCloudinary } from "../../services/cloudinaryService.js";

const originalUploadStream = cloudinary.uploader.upload_stream;

try {
  let successfulStream;
  cloudinary.uploader.upload_stream = (_options, callback) => {
    successfulStream = new PassThrough();
    successfulStream.resume();
    setImmediate(() => callback(null, { secure_url: "https://example.test/media" }));
    return successfulStream;
  };

  const result = await uploadBufferToCloudinary(
    Buffer.from("test upload"),
    { resource_type: "image" },
    100,
  );
  assert.equal(result.secure_url, "https://example.test/media");
  assert.ok(successfulStream.writableFinished);
  console.log("Cloudinary upload: successful stream resolves normally");

  let stalledStream;
  cloudinary.uploader.upload_stream = () => {
    stalledStream = new PassThrough();
    stalledStream.resume();
    return stalledStream;
  };

  await assert.rejects(
    uploadBufferToCloudinary(Buffer.from("stalled upload"), {}, 20),
    /Cloudinary upload timed out/,
  );
  assert.ok(stalledStream.destroyed, "timed-out stream must be destroyed");
  console.log("Cloudinary upload: stalled stream is rejected and destroyed at the deadline");
  console.log("SEC-25 Cloudinary upload timeout smoke checks passed");
} finally {
  cloudinary.uploader.upload_stream = originalUploadStream;
}
