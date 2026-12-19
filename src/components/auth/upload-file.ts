// Browser only: PUT a file to a Supabase signed upload URL with progress. XHR, not
// fetch: fetch has no upload progress. The URL carries its own token, so no session
// or key goes with it. A connection that sends nothing for STALL_MS is given up on
// ("stalled"), so a captain on weak mobile data gets "Try again", not a frozen bar.

export const STALL_MS = 30_000;

export type UploadOutcome = "ok" | "stalled" | "refused" | "failed";

export function putFile(
  url: string,
  file: Blob,
  contentType: string,
  onProgress: (percent: number) => void,
): Promise<UploadOutcome> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let stalled = false;
    let timer = setTimeout(stall, STALL_MS);
    function stall() {
      stalled = true;
      xhr.abort();
    }
    function done(outcome: UploadOutcome) {
      clearTimeout(timer);
      resolve(outcome);
    }
    xhr.upload.onprogress = (event) => {
      clearTimeout(timer);
      timer = setTimeout(stall, STALL_MS);
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return done("ok");
      // Storage answers 4xx for a file the bucket refuses (type or size) or an expired URL.
      done(xhr.status >= 400 && xhr.status < 500 ? "refused" : "failed");
    };
    xhr.onerror = () => done("failed");
    xhr.onabort = () => done(stalled ? "stalled" : "failed");
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.send(file);
  });
}
