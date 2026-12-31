import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import { type CSSProperties, useEffect, useState } from "react";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { HomeHeader } from "../components/home-header";
import { ShowcaseForm } from "../showcase/form";
import { loadSources } from "../showcase/sources";
import { Stage, useShowcase } from "../showcase/stage";
import { VideoCards } from "../showcase/video-cards";
import { type ShowcaseVideo, VIDEOS } from "../showcase/videos";
import "../styles/base.css";
import "../styles/home.css";
import "../styles/showcase.css";
import type { Route } from "./+types/showcase-video";

const find = (slug: string) => VIDEOS.find((video) => video.slug === slug);

export function loader({ params }: Route.LoaderArgs) {
  if (!find(params.slug)) throw new Response("Not found", { status: 404 });
  return null;
}

export function meta({ params }: Route.MetaArgs) {
  const video = find(params.slug);
  if (!video) return [{ title: "Page not found · smoove" }];
  return [
    { title: `${video.title} · smoove showcase` },
    { name: "description", content: video.summary },
  ];
}

export default function ShowcaseVideoPage({ params }: Route.ComponentProps) {
  const video = find(params.slug);
  // The loader answers an unknown address, so there always is one here.
  return video ? <VideoPage key={video.slug} video={video} /> : null;
}

function VideoPage({ video }: { video: ShowcaseVideo }) {
  const showcase = useShowcase(video);
  return (
    <>
      <HomeHeader />
      <main className="showcase" style={{ "--video": video.accent } as CSSProperties}>
        <h1>{video.title}</h1>
        <p className="showcase__summary">{video.summary}</p>

        <div className="showcase__play">
          <Stage video={video} showcase={showcase} />
          <ShowcaseForm video={video} showcase={showcase} />
        </div>

        <section className="showcase__section">
          <h2>From your server</h2>
          <p>
            The same code plays here and renders on your server. Give it your own data, and make one
            file for each {video.loop.one}.
          </p>
          <div className="showcase__server">
            <DynamicCodeBlock lang="ts" code={serverExample(video.loop)} />
            <Rendered video={video} />
          </div>
        </section>

        <nav className="showcase__section" aria-labelledby="more-videos">
          <h2 id="more-videos">More videos</h2>
          <VideoCards videos={VIDEOS.filter((other) => other !== video)} />
        </nav>

        <Source slug={video.slug} />
        <p className="showcase__credit">
          Music: {video.music.join(", ")} by{" "}
          <a href="https://www.free-stock-music.com/artist.fsm-team.html">FSM Team</a>, licensed
          under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
        </p>
      </main>
    </>
  );
}

/** The MP4 of what the page opens with. */
function Rendered({ video }: { video: ShowcaseVideo }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    import(/* @vite-ignore */ video.renderUrl).then(
      (module: { default: string }) => setSrc(module.default),
      () => {},
    );
  }, [video.renderUrl]);
  return (
    <figure className="showcase__render">
      {/* biome-ignore lint/a11y/useMediaCaption: there is only music in it, no speech */}
      <video
        controls
        playsInline
        preload="none"
        src={src}
        poster={video.templates[0]?.image}
        aria-label={`${video.title}, rendered to an MP4`}
      />
      <figcaption>An MP4 from the renderer, with the data this page opened with.</figcaption>
    </figure>
  );
}

const serverExample = ({ one, many }: ShowcaseVideo["loop"]) =>
  `import "@smoove/renderer/register";
import { renderComposition } from "@smoove/renderer";
import { create } from "./composition";

for (const ${one} of ${many}) {
  await renderComposition(create(${one}), { output: \`out/\${${one}.id}.mp4\` });
}`;

function Source({ slug }: { slug: string }) {
  // Loading and coloring this much code takes a moment, so it waits until someone looks.
  const [sources, setSources] = useState<{ name: string; code: string }[] | null>(null);
  return (
    <details
      className="showcase__section showcase__source"
      onToggle={(event) => {
        if (event.currentTarget.open && !sources) void loadSources(slug).then(setSources);
      }}
    >
      <summary>The full source</summary>
      {sources?.map(({ name, code }) => (
        <section key={name}>
          <h3>{name}</h3>
          <DynamicCodeBlock lang="ts" code={code} />
        </section>
      ))}
    </details>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  // Every page is a file, so an unknown address has no data file either, and the
  // router reports that instead of a 404 (the docs pages do the same).
  const is404 =
    (isRouteErrorResponse(error) && error.status === 404) ||
    (error instanceof Error && error.message.startsWith("No result found for routeId"));
  return (
    <>
      <HomeHeader />
      <main className="showcase">
        <h1>{is404 ? "Page not found" : "Something went wrong"}</h1>
        <p className="showcase__summary">
          {is404 ? "There is no video at this address. " : "This page didn't load. "}
          <Link className="underline" to="/showcase">
            See all the videos
          </Link>
          .
        </p>
      </main>
    </>
  );
}
