import { HomeHeader } from "../components/home-header";
import { VideoCards } from "../showcase/video-cards";
import { VIDEOS } from "../showcase/videos";
import "../styles/base.css";
import "../styles/home.css";
import "../styles/showcase.css";

const SUMMARY =
  "Videos that a product makes for its users. Open one and change its data, its template and its colors while it plays. The same code renders on your server.";

export function meta() {
  return [{ title: "Showcase · smoove" }, { name: "description", content: SUMMARY }];
}

export default function ShowcasePage() {
  return (
    <>
      <HomeHeader />
      <main className="showcase">
        <h1>What you code is what you play.</h1>
        <p className="showcase__summary">{SUMMARY}</p>
        <VideoCards videos={VIDEOS} />
      </main>
    </>
  );
}
