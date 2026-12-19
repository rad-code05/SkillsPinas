// Browser only: PUT a file to a Supabase signed upload URL with progress. XHR, not
// fetch: fetch has no upload progress. The URL carries its own token, so no session
// or key goes with it. A connection that sends nothing for STALL_MS is given up on
// ("stalled"), so a captain on weak mobile data gets "Try again", not a frozen bar.
// Once every byte is sent, the server gets RESPONSE_MS to answer.

export const STALL_MS = 30_000;
export const RESPONSE_MS = 60_000;

export type UploadOutcome = "ok" | "stalled" | "too-big" | "wrong-type" | "failed";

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
    xhr.upload.onload = () => {
      clearTimeout(timer);
      timer = setTimeout(stall, RESPONSE_MS);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return done("ok");
      // The bucket refuses a file by size (413) or type (415); some Storage versions send
      // those codes in the body of a 400. Anything else (an expired URL, a server error)
      // is worth another try: "Try again" signs a new URL.
      const code = refusalCode(xhr);
      done(code === 413 ? "too-big" : code === 415 ? "wrong-type" : "failed");
    };
    xhr.onerror = () => done("failed");
    xhr.onabort = () => done(stalled ? "stalled" : "failed");
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.send(file);
  });
}

function refusalCode(xhr: XMLHttpRequest): number {
  if (xhr.status !== 400) return xhr.status;
  try {
    const body: unknown = JSON.parse(xhr.responseText);
    const code = Number((body as { statusCode?: unknown } | null)?.statusCode);
    return Number.isFinite(code) ? code : 400;
  } catch {
    return 400;
  }
}
