import { AGENT_GUIDE, docsIndex, textResponse } from "../lib/llms";
import { VIDEOS } from "../showcase/videos";

const showcase = [
  "## Showcase",
  "",
  "- [All videos](/showcase): videos that a product makes for its users, with data you can change while they play",
  ...VIDEOS.map(({ slug, title, summary }) => `- [${title}](/showcase/${slug}): ${summary}`),
].join("\n");

// /llms.txt: how an agent should make a video, the docs index, then the showcase.
export function loader() {
  return textResponse(`${AGENT_GUIDE}\n\n${docsIndex()}\n\n${showcase}\n`);
}
