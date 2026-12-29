import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** A 48 kHz mono WAV header, for a file with `bytes` bytes of 16-bit samples. */
function wavHeader(bytes: number): Buffer {
  const buf = Buffer.alloc(44);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(48_000, 24);
  buf.writeUInt32LE(96_000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(bytes, 40);
  return buf;
}

/** A server that never answers, or sends the start of a sound and then nothing more. */
export async function stuckServer(how: "silent" | "stalls") {
  const size = 1_000_000;
  const state = { url: "", requests: 0, open: 0 };
  const server = createServer((req, res) => {
    state.requests++;
    state.open++;
    res.on("close", () => state.open--);
    if (how === "silent") return;
    const start = Number(/(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
    res.writeHead(206, {
      "Content-Length": 44 + size - start,
      "Content-Range": `bytes ${start}-${43 + size}/${44 + size}`,
    });
    res.write(Buffer.concat([wavHeader(size), Buffer.alloc(100_000)]).subarray(start));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/tone.wav`;
  const close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  return Object.assign(state, { close });
}
