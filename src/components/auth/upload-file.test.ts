import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { putFile, RESPONSE_MS, STALL_MS } from "./upload-file";

// A stand-in XMLHttpRequest: the test drives its events.
class FakeXhr {
  static last: FakeXhr;
  status = 0;
  responseText = "";
  headers: Record<string, string> = {};
  method = "";
  url = "";
  body: unknown;
  aborted = false;
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
    onload: (() => void) | null;
  } = { onprogress: null, onload: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  finish(status: number, responseText = "") {
    this.status = status;
    this.responseText = responseText;
    this.onload?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const file = new Blob(["x"]);

describe("putFile", () => {
  it("PUTs the file with its type, reports progress and answers ok", async () => {
    const progress: number[] = [];
    const result = putFile("https://store.example/upload?token=t", file, "image/jpeg", (p) => progress.push(p));
    const xhr = FakeXhr.last;
    expect([xhr.method, xhr.url, xhr.headers["content-type"], xhr.headers["x-upsert"], xhr.body]).toEqual([
      "PUT",
      "https://store.example/upload?token=t",
      "image/jpeg",
      "false",
      file,
    ]);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 4, total: 4 });
    xhr.finish(200);
    expect(await result).toBe("ok");
    expect(progress).toEqual([25, 100]);
  });

  it.each([
    [413, "", "too-big"],
    [415, "", "wrong-type"],
    [400, '{"statusCode":"413","error":"Payload too large"}', "too-big"],
    [400, '{"statusCode":"415","error":"invalid_mime_type"}', "wrong-type"],
    [400, "not json", "failed"],
    [403, '{"statusCode":"403","error":"Unauthorized"}', "failed"],
  ])("maps HTTP %i %s to %s", async (status, body, outcome) => {
    const result = putFile("u", file, "image/jpeg", () => undefined);
    FakeXhr.last.finish(status, body);
    expect(await result).toBe(outcome);
  });

  it("answers failed for a 5xx or a network error", async () => {
    const serverError = putFile("u", file, "image/jpeg", () => undefined);
    FakeXhr.last.finish(503);
    expect(await serverError).toBe("failed");
    const network = putFile("u", file, "image/jpeg", () => undefined);
    FakeXhr.last.onerror?.();
    expect(await network).toBe("failed");
  });

  it("gives up as stalled when nothing moves for the stall time, and progress resets the clock", async () => {
    const result = putFile("u", file, "image/jpeg", () => undefined);
    const xhr = FakeXhr.last;
    vi.advanceTimersByTime(STALL_MS - 1);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    vi.advanceTimersByTime(STALL_MS - 1);
    expect(xhr.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(xhr.aborted).toBe(true);
    expect(await result).toBe("stalled");
  });

  it("waits for the answer, not for progress, once every byte is sent", async () => {
    const result = putFile("u", file, "image/jpeg", () => undefined);
    const xhr = FakeXhr.last;
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 4, total: 4 });
    xhr.upload.onload?.();
    vi.advanceTimersByTime(STALL_MS + 1);
    expect(xhr.aborted).toBe(false);
    vi.advanceTimersByTime(RESPONSE_MS - STALL_MS);
    expect(xhr.aborted).toBe(true);
    expect(await result).toBe("stalled");
  });
});
