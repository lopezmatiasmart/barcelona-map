// Runs the detection model in the background, so the page stays responsive.
import * as ort from "./vendor/onnxruntime/ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime/", import.meta.url).href;
ort.env.wasm.numThreads = 1; // GitHub Pages doesn't allow shared memory, which more threads would need.

const model = ort.InferenceSession.create(new URL("./models/solar-panels.onnx", import.meta.url).href);
model.catch(() => {}); // Reported when the first photo needs it.

async function getPixels(url, size) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  // The photo service reports its own errors as text with a normal status.
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/")) throw new Error("No photo");
  const context = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true });
  context.drawImage(await createImageBitmap(await response.blob()), 0, 0);
  return context.getImageData(0, 0, size, size).data;
}

// Answers with the chance of a solar panel at every pixel, from 0 to 255.
self.onmessage = async ({ data: { url, size } }) => {
  let step = "model";
  try {
    const session = await model;
    step = "photo";
    const pixels = await getPixels(url, size);
    step = "model";
    const area = size * size;
    const input = new Float32Array(3 * area);
    for (let i = 0; i < area; i++) {
      for (let colour = 0; colour < 3; colour++) input[colour * area + i] = pixels[4 * i + colour];
    }
    const { chance } = await session.run({ photo: new ort.Tensor("float32", input, [1, 3, size, size]) });
    self.postMessage({ chances: Uint8Array.from(chance.data, (value) => value * 255) });
  } catch (error) {
    console.error(error);
    self.postMessage({ failed: step });
  }
};
