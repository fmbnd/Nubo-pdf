import { reviewCopy } from "./share-review.js";

self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await reviewCopy(data));
  } catch {
    // Do not forward parser errors or content to the UI.
    self.postMessage(null);
  }
};
